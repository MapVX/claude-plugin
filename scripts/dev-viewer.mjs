// Runs the viewer's HTTP server on its own, without the MCP side, for work on the page.
//
//   npm run dev:viewer
//
// The page asks the person to sign in with their MapVX account, as in the plugin.
import path from "node:path"
import { fileURLToPath } from "node:url"
import { readConfig } from "../server/config.ts"
import { startViewerServer } from "../server/viewerServer.ts"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

const viewer = await startViewerServer(readConfig(process.env), {
  viewerDir: path.join(root, "plugin/viewer"),
  version: "dev",
})
console.log(`viewer ready: ${viewer.url()}`)
