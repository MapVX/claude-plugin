// The host side of the capture harness: an MCP Apps host (AppBridge) that loads a tool's page in a
// sandboxed iframe and hands it the input and the real result of one run, as the Claude desktop
// app does. `?run=<id>` picks the run, `?theme=dark|light`, `?width=<px>`, `?clean` hides the log.
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge"

const params = new URLSearchParams(location.search)
const theme = params.get("theme") === "dark" ? "dark" : "light"
document.body.dataset.theme = theme
if (params.has("clean")) document.body.classList.add("clean")
if (params.get("width"))
  document.documentElement.style.setProperty("--width", `${params.get("width")}px`)
const log = (line) => {
  document.getElementById("log").textContent += `${line}\n`
}

const run = await (await fetch(`/run?id=${encodeURIComponent(params.get("run") ?? "")}`)).json()
if (run.error) throw new Error(run.error)
const uri = run.tool?._meta?.ui?.resourceUri
if (!uri) throw new Error(`${run.name} has no MCP App page`)
const resource = await (await fetch(`/resource?uri=${encodeURIComponent(uri)}`)).json()
const html = resource.contents[0].text

const frame = document.getElementById("frame")
const bridge = new AppBridge(
  null,
  { name: "mapvx-docs-capture", version: "1.0.0" },
  { openLinks: {}, serverTools: {}, logging: {} },
  {
    hostContext: {
      theme,
      displayMode: "inline",
      availableDisplayModes: ["inline"],
      locale: "es-CL",
      platform: "desktop",
      containerDimensions: { maxHeight: 900 },
    },
  }
)
bridge.onsizechange = ({ height }) => {
  if (height) frame.style.height = `${Math.ceil(height)}px`
}
bridge.oncalltool = async (request) =>
  (await fetch("/tool", { method: "POST", body: JSON.stringify(request) })).json()
bridge.onmessage = async ({ content }) => {
  log(`ui/message: ${JSON.stringify(content).slice(0, 400)}`)
  return {}
}
bridge.onopenlink = async ({ url }) => {
  log(`open link: ${url}`)
  return {}
}
bridge.onloggingmessage = (message) => log(`log: ${JSON.stringify(message).slice(0, 200)}`)
bridge.oninitialized = async () => {
  await bridge.sendToolInput({ arguments: run.args })
  await bridge.sendToolResult(run.result)
  log(`${run.name}: input and result sent`)
  document.body.dataset.ready = "true"
}

frame.addEventListener(
  "load",
  () => {
    bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow))
  },
  { once: true }
)
frame.srcdoc = html
