// Shortens a saved run for the site: every list longer than `max` keeps its first `max` items.
// The run is marked `excerpt`, and the page says so. The counts the tool returned stay as they were.
//
//   node docs/capture/trim.mjs <id> [max=8]
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const [id, max = "8"] = process.argv.slice(2)
const file = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  `../src/data/runs/${id}.json`
)
const limit = Number(max)
const trim = (value) =>
  Array.isArray(value)
    ? value.slice(0, limit).map(trim)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, trim(inner)]))
      : value
const run = JSON.parse(readFileSync(file, "utf8"))
if (run.structuredContent) run.structuredContent = trim(run.structuredContent)
try {
  run.text = JSON.stringify(trim(JSON.parse(run.text)))
} catch {
  // A text answer that is not JSON stays whole.
}
run.excerpt = true
writeFileSync(file, `${JSON.stringify(run, null, 2)}\n`)
process.stderr.write(`${id}: ${readFileSync(file).length} bytes\n`)
