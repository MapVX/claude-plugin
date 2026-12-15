// MapLibre inside an MCP App page, shared by the inline map and the personalization widgets.
// The frame may load nothing: MapLibre's CSS and worker travel inside the page, and the glyphs
// and the layout's plan come with the tool result, served through the `mapvx-inline:` protocol.
import { addProtocol, setWorkerUrl } from "maplibre-gl"
import { MAPLIBRE_CSS, WORKER_SOURCE } from "./generated.js"

export const PLAN_URL = "mapvx-inline://layout/plan.jpg"
const EMPTY = new ArrayBuffer(0)

export const fromBase64 = (text) =>
  Uint8Array.from(atob(text), (character) => character.codePointAt(0))

// Glyphs come with the result; a range that did not is drawn with none rather than failing.
let glyphs = {}
/** The layout's floor plan of the result drawn, as JPEG bytes (see `PLAN_URL`). */
let planBytes = null

/** What the `mapvx-inline:` protocol serves until the next call. */
export const setInlineData = ({ glyphs: nextGlyphs = {}, plan = null } = {}) => {
  glyphs = nextGlyphs ?? {}
  planBytes = plan
}

let ready = false
/** Once per page: MapLibre's rules (first, so the page's own win), its worker and the protocol. */
export const setupMapLibre = () => {
  if (ready) return
  ready = true
  const style = document.createElement("style")
  style.textContent = MAPLIBRE_CSS
  document.head.prepend(style)
  setWorkerUrl(URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" })))
  addProtocol("mapvx-inline", async (params) => {
    if (params.url === PLAN_URL) return { data: planBytes ? planBytes.slice().buffer : EMPTY }
    const match = /^mapvx-inline:\/\/glyphs\/(.+)\/(\d+-\d+)\.pbf$/.exec(params.url)
    if (!match) return { data: EMPTY }
    const bytes = glyphs[`${decodeURIComponent(match[1])}/${match[2]}`]
    return { data: bytes ? fromBase64(bytes).buffer : EMPTY }
  })
}

/** The viewer's images, decoded once per result. */
export const decodeImages = async (images) => {
  const decoded = new Map()
  await Promise.all(
    images.map(async (image) => {
      try {
        const bitmap = await createImageBitmap(
          new Blob([fromBase64(image.png)], { type: "image/png" })
        )
        const { id, png: _png, ...options } = image
        decoded.set(id, { bitmap, options })
      } catch {
        // A broken image leaves its icon out, nothing more.
      }
    })
  )
  return decoded
}
