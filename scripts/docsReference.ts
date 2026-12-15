// The reference the documentation site (docs/) is built from, read from the plugin itself: the
// local MCP server's tools as a client lists them (registered in process, never written by hand),
// the skills, the agent, the rules of use and the manifest.
//
// `node scripts/docsReference.ts [out.json]` writes it (docs/src/generated/reference.json by
// default); test/docsCoverage.test.ts uses `readReference` to check that the site documents
// every tool and skill.
import { Client, InMemoryTransport } from "@modelcontextprotocol/client"
import { readdirSync, readFileSync } from "node:fs"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { buildMcpServer } from "../server/mcpServer.ts"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const pluginDir = path.join(root, "plugin")

export interface ToolReference {
  readonly name: string
  readonly title?: string
  readonly description: string
  readonly inputSchema: Record<string, unknown>
  readonly outputSchema?: Record<string, unknown>
  readonly annotations?: Record<string, unknown>
  /** The MCP App page the tool draws in the chat (Claude desktop app), when it has one. */
  readonly ui: boolean
}

export interface MarkdownDocument {
  /** The frontmatter, as written. */
  readonly meta: Record<string, string>
  /** The text after the frontmatter. */
  readonly body: string
}

export interface SkillReference extends MarkdownDocument {
  readonly name: string
  readonly description: string
  /** The skill's other files (references it reads when needed), relative to its folder. */
  readonly files: readonly string[]
}

export interface PluginReference {
  readonly version: string
  readonly instructions: string
  readonly tools: readonly ToolReference[]
  readonly skills: readonly SkillReference[]
  readonly agents: readonly (MarkdownDocument & { readonly name: string })[]
  readonly rules: string
  readonly manifest: {
    readonly name: string
    readonly description: string
    readonly userConfig: Record<string, Record<string, unknown>>
    readonly mcpServers: Record<string, Record<string, unknown>>
  }
}

/** Splits `---\nkey: value\n---\nbody`. Values stay strings: the plugin's frontmatter is flat. */
export const parseMarkdown = (text: string): MarkdownDocument => {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text)
  if (!match) return { meta: {}, body: text }
  const meta: Record<string, string> = {}
  for (const line of match[1].split("\n")) {
    const at = line.indexOf(":")
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return { meta, body: match[2].replace(/^\n+/, "") }
}

/**
 * The tools exactly as Claude Code lists them, and the server's instructions (what Claude Code adds
 * to the system prompt), from a server built in process. Listing never starts the viewer.
 */
export const inspectServer = async (): Promise<{
  tools: ToolReference[]
  instructions: string
}> => {
  const server = buildMcpServer({
    config: { environment: "production", lang: "es", port: 0 },
    version: "docs",
    viewer: async () => {
      throw new Error("The documentation build lists tools; it never starts the viewer.")
    },
    widgetFile: "",
    widgetVersion: "docs",
    metricsWidgetFile: "",
    metricsWidgetVersion: "docs",
    appearanceWidgetFile: "",
    appearanceWidgetVersion: "docs",
    iconsFile: "",
  })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: "mapvx-docs", version: "1.0.0" })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  try {
    const tools: ToolReference[] = []
    let cursor: string | undefined
    do {
      const page = await client.listTools(cursor ? { cursor } : {})
      for (const tool of page.tools) {
        const meta = (tool._meta ?? {}) as { ui?: { resourceUri?: string } }
        tools.push({
          name: tool.name,
          ...(tool.title ? { title: tool.title } : {}),
          description: tool.description ?? "",
          inputSchema: tool.inputSchema as Record<string, unknown>,
          ...(tool.outputSchema
            ? { outputSchema: tool.outputSchema as Record<string, unknown> }
            : {}),
          ...(tool.annotations ? { annotations: tool.annotations as Record<string, unknown> } : {}),
          ui: Boolean(meta.ui?.resourceUri),
        })
      }
      cursor = page.nextCursor
    } while (cursor)
    return { tools, instructions: client.getInstructions() ?? "" }
  } finally {
    await client.close()
    await server.close()
  }
}

const filesUnder = (dir: string, base = dir): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? filesUnder(full, base) : [path.relative(base, full)]
  })

export const listSkills = (): SkillReference[] => {
  const dir = path.join(pluginDir, "skills")
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const folder = path.join(dir, entry.name)
      const doc = parseMarkdown(readFileSync(path.join(folder, "SKILL.md"), "utf8"))
      return {
        ...doc,
        name: doc.meta.name ?? entry.name,
        description: doc.meta.description ?? "",
        files: filesUnder(folder)
          .filter((file) => file !== "SKILL.md")
          .sort(),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

export const listAgents = (): (MarkdownDocument & { name: string })[] => {
  const dir = path.join(pluginDir, "agents")
  return readdirSync(dir)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map((file) => {
      const doc = parseMarkdown(readFileSync(path.join(dir, file), "utf8"))
      return { ...doc, name: doc.meta.name ?? path.basename(file, ".md") }
    })
}

export const readReference = async (): Promise<PluginReference> => {
  const manifest = JSON.parse(
    readFileSync(path.join(pluginDir, ".claude-plugin/plugin.json"), "utf8")
  ) as PluginReference["manifest"] & { version: string }
  const { tools, instructions } = await inspectServer()
  return {
    version: manifest.version,
    instructions,
    tools,
    skills: listSkills(),
    agents: listAgents(),
    rules: readFileSync(path.join(pluginDir, "rules/usage.md"), "utf8"),
    manifest: {
      name: manifest.name,
      description: manifest.description,
      userConfig: manifest.userConfig,
      mcpServers: manifest.mcpServers,
    },
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.resolve(process.argv[2] ?? path.join(root, "docs/src/generated/reference.json"))
  const reference = await readReference()
  await mkdir(path.dirname(out), { recursive: true })
  await writeFile(out, `${JSON.stringify(reference, null, 2)}\n`)
  process.stdout.write(
    `docs reference: ${reference.tools.length} tools, ${reference.skills.length} skills, ` +
      `${reference.agents.length} agents -> ${path.relative(process.cwd(), out)}\n`
  )
}
