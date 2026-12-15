// The documentation site (docs/) must say something about every tool, skill and agent the plugin
// ships. Names, descriptions and schemas are generated from the code; what people read about each
// one in Spanish lives in docs/src/data/catalog.ts. This fails when a tool, skill or agent has no
// entry there, or an entry names one the plugin no longer has.
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { AGENTS, SKILLS, TOOL_GROUPS, TOOLS } from "../docs/src/data/catalog.ts"
import { inspectServer, listAgents, listSkills } from "../scripts/docsReference.ts"

const docsContent = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../docs/src/content/docs"
)

const sameNames = (kind: string, code: readonly string[], documented: readonly string[]) => {
  const missing = code.filter((name) => !documented.includes(name))
  const stale = documented.filter((name) => !code.includes(name))
  assert.deepEqual(
    { missing, stale },
    { missing: [], stale: [] },
    `docs/src/data/catalog.ts: ${kind} without documentation: [${missing.join(", ")}]; ` +
      `documented but no longer in the plugin: [${stale.join(", ")}]`
  )
}

test("every tool of the local MCP server is documented", async () => {
  const { tools } = await inspectServer()
  assert.ok(tools.length > 0, "the server lists no tools")
  sameNames(
    "tools",
    tools.map((tool) => tool.name),
    Object.keys(TOOLS)
  )
  for (const tool of tools) {
    assert.ok(tool.description.trim(), `${tool.name} has no description for Claude`)
    const info = TOOLS[tool.name]
    assert.ok(info.summary.trim(), `${tool.name} has an empty summary in the catalog`)
    assert.ok(TOOL_GROUPS[info.group], `${tool.name} is in an unknown group`)
  }
})

test("every tool that draws in the chat is in the chat group, and only those", async () => {
  const { tools } = await inspectServer()
  for (const tool of tools) {
    assert.equal(
      TOOLS[tool.name].group === "chat",
      tool.ui,
      `${tool.name}: ${tool.ui ? "draws an MCP App page" : "draws nothing"} in the chat`
    )
  }
})

test("every skill is documented, with a team page that exists", () => {
  const skills = listSkills()
  sameNames(
    "skills",
    skills.map((skill) => skill.name),
    Object.keys(SKILLS)
  )
  for (const skill of skills) {
    assert.ok(skill.description, `${skill.name} has no description in its SKILL.md`)
    const info = SKILLS[skill.name]
    assert.ok(
      info.summary.trim() && info.examples.length > 0,
      `${skill.name} needs a summary and examples`
    )
    if (info.useCase) {
      const page = path.join(docsContent, `${info.useCase.replace(/^\/|\/$/g, "")}.mdx`)
      assert.ok(existsSync(page), `${skill.name}: ${info.useCase} has no page (${page})`)
    }
  }
})

test("every agent is documented", () => {
  sameNames(
    "agents",
    listAgents().map((agent) => agent.name),
    Object.keys(AGENTS)
  )
})
