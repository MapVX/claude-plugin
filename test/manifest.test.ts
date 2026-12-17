import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const manifestPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../plugin/.claude-plugin/plugin.json"
)
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  mcpServers: Record<string, unknown>
}

describe("plugin manifest", () => {
  // In a cloud chat linked to a computer, the desktop app drops a server that references plugin
  // settings ("user_config_unsupported"), even when every setting has a default.
  it("should start its servers without plugin settings", () => {
    assert.ok(manifest.mcpServers.viewer)
    assert.doesNotMatch(JSON.stringify(manifest.mcpServers), /\$\{user_config\./)
  })
})
