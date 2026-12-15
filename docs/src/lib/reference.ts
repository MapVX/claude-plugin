// The plugin's reference, generated from its code by ../scripts/docsReference.ts (npm run
// reference) into src/generated/reference.json, plus helpers to show it.
import reference from "../generated/reference.json"
import type { Lang } from "./i18n"

export type Reference = typeof reference
export type Tool = Reference["tools"][number]
export type Skill = Reference["skills"][number]

export { reference }

export const toolByName = (name: string): Tool | undefined =>
  reference.tools.find((tool) => tool.name === name)

type Schema = {
  type?: string | string[]
  enum?: unknown[]
  const?: unknown
  items?: Schema
  anyOf?: Schema[]
  oneOf?: Schema[]
  properties?: Record<string, Schema>
  required?: string[]
  description?: string
  default?: unknown
  minimum?: number
  maximum?: number
  minLength?: number
  maxLength?: number
  minItems?: number
  maxItems?: number
  pattern?: string
}

/** A short type for a JSON Schema: `string`, `"a" | "b"`, `array<object>`… */
export const typeOf = (schema: Schema | undefined, lang: Lang = "es"): string => {
  if (!schema) return lang === "en" ? "any" : "cualquiera"
  if (schema.enum) return schema.enum.map((value) => JSON.stringify(value)).join(" | ")
  if (schema.const !== undefined) return JSON.stringify(schema.const)
  const union = schema.anyOf ?? schema.oneOf
  if (union) return [...new Set(union.map((item) => typeOf(item, lang)))].join(" | ")
  if (schema.type === "array") return `array<${typeOf(schema.items, lang)}>`
  if (Array.isArray(schema.type)) return schema.type.join(" | ")
  return schema.type ?? (lang === "en" ? "object" : "objeto")
}

/** Limits worth reading next to a parameter. */
export const limitsOf = (schema: Schema, lang: Lang = "es"): string[] => {
  const out: string[] = []
  if (schema.minimum !== undefined || schema.maximum !== undefined)
    out.push(`${schema.minimum ?? "…"}–${schema.maximum ?? "…"}`)
  if (schema.minLength !== undefined || schema.maxLength !== undefined)
    out.push(`${schema.minLength ?? 0}–${schema.maxLength ?? "…"} ${lang === "en" ? "characters" : "caracteres"}`)
  if (schema.minItems !== undefined || schema.maxItems !== undefined)
    out.push(`${schema.minItems ?? 0}–${schema.maxItems ?? "…"} ${lang === "en" ? "items" : "elementos"}`)
  return out
}

export interface Param {
  readonly name: string
  readonly type: string
  readonly required: boolean
  readonly default?: string
  readonly description?: string
  readonly limits: string[]
}

export const paramsOf = (schema: Schema | undefined, lang: Lang = "es"): Param[] =>
  Object.entries(schema?.properties ?? {}).map(([name, property]) => ({
    name,
    type: typeOf(property, lang),
    required: Boolean(schema?.required?.includes(name)),
    ...(property.default !== undefined ? { default: JSON.stringify(property.default) } : {}),
    ...(property.description ? { description: property.description } : {}),
    limits: limitsOf(property, lang),
  }))

/** What a tool's annotations say, in words. */
export const behaviourOf = (
  annotations: Record<string, unknown> | undefined,
  lang: Lang = "es"
): string[] => {
  if (!annotations) return []
  const en = lang === "en"
  const out: string[] = []
  if (annotations.readOnlyHint) out.push(en ? "Read-only" : "Solo lectura")
  else out.push(en ? "Moves the viewer (changes nothing in MapVX)" : "Mueve el viewer (no cambia MapVX)")
  if (annotations.openWorldHint) out.push(en ? "Reads MapVX" : "Consulta MapVX")
  else out.push(en ? "Local viewer only" : "Solo el viewer local")
  if (annotations.idempotentHint) out.push(en ? "Same result when repeated" : "Repetirla da lo mismo")
  return out
}
