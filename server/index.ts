// Entry point of the plugin's local MCP server (stdio). stdout belongs to the
// protocol: everything a person should read goes to stderr.
import { serveStdio } from "@modelcontextprotocol/server/stdio"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { readConfig } from "./config.ts"
import { buildMcpServer } from "./mcpServer.ts"
import { startViewerServer, type ViewerServer } from "./viewerServer.ts"

/**
 * The plugin's version, read from the manifest Claude Code installed (`plugin/.claude-plugin/
 * plugin.json`, next to the bundled `plugin/dist/server.mjs`). semantic-release bumps it there, so
 * a release needs no rebuild of the server.
 */
const VERSION = ((): string => {
  try {
    const manifest = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../.claude-plugin/plugin.json"
    )
    const { version } = JSON.parse(readFileSync(manifest, "utf8")) as { version?: unknown }
    return typeof version === "string" && version ? version : "dev"
  } catch {
    return "dev"
  }
})()

const major = Number(process.versions.node.split(".")[0])
if (major < 20) {
  process.stderr.write(
    `mapvx viewer: Node.js 20 or later is required, but "node" resolved to ${process.versions.node}.\n`
  )
  process.exit(1)
}

const config = readConfig()
// Bundled to `plugin/dist/server.mjs`: the viewer and the widget pages sit next to it in `plugin/`.
const viewerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../viewer")
// The inline map page is built into `dist/` next to the bundled server.
const widgetFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/widget.html")
const metricsWidgetFile = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../dist/metrics.html"
)
const appearanceWidgetFile = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../dist/appearance.html"
)
const iconsFile = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../dist/fa-icons.json"
)
const digestOf = (file: string): string => {
  try {
    return createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 12)
  } catch {
    return "unbuilt"
  }
}
const widgetVersion = digestOf(widgetFile)
const metricsWidgetVersion = digestOf(metricsWidgetFile)
const appearanceWidgetVersion = digestOf(appearanceWidgetFile)

let viewer: Promise<ViewerServer> | undefined
const getViewer = (): Promise<ViewerServer> => {
  viewer ??= startViewerServer(config, { viewerDir, version: VERSION }).catch((error) => {
    viewer = undefined
    throw error
  })
  return viewer
}

const handle = serveStdio(
  () =>
    buildMcpServer({
      config,
      version: VERSION,
      viewer: getViewer,
      widgetFile,
      widgetVersion,
      metricsWidgetFile,
      metricsWidgetVersion,
      appearanceWidgetFile,
      appearanceWidgetVersion,
      iconsFile,
    }),
  {
    onerror: (error) => process.stderr.write(`mapvx viewer: ${error.message}\n`),
  }
)

const shutdown = async (): Promise<void> => {
  await handle.close().catch(() => undefined)
  await viewer?.then((running) => running.close()).catch(() => undefined)
  process.exit(0)
}
process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)
// The client closing its end of the pipe ends the session: stop the viewer with it.
process.stdin.on("end", shutdown)
