// Builds what the plugin ships: the bundled MCP server, the vendored SDK and the
// vendored Firebase Auth the viewer's sign-in uses.
// A plugin is installed by cloning the repository, with no install step, so
// both outputs are committed.
import { build as esbuild } from "esbuild"
import { readFileSync } from "node:fs"
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { noticesMarkdown, packagesOf } from "./notices.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

// Every package a build bundles, for plugin/THIRD_PARTY_NOTICES.md.
const shipped = new Set()
const build = async (options) => {
  const result = await esbuild({ ...options, metafile: true })
  for (const dir of packagesOf(result.metafile)) shipped.add(dir)
  return result
}
const sdk = path.join(root, "node_modules/@mapvx/web-js")
const vendor = path.join(root, "plugin/viewer/vendor/mapvx")
const firebaseVendor = path.join(root, "plugin/viewer/vendor/firebase")

await build({
  entryPoints: [path.join(root, "server/index.ts")],
  outfile: path.join(root, "plugin/dist/server.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  legalComments: "none",
  // Some dependencies still call `require` for Node built-ins.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
})

await mkdir(vendor, { recursive: true })
await copyFile(path.join(sdk, "dist/umd/index.js"), path.join(vendor, "index.js"))
await copyFile(path.join(sdk, "dist/umd/styles.css"), path.join(vendor, "styles.css"))
// The licenses of what the SDK's UMD build bundles, which its first line points to.
await copyFile(
  path.join(sdk, "dist/umd/index.js.LICENSE.txt"),
  path.join(vendor, "index.js.LICENSE.txt")
)
const { version } = JSON.parse(await readFile(path.join(sdk, "package.json"), "utf8"))
await writeFile(path.join(vendor, "VERSION"), `@mapvx/web-js ${version}\n`)

await build({
  entryPoints: [path.join(root, "scripts/firebase-auth.entry.mjs")],
  outfile: path.join(firebaseVendor, "auth.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "MapVXFirebase",
  target: "es2020",
  minify: true,
  legalComments: "eof",
})
// The floor plan maths and the preview's bookkeeping the viewer's layout mode uses: the same
// modules the tests check.
await build({
  stdin: {
    contents:
      'export * from "./server/layoutGeometry.ts"; export { dropSaved } from "./server/layoutPreview.ts"',
    resolveDir: root,
    sourcefile: "layout-geometry.ts",
  },
  outfile: path.join(root, "plugin/viewer/vendor/layout-geometry.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "MapVXLayoutGeometry",
  target: "es2020",
  legalComments: "none",
})
// The cuts the inline map makes to each tile (widget/floorStyle.js): the viewer makes them to the
// area it sends, so a tile that only touches it does not travel whole.
await build({
  stdin: {
    contents: 'export { clipLine, clipRing } from "./widget/floorStyle.js"',
    resolveDir: root,
    sourcefile: "inline-geometry.js",
  },
  outfile: path.join(root, "plugin/viewer/vendor/inline-geometry.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "MapVXInlineGeometry",
  target: "es2020",
  legalComments: "none",
})

// three.js and deck.gl, which the SDK's UMD build leaves out and asks for with `require(name)`:
// the viewer loads them only for a map whose published 3D scene has models. Every name the SDK
// asks for must be in the bundle, or that map would fail only once it opened in 3D.
const scene3dVendor = path.join(root, "plugin/viewer/vendor/mapvx-3d")
const scene3dEntry = path.join(root, "scripts/scene3d-libs.entry.mjs")
const sdkRequires = new Set(
  [
    ...(await readFile(path.join(vendor, "index.js"), "utf8")).matchAll(/\brequire\("([^"]+)"\)/g),
  ].map((match) => match[1])
)
const provided = new Set(
  [...(await readFile(scene3dEntry, "utf8")).matchAll(/^\s*(?:"([^"]+)"|([\w$]+))\s*:/gm)].map(
    (match) => match[1] ?? match[2]
  )
)
const missing = [...sdkRequires].filter((name) => !provided.has(name))
if (missing.length > 0) {
  throw new Error(`The SDK requires modules the 3D vendor bundle lacks: ${missing.join(", ")}`)
}
await build({
  entryPoints: [scene3dEntry],
  outfile: path.join(scene3dVendor, "index.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "MapVX3DLibs",
  target: "es2020",
  minify: true,
  legalComments: "eof",
})
const packageVersion = (name) =>
  JSON.parse(readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8")).version
await writeFile(
  path.join(scene3dVendor, "VERSION"),
  `three ${packageVersion("three")}, deck.gl ${packageVersion("@deck.gl/core")}\n`
)

const firebase = JSON.parse(
  await readFile(path.join(root, "node_modules/firebase/package.json"), "utf8")
)
await writeFile(path.join(firebaseVendor, "VERSION"), `firebase ${firebase.version} (app, auth)\n`)

// The viewer's fonts (MapVX design system: Open Sans, and Cabin for the wordmark), served by the
// viewer itself: its content security policy loads no stylesheet from another host.
const fontVendor = path.join(root, "plugin/viewer/vendor/fonts")
const fontSource = (name, file) =>
  path.join(root, "node_modules/@fontsource-variable", name, "files", file)
await mkdir(fontVendor, { recursive: true })
await copyFile(
  fontSource("open-sans", "open-sans-latin-wght-normal.woff2"),
  path.join(fontVendor, "open-sans-latin.woff2")
)
await copyFile(
  fontSource("open-sans", "open-sans-latin-ext-wght-normal.woff2"),
  path.join(fontVendor, "open-sans-latin-ext.woff2")
)
await copyFile(
  fontSource("cabin", "cabin-latin-wght-normal.woff2"),
  path.join(fontVendor, "cabin-latin.woff2")
)
for (const name of ["open-sans", "cabin"]) {
  await copyFile(
    path.join(root, "node_modules/@fontsource-variable", name, "LICENSE"),
    path.join(fontVendor, `LICENSE-${name}`)
  )
}
await writeFile(
  path.join(fontVendor, "VERSION"),
  ["open-sans", "cabin"]
    .map(
      (name) =>
        `@fontsource-variable/${name} ${JSON.parse(readFileSync(path.join(root, "node_modules/@fontsource-variable", name, "package.json"), "utf8")).version}`
    )
    .join("\n") + " (SIL Open Font License 1.1)\n"
)

// The inline map (MCP App): one self-contained page, because a host takes an MCP App as a single
// HTML string and lets it load nothing else. MapLibre, its worker and its CSS go inside it.
const maplibreDist = path.join(root, "node_modules/maplibre-gl/dist")
await writeFile(
  path.join(root, "widget/generated.js"),
  `// Generated by scripts/build.mjs from maplibre-gl. Do not edit.\n` +
    `export const WORKER_SOURCE = ${JSON.stringify(await readFile(path.join(maplibreDist, "maplibre-gl-worker.mjs"), "utf8"))}\n` +
    `export const MAPLIBRE_CSS = ${JSON.stringify(await readFile(path.join(maplibreDist, "maplibre-gl.css"), "utf8"))}\n`
)
const widget = await build({
  entryPoints: [path.join(root, "widget/main.js")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  // Function names survive, so an error shown in the chat says where it broke.
  keepNames: true,
  write: false,
  legalComments: "none",
})
// `</script` inside the inlined code would end the tag early.
const widgetScript = widget.outputFiles[0].text.replaceAll(/<\/script/gi, "<\\/script")
const widgetHtml = (await readFile(path.join(root, "widget/index.html"), "utf8")).replace(
  "/*WIDGET_SCRIPT*/",
  () => widgetScript
)
await writeFile(path.join(root, "plugin/dist/widget.html"), widgetHtml)

// The metrics widget (MCP App): charts and tables, nothing to load either.
const metrics = await build({
  entryPoints: [path.join(root, "widget-metrics/main.js")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  keepNames: true,
  write: false,
  legalComments: "none",
})
const metricsScript = metrics.outputFiles[0].text.replaceAll(/<\/script/gi, "<\\/script")
const metricsHtml = (await readFile(path.join(root, "widget-metrics/index.html"), "utf8")).replace(
  "/*WIDGET_SCRIPT*/",
  () => metricsScript
)
await writeFile(path.join(root, "plugin/dist/metrics.html"), metricsHtml)

// The personalization widget (MCP App): the kiosk preview and its settings, nothing to load
// either except the Google fonts a theme names (its resource meta allows their two hosts).
const appearance = await build({
  entryPoints: [path.join(root, "widget-appearance/main.js")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  keepNames: true,
  write: false,
  legalComments: "none",
})
const appearanceScript = appearance.outputFiles[0].text.replaceAll(/<\/script/gi, "<\\/script")
const appearanceHtml = (
  await readFile(path.join(root, "widget-appearance/index.html"), "utf8")
).replace("/*WIDGET_SCRIPT*/", () => appearanceScript)
await writeFile(path.join(root, "plugin/dist/appearance.html"), appearanceHtml)

// Font Awesome's free icons by name (solid and regular), as [width, height, path]: menu items and
// categories name an icon, and the server sends the widget only the ones a result draws.
const iconSet = async (pkg) => {
  const icons = {}
  for (const definition of Object.values(await import(pkg))) {
    if (!definition?.iconName || !Array.isArray(definition.icon)) continue
    const [width, height, aliases, , svgPath] = definition.icon
    const entry = [width, height, Array.isArray(svgPath) ? svgPath.join(" ") : svgPath]
    icons[definition.iconName] = entry
    for (const alias of aliases ?? []) if (typeof alias === "string") icons[alias] ??= entry
  }
  return icons
}
const faVersion = JSON.parse(
  await readFile(
    path.join(root, "node_modules/@fortawesome/free-solid-svg-icons/package.json"),
    "utf8"
  )
).version
await writeFile(
  path.join(root, "plugin/dist/fa-icons.json"),
  JSON.stringify({
    license: `Font Awesome Free ${faVersion}, icons CC BY 4.0 (https://fontawesome.com/license/free)`,
    solid: await iconSet("@fortawesome/free-solid-svg-icons"),
    regular: await iconSet("@fortawesome/free-regular-svg-icons"),
  })
)

// Copied rather than bundled: the SDK, MapLibre's worker and CSS (widget/generated.js), the fonts
// and the Font Awesome icons (plugin/dist/fa-icons.json).
for (const name of [
  "@mapvx/web-js",
  "maplibre-gl",
  "@fontsource-variable/open-sans",
  "@fontsource-variable/cabin",
  "@fortawesome/free-solid-svg-icons",
  "@fortawesome/free-regular-svg-icons",
]) {
  shipped.add(path.join(root, "node_modules", name))
}
await writeFile(path.join(root, "plugin/THIRD_PARTY_NOTICES.md"), noticesMarkdown(shipped))
// Claude Code installs plugin/ only: the license travels with it.
await copyFile(path.join(root, "LICENSE"), path.join(root, "plugin/LICENSE"))

console.log(
  `built plugin/dist/server.mjs, plugin/dist/widget.html (${Math.round(widgetHtml.length / 1024)} KiB), vendored @mapvx/web-js ${version} and firebase ${firebase.version}`
)
