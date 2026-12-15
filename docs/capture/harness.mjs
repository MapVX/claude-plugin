// Capture harness for the documentation: runs the plugin's real MCP server (plugin/dist/server.mjs)
// as Claude Code does, calls its tools, saves each real call as a run the site renders
// (docs/src/data/runs/<id>.json), and hosts the MCP Apps pages (inline map, metrics,
// personalization) with the result of a run, as the Claude desktop app would, to screenshot them.
//
// Not part of the site build: a person runs it on their machine, signs in to the viewer it opens,
// and captures. Usage (from the repository root, after `npm run build`):
//
//   node docs/capture/harness.mjs            # listens on http://127.0.0.1:47840
//   curl -s localhost:47840/call -d '{"id":"ventas-abrir-mapa","name":"viewer_show_map","arguments":{...}}'
//   open http://127.0.0.1:47840/?run=ventas-abrir-mapa   # the widget of that run, if it has one
//   curl -s localhost:47840/example -d @example.json      # example data in a tool's shape (no call)
//
// What is saved never carries the viewer's launch key (the address fragment), and every saved text
// goes through `redact` before it is written: no address fragment, token, api key or email address.
import { Client } from "@modelcontextprotocol/client"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"
import { build } from "esbuild"
import { createServer } from "node:http"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { redact } from "./redact.mjs"

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, "../..")
const runsDir = path.join(root, "docs/src/data/runs")
const PORT = Number(process.env.CAPTURE_PORT ?? 47840)

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(root, "plugin/dist/server.mjs")],
  env: {
    ...process.env,
    MAPVX_ENVIRONMENT: process.env.MAPVX_ENVIRONMENT ?? "production",
    MAPVX_LANG: process.env.MAPVX_LANG ?? "es",
    MAPVX_VIEWER_PORT: process.env.MAPVX_VIEWER_PORT ?? "47821",
  },
  stderr: "inherit",
})
const client = new Client(
  { name: "mapvx-docs-capture", version: "1.0.0" },
  // Declares MCP Apps support, as the Claude desktop app does.
  {
    capabilities: {
      extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } },
    },
  }
)
await client.connect(transport)
const { tools } = await client.listTools()
const toolByName = new Map(tools.map((tool) => [tool.name, tool]))

/** Full results of this harness's runs (with `_meta`), for the widget pages. */
const results = new Map()

const hostScript = (
  await build({
    entryPoints: [path.join(here, "host.js")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
    nodePaths: [path.join(root, "node_modules")],
  })
).outputFiles[0].text

const readBody = async (request) => {
  let body = ""
  for await (const chunk of request) body += chunk
  return body ? JSON.parse(body) : {}
}

const send = (response, status, body, type = "application/json; charset=utf-8") => {
  response.writeHead(status, { "content-type": type, "cache-control": "no-store" })
  response.end(typeof body === "string" ? body : JSON.stringify(body, null, 2))
}

/** What the site shows of a call: the result as the model reads it, redacted. */
const saveRun = async ({ id, name, args, prompt, result, startedAt, ms, example = false }) => {
  const text = (result.content ?? [])
    .filter((item) => item.type === "text")
    .map((item) => item.text)
    .join("\n")
  const run = {
    id,
    tool: name,
    ...(prompt ? { prompt } : {}),
    arguments: args,
    isError: Boolean(result.isError),
    text,
    ...(result.structuredContent ? { structuredContent: result.structuredContent } : {}),
    images: (result.content ?? []).filter((item) => item.type === "image").length,
    widget: Boolean(toolByName.get(name)?._meta?.ui?.resourceUri),
    calledAt: startedAt,
    ms,
    ...(example ? { example: true } : {}),
  }
  await mkdir(runsDir, { recursive: true })
  await writeFile(path.join(runsDir, `${id}.json`), `${redact(JSON.stringify(run, null, 2))}\n`)
  return run
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://127.0.0.1:${PORT}`)
    if (request.method === "POST" && url.pathname === "/call") {
      const { id, name, arguments: args = {}, prompt, save = true } = await readBody(request)
      if (!toolByName.has(name)) return send(response, 404, { error: `No tool ${name}` })
      const startedAt = new Date().toISOString()
      const t0 = Date.now()
      const result = await client.callTool({ name, arguments: args }, { timeout: 120_000 })
      const ms = Date.now() - t0
      if (id) results.set(id, { name, args, result })
      // The answer to the person running the harness is NOT redacted: viewer_open's address is
      // what they open. Only the saved run is.
      const run =
        id && save ? await saveRun({ id, name, args, prompt, result, startedAt, ms }) : undefined
      return send(response, 200, {
        saved: Boolean(run),
        isError: Boolean(result.isError),
        content: (result.content ?? []).map((item) =>
          item.type === "image" ? { type: "image", bytes: item.data.length } : item
        ),
        structuredContent: result.structuredContent,
      })
    }
    if (request.method === "POST" && url.pathname === "/example") {
      // Example data, not a call: a result with the exact shape a tool returns, written by hand,
      // for a page that must not show a client's real numbers. Saved and shown as an example.
      const { id, name, arguments: args = {}, prompt, result } = await readBody(request)
      if (!toolByName.has(name)) return send(response, 404, { error: `No tool ${name}` })
      results.set(id, { name, args, result })
      const run = await saveRun({
        id,
        name,
        args,
        prompt,
        result,
        startedAt: new Date().toISOString(),
        ms: 0,
        example: true,
      })
      return send(response, 200, { saved: true, id: run.id })
    }
    if (url.pathname === "/run") {
      const run = results.get(url.searchParams.get("id"))
      if (!run) return send(response, 404, { error: "No such run in this harness" })
      const tool = toolByName.get(run.name)
      return send(response, 200, { ...run, tool })
    }
    if (url.pathname === "/resource") {
      const resource = await client.readResource({ uri: url.searchParams.get("uri") })
      return send(response, 200, resource)
    }
    if (request.method === "POST" && url.pathname === "/tool") {
      // A widget calling a server tool (oncalltool), as the desktop app forwards it.
      const { name, arguments: args = {} } = await readBody(request)
      return send(response, 200, await client.callTool({ name, arguments: args }))
    }
    if (url.pathname === "/host.js") return send(response, 200, hostScript, "text/javascript")
    if (url.pathname === "/") {
      return send(response, 200, await readFile(path.join(here, "host.html"), "utf8"), "text/html")
    }
    send(response, 404, { error: "Not found" })
  } catch (error) {
    send(response, 500, { error: String(error?.message ?? error) })
  }
})
server.listen(PORT, "127.0.0.1", () => {
  process.stderr.write(`capture harness: http://127.0.0.1:${PORT}/ (${tools.length} tools)\n`)
})
