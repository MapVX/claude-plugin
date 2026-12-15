import { defineCollection } from "astro:content"
import { glob } from "astro/loaders"
import { z } from "astro/zod"
import { docsLoader } from "@astrojs/starlight/loaders"
import { docsSchema } from "@astrojs/starlight/schema"

// The plugin's own Markdown, read from plugin/ at build time: what Claude reads is what the
// reference shows. The frontmatter is the plugin's (name, description, tools…), kept as is.
const pluginMarkdown = (pattern: string) =>
  defineCollection({
    loader: glob({ pattern, base: "../plugin" }),
    schema: z.looseObject({ name: z.string().optional(), description: z.string().optional() }),
  })

export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
  // skills/<name>/SKILL.md and the files each skill reads when needed (checks.md, api.md…).
  pluginSkills: pluginMarkdown("skills/*/*.md"),
  pluginAgents: pluginMarkdown("agents/*.md"),
  pluginRules: pluginMarkdown("rules/*.md"),
}
