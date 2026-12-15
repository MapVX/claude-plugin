/**
 * The files a personalization can hold (a pin shape, replaced icons, a font's weights, a category
 * tile's picture): what each kind accepts and how a file is told apart, ported from backend-mono's
 * `appearanceAssetInspection.ts` (ADR-0022) so a file this plugin accepts is one the upload
 * accepts; and how the portal names an uploaded font and matches icon files to icons by name
 * (`appearance-font-files.ts`, `appearance-icon-files.ts`). Pure: shared by the server and the
 * widget.
 */
import type {
  AppearanceFamilyIcon,
  AppearanceFontFormat,
  AppearanceFontWeight,
  AppearanceIconFile,
  AppearanceIconFormat,
} from "./appearance.ts"

/**
 * What a file is for: `pin` (a map pin's shape), `icon` (a replaced icon), `font` (one weight of
 * the uploaded family) or `category` (the picture of a directory category's tile).
 */
export const ASSET_KINDS = ["pin", "icon", "font", "category"] as const
export type AssetKind = (typeof ASSET_KINDS)[number]

export type AssetFormat = "svg" | "png" | "jpg" | "woff" | "woff2" | "ttf" | "otf"

/** The `Content-Type` each format is stored and served with. */
export const ASSET_CONTENT_TYPES: Readonly<Record<AssetFormat, string>> = {
  svg: "image/svg+xml; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
}

/** Formats each kind accepts. */
export const ASSET_FORMATS: Readonly<Record<AssetKind, readonly AssetFormat[]>> = {
  pin: ["svg"],
  icon: ["svg", "png", "jpg"],
  font: ["woff", "woff2", "ttf", "otf"],
  category: ["svg", "png", "jpg"],
}

const KIB = 1024

/** Largest file (bytes) each kind accepts: 100 KB per icon or pin, 1 MB per font or tile picture. */
export const ASSET_MAX_BYTES: Readonly<Record<AssetKind, number>> = {
  pin: 100 * KIB,
  icon: 100 * KIB,
  font: 1024 * KIB,
  category: 1024 * KIB,
}

/** What the file pickers offer per kind. */
export const ASSET_ACCEPT: Readonly<Record<AssetKind, string>> = {
  pin: ".svg,image/svg+xml",
  icon: ".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg",
  font: ".woff,.woff2,.ttf,.otf,font/woff,font/woff2,font/ttf,font/otf",
  category: ".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg",
}

/** Why a file was refused: the backend's `details.reason` values that concern the file. */
export type AssetProblem = "too_large" | "unsupported_type" | "unsafe_svg" | "invalid_file"

export type UnsafeSvgRule =
  | "script"
  | "foreign_object"
  | "event_handler"
  | "javascript_url"
  | "entity_declaration"
  | "entity_reference"
  | "encoding"

export type AssetInspection =
  | { readonly ok: true; readonly format: AssetFormat; readonly contentType: string }
  | {
      readonly ok: false
      readonly problem: AssetProblem
      readonly rule?: UnsafeSvgRule
      readonly maxBytes?: number
      readonly accepted?: readonly AssetFormat[]
    }

export const isAssetKind = (value: unknown): value is AssetKind =>
  typeof value === "string" && (ASSET_KINDS as readonly string[]).includes(value)

const ascii = (text: string): number[] => Array.from(text, (char) => char.codePointAt(0) ?? 0)

/** Leading bytes of each binary format (TrueType has two). */
const SIGNATURES: readonly { format: AssetFormat; bytes: readonly number[] }[] = [
  { format: "png", bytes: [0x89, 0x50, 0x4e, 0x47] },
  { format: "jpg", bytes: [0xff, 0xd8, 0xff] },
  { format: "woff", bytes: ascii("wOFF") },
  { format: "woff2", bytes: ascii("wOF2") },
  { format: "ttf", bytes: [0x00, 0x01, 0x00, 0x00] },
  { format: "ttf", bytes: ascii("true") },
  { format: "otf", bytes: ascii("OTTO") },
]

const binaryFormatOf = (bytes: Uint8Array): AssetFormat | undefined =>
  SIGNATURES.find(
    ({ bytes: signature }) =>
      bytes.length >= signature.length && signature.every((byte, i) => bytes[i] === byte)
  )?.format

/** UTF-8 text, or `undefined` when the bytes are not valid UTF-8. */
const utf8 = (bytes: Uint8Array): string | undefined => {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes)
  } catch {
    return undefined
  }
}

/** End (exclusive) of a `<!DOCTYPE …>`, internal subset `[ … ]` included. */
const doctypeEnd = (text: string): number => {
  const gt = text.indexOf(">")
  const bracket = text.indexOf("[")
  if (bracket === -1 || (gt !== -1 && gt < bracket)) return gt === -1 ? -1 : gt + 1
  const close = text.indexOf("]", bracket)
  const end = close === -1 ? -1 : text.indexOf(">", close)
  return end === -1 ? -1 : end + 1
}

/** End (exclusive) of the prolog item `text` starts with, or -1. */
const prologItemEnd = (text: string): number => {
  if (text.startsWith("<!--")) {
    const end = text.indexOf("-->", 4)
    return end === -1 ? -1 : end + 3
  }
  if (text.startsWith("<?")) {
    const end = text.indexOf("?>", 2)
    return end === -1 ? -1 : end + 2
  }
  if (text.startsWith("<!DOCTYPE")) return doctypeEnd(text)
  return -1
}

/** The document from its root element on: XML declaration, comments, PIs and doctype skipped. */
const fromRootElement = (text: string): string => {
  let rest = text.trimStart()
  for (let end = prologItemEnd(rest); end !== -1; end = prologItemEnd(rest)) {
    rest = rest.slice(end).trimStart()
  }
  return rest
}

const SVG_ROOT = /^<(?:[^\s<>/=:"']+:)?svg[\s/>]/
const SVG_CLOSE = /<\/(?:[^\s<>/=:"']+:)?svg\s*>/

/** The root element closes: `</svg>`, or a self-closing `<svg … />`. */
const rootCloses = (fromRoot: string): boolean => {
  if (SVG_CLOSE.test(fromRoot)) return true
  const firstTagEnd = fromRoot.indexOf(">")
  return firstTagEnd > 0 && fromRoot[firstTagEnd - 1] === "/"
}

const XML_PREDEFINED_ENTITIES: Readonly<Record<string, string>> = {
  lt: "<",
  gt: ">",
  amp: "&",
  quot: '"',
  apos: "'",
}

/** Numeric references and XML's predefined ones decoded. */
const decodeReferences = (text: string): string =>
  text
    .replaceAll(/&#(x[0-9a-f]+|\d+);?/gi, (_, ref: string) => {
      const code =
        ref[0]!.toLowerCase() === "x" ? Number.parseInt(ref.slice(1), 16) : Number.parseInt(ref, 10)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ""
    })
    .replaceAll(
      /&(lt|gt|amp|quot|apos);/gi,
      (_, name: string) => XML_PREDEFINED_ENTITIES[name.toLowerCase()]!
    )

const MAX_DECODING_PASSES = 4

/** The text as written and once per decoding pass, while decoding changes it. */
const decodedReadings = (text: string): string[] => {
  const readings = [text]
  let current = text
  for (let pass = 0; pass < MAX_DECODING_PASSES; pass++) {
    const decoded = decodeReferences(current)
    if (decoded === current) break
    readings.push(decoded)
    current = decoded
  }
  return readings
}

const withoutControlCharacters = (text: string): string => text.replaceAll(/\p{Cc}/gu, "")

const UNSAFE_MARKUP: readonly { rule: UnsafeSvgRule; pattern: RegExp }[] = [
  { rule: "script", pattern: /<(?:[^\s<>/=:"']+:)?script\b/i },
  { rule: "foreign_object", pattern: /<(?:[^\s<>/=:"']+:)?foreignObject\b/i },
  { rule: "event_handler", pattern: /(?:^|[\s"'/])on\w+\s*=/i },
  { rule: "event_handler", pattern: /attributeName\s*=\s*["']?on/i },
  { rule: "entity_declaration", pattern: /<!ENTITY/i },
  {
    rule: "entity_reference",
    pattern: /&(?!(?:lt|gt|amp|quot|apos);)[\p{L}_:][\p{L}\p{N}._:-]*;/iu,
  },
]

/** The first unsafe construct of an SVG document, or `undefined`. */
export const unsafeSvgRuleOf = (svg: string): UnsafeSvgRule | undefined => {
  const readings = decodedReadings(svg)
  for (const { rule, pattern } of UNSAFE_MARKUP) {
    if (readings.some((reading) => pattern.test(reading))) return rule
  }
  const javascriptUrl = readings.some((reading) =>
    /javascript:/i.test(withoutControlCharacters(reading).replaceAll(/\s+/g, ""))
  )
  return javascriptUrl ? "javascript_url" : undefined
}

const declaredEncoding = (text: string): string | undefined => {
  const start = text.trimStart()
  if (!start.startsWith("<?xml")) return undefined
  const end = start.indexOf("?>")
  const declaration = end === -1 ? start : start.slice(0, end)
  return /\bencoding\s*=\s*(["'])([^"']*)\1/.exec(declaration)?.[2]
}

const declaresUtf8 = (text: string): boolean => {
  const encoding = declaredEncoding(text)
  return encoding === undefined || /^utf-?8$/i.test(encoding.trim())
}

/**
 * Whether `bytes` is a valid `kind` file, decided by its content, never its name or type, as the
 * upload decides it. Never echoes the content.
 */
export const inspectAsset = (kind: AssetKind, bytes: Uint8Array): AssetInspection => {
  if (bytes.length === 0) return { ok: false, problem: "invalid_file" }
  const maxBytes = ASSET_MAX_BYTES[kind]
  if (bytes.length > maxBytes) return { ok: false, problem: "too_large", maxBytes }
  const format = binaryFormatOf(bytes) ?? "svg"
  const accepted = ASSET_FORMATS[kind]
  if (!accepted.includes(format)) return { ok: false, problem: "unsupported_type", accepted }
  if (format === "svg") {
    const text = utf8(bytes) ?? ""
    const fromRoot = fromRootElement(text)
    if (!SVG_ROOT.test(fromRoot)) return { ok: false, problem: "unsupported_type", accepted }
    if (!rootCloses(fromRoot)) return { ok: false, problem: "invalid_file" }
    if (!declaresUtf8(text)) return { ok: false, problem: "unsafe_svg", rule: "encoding" }
    const rule = unsafeSvgRuleOf(text)
    if (rule) return { ok: false, problem: "unsafe_svg", rule }
  }
  return { ok: true, format, contentType: ASSET_CONTENT_TYPES[format] }
}

/** A refusal in a sentence, for errors and the widget's status. */
export const describeAssetProblem = (
  kind: AssetKind,
  inspection: Extract<AssetInspection, { ok: false }>
): string => {
  switch (inspection.problem) {
    case "too_large":
      return `larger than the ${Math.round((inspection.maxBytes ?? 0) / KIB)} KB a ${kind} file may weigh`
    case "unsupported_type":
      return `not a ${kind} file: it must be ${ASSET_FORMATS[kind].map((f) => f.toUpperCase()).join(", ")}`
    case "unsafe_svg":
      return `an SVG with ${inspection.rule === "encoding" ? "an encoding other than UTF-8" : `unsafe content (${inspection.rule})`}`
    default:
      return "empty or malformed"
  }
}

/** The extension a format is stored with. */
export const assetExtension = (format: AssetFormat): string => format

/** The model's icon format (`AppearanceIconFile.format`) of an image format. */
export const iconFormatOfAsset = (format: AssetFormat): AppearanceIconFormat =>
  format === "png" ? "PNG" : format === "jpg" ? "JPG" : "SVG"

/** The model's font format (`AppearanceFontFile.format`) of a font format. */
export const fontFormatOfAsset = (format: AssetFormat): AppearanceFontFormat =>
  format === "woff2" ? "WOFF2" : format === "ttf" ? "TTF" : format === "otf" ? "OTF" : "WOFF"

/** The file name without any path, control characters or surrounding blanks. */
export const cleanFileName = (original: string, kind: AssetKind, format: AssetFormat): string => {
  const base = original.split(/[\\/]/).pop() ?? ""
  const clean = Array.from(withoutControlCharacters(base).trim()).slice(0, 255).join("")
  return clean || `${kind}.${format}`
}

/**
 * The weight a font file name says ("BrandSans-SemiBold.woff2" → 600): ExtraBold, Black, Heavy,
 * 800 or 900 → 800, SemiBold, DemiBold or 600 → 600, Bold or 700 → 700, anything else → 400.
 */
export function fontWeightFromName(name: string): AppearanceFontWeight {
  const base = name.trim().replace(/\.[a-z0-9]+$/i, "")
  const letters = base.toLowerCase().replaceAll(/[^a-z]/g, "")
  const numbers = new Set(base.split(/[^a-z0-9]+/i).filter((word) => /^\d+$/.test(word)))
  if (/(extra|ultra)bold|black|heavy/.test(letters) || numbers.has("800") || numbers.has("900"))
    return 800
  if (/(semi|demi)bold/.test(letters) || numbers.has("600")) return 600
  if (letters.includes("bold") || numbers.has("700")) return 700
  return 400
}

const STYLE_WORDS: ReadonlySet<string> = new Set([
  "regular",
  "normal",
  "book",
  "roman",
  "medium",
  "light",
  "thin",
  "hairline",
  "italic",
  "oblique",
  "bold",
  "semi",
  "demi",
  "extra",
  "ultra",
  "semibold",
  "demibold",
  "extrabold",
  "ultrabold",
  "black",
  "heavy",
  "webfont",
  "variable",
  "vf",
])

const isStyleWord = (word: string): boolean =>
  STYLE_WORDS.has(word.toLowerCase()) || /^\d+$/.test(word)

/**
 * The family a font file belongs to, by its name: the style words dropped and camel case split
 * ("BrandSans-SemiBold.woff2" → "Brand Sans"). Null when nothing is left.
 */
export function fontFamilyFromName(name: string): string | null {
  const base = name.trim().replace(/\.[a-z0-9]+$/i, "")
  const words = base
    .split(/[-_\s]+/)
    .filter((word) => word && !isStyleWord(word))
    .flatMap((word) => word.replaceAll(/([a-z])([A-Z])/g, "$1 $2").split(" "))
    .filter((word) => !isStyleWord(word))
  return words.length > 0 ? words.join(" ") : null
}

/** A file name as matched against the icons: lowercase, without accents or extension. */
export function matchableFileName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .replace(/\.[a-z0-9]+$/, "")
}

/**
 * `assignments` (icon id → file id) with the icons still free matched to the files still unused by
 * name: first a file whose name holds the icon's id, then one holding any of its keywords. Each
 * file goes to one icon at most.
 */
export function matchIconFiles(
  files: readonly Pick<AppearanceIconFile, "id" | "name">[],
  icons: readonly AppearanceFamilyIcon[],
  assignments: Readonly<Record<string, string>>
): Record<string, string> {
  const next = { ...assignments }
  const used = new Set(Object.values(next))
  const names = new Map(files.map((file) => [file.id, matchableFileName(file.name)]))
  const passes: ((icon: AppearanceFamilyIcon, name: string) => boolean)[] = [
    (icon, name) => name.includes(icon.id),
    (icon, name) => icon.keywords.some((keyword) => name.includes(keyword)),
  ]
  for (const matches of passes) {
    for (const icon of icons) {
      if (next[icon.id]) continue
      const file = files.find(
        (candidate) => !used.has(candidate.id) && matches(icon, names.get(candidate.id) ?? "")
      )
      if (file) {
        next[icon.id] = file.id
        used.add(file.id)
      }
    }
  }
  return next
}
