// Writes a release's version into the plugin manifest Claude Code installs
// (plugin/.claude-plugin/plugin.json). semantic-release runs it (see .releaserc.cjs); package.json
// and the lockfile are bumped by @semantic-release/npm.
//
//   node scripts/set-version.mjs 1.2.3
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const version = process.argv[2]
if (!/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(version ?? "")) {
  console.error(`Usage: node scripts/set-version.mjs <version>; got ${JSON.stringify(version)}`)
  process.exit(1)
}

const manifest = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../plugin/.claude-plugin/plugin.json"
)
const text = await readFile(manifest, "utf8")
// Only the version string changes: the rest of the file, its order and its formatting stay as they are.
const updated = text.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${version}"`)
if (updated === text && !text.includes(`"version": "${version}"`)) {
  console.error(`No "version" field found in ${manifest}`)
  process.exit(1)
}
await writeFile(manifest, updated)
console.log(`plugin.json → ${version}`)
