// viewer_appearance: the portal's "Personalización — Kioscos y pantallas" in the chat. It reads a
// map's kiosk (`totem`) and QR (`directory`) appearance through the viewer (signed-in MapVX staff),
// draws the kiosk preview in an MCP App, and, for a proposed change, answers exactly what the MapVX
// agent connector's draft tools take. It writes nothing itself.
import { readFile } from "node:fs/promises"
import * as z from "zod"
import {
  APPEARANCE_DEFAULTS,
  DIRECTORY_FALLBACK_ICON,
  ICON_FAMILIES,
  PREVIEW_STORE_ICON,
  SAMPLE_PREVIEW_TILES,
  applyChangesToOther,
  applySettingsPatch,
  buildAppearanceTheme,
  pickPinStores,
  readWelcome,
  writeWelcome,
  settingsFromTheme,
  type AppearanceProduct,
  type AppearanceSettings,
} from "./appearance.ts"
import { PLACE_CATEGORY_ICONS } from "./placeCategoryIcons.ts"
import {
  fontFamilyFromName,
  fontFormatOfAsset,
  fontWeightFromName,
  iconFormatOfAsset,
  type AssetKind,
} from "./appearanceAssets.ts"
import {
  AssetFileError,
  assetDataUrl,
  dataUrlBytes,
  isLocalFileRef,
  readLocalAsset,
  stashAsset,
  type LocalAsset,
} from "./appearanceFiles.ts"

/**
 * The MapVX agent connector's upload tools (backend-mono): start answers a presigned POST upload
 * (or `status: 'stored'` with the asset at once when MapVX already holds the file), finish checks
 * and stores it and answers the asset with its URL.
 */
export const CONNECTOR_ASSET_TOOLS = {
  start: "config_asset_upload_start",
  finish: "config_asset_upload_finish",
} as const

export const APPEARANCE_META_KEY = "mapvx/appearance"
const PRODUCTS: readonly AppearanceProduct[] = ["totem", "directory"]

/** The page draws what the result carries, and loads only the Google fonts a theme names. */
export const APPEARANCE_UI_META = {
  ui: {
    csp: {
      connectDomains: [],
      resourceDomains: ["https://fonts.googleapis.com", "https://fonts.gstatic.com"],
    },
    prefersBorder: true,
  },
}

/** What the viewer page answers to `appearance` (viewer/app.js, viewer/appearance.js). */
interface ProductRead {
  readonly layer: { readonly id: string; readonly kind: string } | null
  readonly theme: Record<string, unknown> | null
  readonly liveTheme: Record<string, unknown> | null
  readonly themeSource: string | null
  readonly overridden: boolean
  readonly unpublished: boolean
  readonly welcomeUnpublished: boolean
  readonly draftHash: string | null
  readonly welcome: unknown
  readonly liveWelcome: unknown
  readonly defaultLanguage: string
  readonly languages: readonly string[]
  readonly menu: {
    readonly items: ReadonlyArray<{ readonly icon: string | null; readonly logo: string | null }>
    readonly from: string
  }
}
interface StoreRead {
  readonly id: string
  readonly title: string
  readonly category: string | null
  readonly categoryId: string | null
  readonly logo: string | null
  readonly floors: readonly string[]
  readonly position: { readonly lat: number; readonly lng: number }
}
interface AppearanceRead {
  readonly map: { readonly id: string; readonly title: string }
  readonly floor: { readonly key: string; readonly name: string }
  readonly center: { readonly lat: number; readonly lng: number }
  readonly place: string
  readonly stores: readonly StoreRead[]
  readonly products: Record<AppearanceProduct, ProductRead>
}

type Viewer = {
  command: (type: string, args: Record<string, unknown>, timeoutMs: number) => Promise<unknown>
}

const welcomeText = z.record(
  z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/, "A language code such as es or en"),
  z.string().max(48, "A welcome text holds at most 48 characters")
)

const menuItemKey = z.union([z.string().max(80), z.record(z.string(), z.string().max(80))])
const menuOp = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("add"),
    item: z.looseObject({ id: z.string().min(1).max(200), key: menuItemKey }),
    parentId: z.string().min(1).nullable().optional(),
    index: z.number().int().min(0).optional(),
  }),
  z.object({ op: z.literal("update"), id: z.string().min(1), patch: z.looseObject({}) }),
  z.object({
    op: z.literal("move"),
    id: z.string().min(1),
    parentId: z.string().min(1).nullable().optional(),
    index: z.number().int().min(0),
  }),
  z.object({ op: z.literal("remove"), id: z.string().min(1) }),
])

export const appearanceInput = z.object({
  product: z
    .enum(["totem", "directory"])
    .default("totem")
    .describe("totem = Kiosco, directory = QR (the web directory a QR opens)"),
  place: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[\w.:-]+$/)
    .optional()
    .describe("The map's firebaseId (connector map_list); the map the viewer shows when left out"),
  variant: z
    .enum(["vertical", "horizontal", "desktop", "mobile"])
    .optional()
    .describe(
      "Preview only: a kiosk is vertical or horizontal, the QR directory desktop or mobile"
    ),
  settings: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      "A proposed change, as a part of the settings (same shape as `settings` in the answer), for example " +
        '{"colors":{"primary":"#0C0C0C"},"layout":{"columns":4}}. It is previewed and checked, not saved'
    ),
  applyToAll: z
    .boolean()
    .default(true)
    .describe("Apply the proposed settings to both products, as the portal does by default"),
  welcome: welcomeText
    .optional()
    .describe(
      'A proposed welcome text of the home screen by language (Directorio tab), for example {"es":"Bienvenido"}'
    ),
  menuOps: z
    .array(menuOp)
    .max(200)
    .optional()
    .describe(
      "Proposed changes to the Directory categories (the product layer's menu): add, update, move, remove by item id, " +
        "as config_operation_request patch-menu takes them; an item's `logo` (its tile picture) may be a file on this " +
        "computer. Previewed only"
    ),
  assetUrls: z
    .record(
      z.string().regex(/^[0-9a-f]{64}$/, "A file's sha256, as `uploads` gives it"),
      z.url().startsWith("https://")
    )
    .optional()
    .describe(
      "The stored URL of each uploaded file, by its sha256 (from `uploads`): the files the change names on this " +
        "computer are then written with these URLs, and `toSave` holds the draft calls"
    ),
})
export type AppearanceInput = z.infer<typeof appearanceInput>

/** Largest asset embedded in the result (a pin, an icon, a font weight, a tile picture or a logo). */
const ASSET_MAX_BYTES = 1_200_000
/** All embedded assets together. */
const ASSETS_MAX_BYTES = 6_000_000
const ASSET_TYPES =
  /^(image\/(svg\+xml|png|jpe?g|webp|gif)|font\/(woff2?|ttf|otf)|application\/(font-woff2?|x-font-ttf|x-font-otf|octet-stream))/

/** Every https address a settings object or a menu draws: custom pin, icon files, font files. */
const assetUrls = (settings: AppearanceSettings): string[] => {
  const found: string[] = []
  const walk = (value: unknown, key = ""): void => {
    if (typeof value === "string") {
      if (/^(src|url)$/.test(key) && value.startsWith("https://")) found.push(value)
      return
    }
    if (Array.isArray(value)) value.forEach((item) => walk(item, key))
    else if (value && typeof value === "object")
      for (const [name, item] of Object.entries(value)) walk(item, name)
  }
  walk(settings.icons)
  walk(settings.typography)
  return found
}

/**
 * Fetches each asset once into a data URL: the widget may load nothing, and a font or an image of
 * the asset bucket or a store logo would be blocked. What fails or is too large stays out; the
 * widget then draws its fallback.
 */
const embedAssets = async (urls: Iterable<string>): Promise<Record<string, string>> => {
  const assets: Record<string, string> = {}
  let total = 0
  const unique = [...new Set(urls)].filter((url) => url.startsWith("https://")).slice(0, 80)
  const fetched = await Promise.all(
    unique.map(async (url) => {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: "follow" })
        if (!response.ok) return null
        const type = (response.headers.get("content-type") ?? "")
          .split(";")[0]!
          .trim()
          .toLowerCase()
        const bytes = Buffer.from(await response.arrayBuffer())
        if (bytes.length > ASSET_MAX_BYTES) return null
        const mime = ASSET_TYPES.test(type) ? type : guessType(url)
        if (!mime) return null
        return { url, data: `data:${mime};base64,${bytes.toString("base64")}`, size: bytes.length }
      } catch {
        return null
      }
    })
  )
  for (const item of fetched) {
    if (!item || total + item.size > ASSETS_MAX_BYTES) continue
    total += item.size
    assets[item.url] = item.data
  }
  return assets
}

const guessType = (url: string): string | null => {
  const extension = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase()
  const types: Record<string, string> = {
    svg: "image/svg+xml",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
    otf: "font/otf",
  }
  return extension ? (types[extension] ?? null) : null
}

type IconCatalog = { solid: Record<string, unknown>; regular: Record<string, unknown> }
let iconCatalog: Promise<IconCatalog | null> | undefined

/** The glyphs the widget draws by itself: its rail, map controls, tiles' fallbacks and the editors. */
const FIXED_ICONS = [
  "magnifying-glass",
  "language",
  "universal-access",
  "house",
  "person-walking",
  "location-crosshairs",
  "plus",
  "minus",
  "location-arrow",
  "folder",
  "store",
  "circle-info",
  "link",
  "phone",
  "ellipsis",
  "image",
  "shapes",
  "map",
  "calendar",
  "bell-concierge",
  "palette",
  "restroom",
  "utensils",
  "shirt",
  "building-columns",
  "square-parking",
  "clock",
  "globe",
  "location-dot",
  "tag",
  "bag-shopping",
  "shoe-prints",
  "paint-roller",
  "gift",
]

const pickIcons = async (
  file: string,
  names: Iterable<string>
): Promise<{ solid: Record<string, unknown>; regular: Record<string, unknown> }> => {
  iconCatalog ??= readFile(file, "utf8")
    .then((text) => JSON.parse(text) as IconCatalog)
    .catch(() => null)
  const catalog = await iconCatalog
  const solid: Record<string, unknown> = {}
  const regular: Record<string, unknown> = {}
  if (!catalog) return { solid, regular }
  for (const raw of names) {
    const name = raw.replace(/^fa-/, "")
    if (catalog.solid[name]) solid[name] = catalog.solid[name]
    if (catalog.regular[name]) regular[name] = catalog.regular[name]
  }
  return { solid, regular }
}

const familyGlyphs = (): string[] => [
  ...ICON_FAMILIES.flatMap((family) => family.icons.map((icon) => icon.glyph)),
  ...SAMPLE_PREVIEW_TILES.map((tile) => tile.icon[1]),
  DIRECTORY_FALLBACK_ICON[1],
  PREVIEW_STORE_ICON[1],
]

/** The calls that save a proposal as drafts, in order: the connector's, or this plugin's. */
interface DraftCall {
  /** Whose tool: the MapVX agent connector's (default) or this plugin's. */
  readonly server?: "plugin"
  readonly tool: string
  readonly input: Record<string, unknown>
  readonly why: string
}

/** A file the change names, resolved: the preview's data URL, or the stored URL once uploaded. */
interface ResolvedFiles {
  readonly settings: Record<string, unknown> | undefined
  readonly menuOps: AppearanceInput["menuOps"]
  /** Files still to upload, once each, in the order the change names them. */
  readonly pending: LocalAsset[]
  /** The data URLs of the preview, by the file they stand for (to keep them out of the text). */
  readonly previews: Map<string, LocalAsset>
  readonly errors: string[]
}

type Json = Record<string, unknown>
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const stripExtension = (name: string): string => name.replace(/\.[a-z0-9]+$/i, "")

/**
 * The files a change names on this computer (a path, a `file://` URL) or inline (a `data:` URL):
 * the custom pin, a replaced family's files, the uploaded font's files and a category's `logo`.
 * Each is checked as the upload checks it; it then reads as its stored URL when `assetUrls` has
 * one, else as a data URL for the preview, and joins `pending`. Fields a file tells (name, size,
 * format, a font's weight and family) are filled in when left out.
 */
export const resolveChangeFiles = async (
  input: Pick<AppearanceInput, "settings" | "menuOps" | "assetUrls">
): Promise<ResolvedFiles> => {
  const settings = input.settings ? (structuredClone(input.settings) as Json) : undefined
  const menuOps = input.menuOps ? structuredClone(input.menuOps) : undefined
  const pending = new Map<string, LocalAsset>()
  const previews = new Map<string, LocalAsset>()
  const errors: string[] = []

  /** The URL `src` is written with, or null when the file cannot be used. */
  const resolveSrc = async (
    src: unknown,
    kind: AssetKind,
    path: string,
    name?: unknown
  ): Promise<{ url: string; asset: LocalAsset } | null | undefined> => {
    if (typeof src !== "string") return undefined
    const inline = /^data:/i.test(src)
    if (!inline && !isLocalFileRef(src)) return undefined
    try {
      let asset: LocalAsset
      let data: Uint8Array
      if (inline) {
        const bytes = dataUrlBytes(src)
        if (!bytes) throw new AssetFileError("not a readable data: URL")
        const fileName = typeof name === "string" && name.trim() ? name : `${kind}`
        asset = (await stashAsset(kind, fileName, bytes)).asset
        data = bytes
      } else {
        ;({ asset, data } = await readLocalAsset(src, kind))
      }
      const stored = input.assetUrls?.[asset.sha256]
      if (stored) return { url: stored, asset }
      pending.set(asset.sha256, asset)
      const url = assetDataUrl(asset, data)
      previews.set(url, asset)
      return { url, asset }
    } catch (error) {
      errors.push(
        `${path}: ${error instanceof AssetFileError ? error.message : "the file cannot be read"}`
      )
      return null
    }
  }

  const icons = isRecord(settings?.icons) ? settings.icons : undefined
  if (icons && isRecord(icons.customPin)) {
    const pin = icons.customPin
    const resolved = await resolveSrc(pin.src, "pin", "icons.customPin.src", pin.name)
    if (resolved === null) delete icons.customPin
    else if (resolved) {
      pin.src = resolved.url
      pin.name ??= stripExtension(resolved.asset.fileName)
    }
  }
  if (icons && isRecord(icons.customFamilies)) {
    for (const [family, value] of Object.entries(icons.customFamilies)) {
      if (!isRecord(value) || !Array.isArray(value.files)) continue
      const files: unknown[] = []
      for (const [index, file] of value.files.entries()) {
        if (!isRecord(file)) {
          files.push(file)
          continue
        }
        const at = `icons.customFamilies.${family}.files.${index}.src`
        const resolved = await resolveSrc(file.src, "icon", at, file.name)
        if (resolved === null) continue
        if (resolved) {
          file.src = resolved.url
          file.name ??= resolved.asset.fileName
          file.size ??= resolved.asset.bytes
          file.format ??= iconFormatOfAsset(resolved.asset.format)
          file.id ??= resolved.asset.sha256.slice(0, 12)
        }
        files.push(file)
      }
      value.files = files
      // An icon whose file was refused goes back to MapVX's: no assignment names a missing file.
      if (isRecord(value.assignments)) {
        const ids = new Set(files.filter(isRecord).map((file) => file.id))
        value.assignments = Object.fromEntries(
          Object.entries(value.assignments).filter(([, id]) => ids.has(id))
        )
      }
    }
  }
  const typography = isRecord(settings?.typography) ? settings.typography : undefined
  if (typography && isRecord(typography.customFont)) {
    const font = typography.customFont
    if (Array.isArray(font.files)) {
      const files: unknown[] = []
      for (const [index, file] of font.files.entries()) {
        if (!isRecord(file)) {
          files.push(file)
          continue
        }
        const at = `typography.customFont.files.${index}.src`
        const resolved = await resolveSrc(file.src, "font", at, file.name)
        if (resolved === null) continue
        if (resolved) {
          file.src = resolved.url
          file.name ??= resolved.asset.fileName
          file.size ??= resolved.asset.bytes
          file.format ??= fontFormatOfAsset(resolved.asset.format)
          file.weight ??= fontWeightFromName(String(file.name))
        }
        files.push(file)
      }
      font.files = files
      const first = files.find(isRecord)
      if (font.family === undefined && first && typeof first.name === "string")
        font.family = fontFamilyFromName(first.name) ?? stripExtension(first.name)
    }
  }
  for (const [index, op] of (menuOps ?? []).entries()) {
    const holder = op.op === "add" ? op.item : op.op === "update" ? op.patch : undefined
    if (!holder) continue
    const resolved = await resolveSrc(holder.logo, "category", `menuOps.${index}.logo`)
    if (resolved === null) delete holder.logo
    else if (resolved) holder.logo = resolved.url
  }
  return { settings, menuOps, pending: [...pending.values()], previews, errors }
}

/**
 * `value` with every data URL replaced by a short note: the preview's by the file it stands for,
 * others (an inline file a theme holds) by their length, so the answer's text stays readable.
 */
const withoutDataUrls = (value: unknown, previews: Map<string, LocalAsset>): unknown => {
  if (typeof value === "string") {
    if (!/^data:/i.test(value)) return value
    const asset = previews.get(value)
    return asset
      ? `<file ${asset.fileName}, sha256 ${asset.sha256}, not uploaded yet>`
      : `<inline file, ${value.length} characters>`
  }
  if (Array.isArray(value)) return value.map((item) => withoutDataUrls(item, previews))
  if (isRecord(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, withoutDataUrls(item, previews)])
    )
  return value
}

export interface AppearanceDeps {
  readonly viewer: () => Promise<Viewer>
  readonly iconsFile: string
  readonly loadMs: number
}

/** Reads, previews and prepares a change. Throws what the viewer answered when it fails. */
export const runAppearance = async (deps: AppearanceDeps, input: AppearanceInput) => {
  const viewer = await deps.viewer()
  const read = (await viewer.command(
    "appearance",
    { place: input.place },
    deps.loadMs
  )) as AppearanceRead
  // The kiosk's map: the floor the viewer shows, as the inline map draws it. A floor too large for
  // the chat leaves the preview without its map, not without the rest.
  let inlineMap: unknown = null
  let mapProblem: string | null = null
  try {
    inlineMap = await viewer.command("inlineMap", {}, deps.loadMs)
  } catch (error) {
    mapProblem = error instanceof Error ? error.message : String(error)
  }

  const product = input.product
  const other = product === "totem" ? "directory" : "totem"
  const settings = {} as Record<AppearanceProduct, AppearanceSettings>
  const live = {} as Record<AppearanceProduct, AppearanceSettings>
  for (const name of PRODUCTS) {
    settings[name] = settingsFromTheme(read.products[name].theme)
    live[name] = settingsFromTheme(read.products[name].liveTheme)
  }

  // The proposal: the edited product takes the patch; with applyToAll, the other product takes
  // only the paths that changed, on top of its own settings (the portal's rule).
  const proposed: Partial<Record<AppearanceProduct, AppearanceSettings>> = {}
  const changed: Partial<Record<AppearanceProduct, string[]>> = {}
  // Files the change names (on this computer or inline) are checked first and drawn from data URLs
  // until uploaded; then they read as their stored URLs.
  const files = await resolveChangeFiles(input)
  let errors: string[] = [...files.errors]
  let adjusted: string[] = []
  if (files.settings) {
    const result = applySettingsPatch(settings[product], files.settings)
    errors = [...errors, ...result.errors]
    adjusted = result.adjusted
    if (result.changed.length) {
      proposed[product] = result.settings
      changed[product] = result.changed
      if (input.applyToAll) {
        const next = applyChangesToOther(settings[other], result.settings, result.changed)
        proposed[other] = next
        changed[other] = result.changed
      }
    }
  }

  const calls: DraftCall[] = []
  // A product without a layer of its own gets one first, once, whatever the calls that follow.
  const created = new Set<AppearanceProduct>()
  const layerRef = (name: AppearanceProduct): string => {
    const layer = read.products[name].layer
    if (layer) return layer.id
    if (!created.has(name)) {
      created.add(name)
      calls.push({
        tool: "config_product_layer_create",
        input: { place: read.place, product: name },
        why: `${name} has no layer of its own yet: create it, then use its id as layerId below`,
      })
    }
    return `<id of the ${name} layer config_product_layer_create returns>`
  }
  for (const name of PRODUCTS) {
    const next = proposed[name]
    const patch: Record<string, unknown> = {}
    if (next) patch.css_customization = buildAppearanceTheme(read.products[name].theme, next)
    if (input.welcome && name === product) {
      const language = read.products[name].defaultLanguage
      const current = readWelcome(read.products[name].welcome, language)
      patch.welcome_message = writeWelcome(
        { ...current, byLang: { ...current.byLang, ...input.welcome } },
        language
      )
    }
    if (Object.keys(patch).length === 0) continue
    calls.push({
      tool: "config_draft_update",
      input: { layerId: layerRef(name), patch },
      why: `the ${name === "totem" ? "kiosk" : "QR"} draft (the whole theme: the column is replaced, not merged)`,
    })
  }
  if (files.menuOps?.length) {
    calls.push({
      tool: "config_operation_request",
      input: {
        operation: "patch-menu",
        input: { layerId: layerRef(product), ops: files.menuOps },
      },
      why: "the Directory categories: menus have no drafts, so this is a proposal MapVX staff approve; it applies on approval",
    })
  }
  // A theme or a menu only ever holds stored URLs: while a file is not uploaded, saving starts with
  // the uploads, and this tool, called again with their URLs, answers the draft calls.
  const uploads = files.pending.map((asset) => ({
    sha256: asset.sha256,
    kind: asset.kind,
    fileName: asset.fileName,
    contentType: asset.contentType,
    bytes: asset.bytes,
  }))
  if (uploads.length && calls.length) {
    calls.length = 0
    for (const upload of uploads) {
      calls.push(
        {
          tool: CONNECTOR_ASSET_TOOLS.start,
          input: {
            kind: upload.kind,
            fileName: upload.fileName,
            size: upload.bytes,
            sha256: upload.sha256,
          },
          why: `upload ${upload.fileName} (${upload.kind}): status 'stored' when MapVX already holds it (its asset.url is the url: skip the next two calls), else status 'upload' with an uploadId and a presigned upload`,
        },
        {
          server: "plugin",
          tool: "appearance_upload_file",
          input: {
            sha256: upload.sha256,
            url: `<upload.url ${CONNECTOR_ASSET_TOOLS.start} answered>`,
            fields: `<upload.fields ${CONNECTOR_ASSET_TOOLS.start} answered, unchanged>`,
            fileField: `<upload.fileField ${CONNECTOR_ASSET_TOOLS.start} answered>`,
          },
          why: "sends the file to that presigned upload, before its expiresAt (15 minutes)",
        },
        {
          tool: CONNECTOR_ASSET_TOOLS.finish,
          input: { uploadId: `<uploadId ${CONNECTOR_ASSET_TOOLS.start} answered>` },
          why: "checks and stores the file; answers its asset.url (on upload_not_found, start again)",
        }
      )
    }
    calls.push({
      server: "plugin",
      tool: "viewer_appearance",
      input: {
        "…": "the same input as this call",
        assetUrls: Object.fromEntries(
          uploads.map((upload) => [upload.sha256, `<asset.url of ${upload.fileName}>`])
        ),
      },
      why: "previews the change with the stored files and answers the draft calls to make then (its toSave)",
    })
  }

  // What the widget draws: pins' stores (their logos), assets the settings name, menu pictures.
  const drawn = [settings[product], live[product], proposed[product]].filter(
    (value): value is AppearanceSettings => Boolean(value)
  )
  // The stores the kiosk's map shows pins on, as the portal picks them, with their category's glyph.
  const pinStores = pickPinStores(
    read.stores.map((store) => ({
      id: store.id,
      name: store.title,
      position: store.position,
      floorId: store.floors.includes(read.floor.key) ? read.floor.key : (store.floors[0] ?? null),
      logo: store.logo,
      categoryGlyph: (store.categoryId && PLACE_CATEGORY_ICONS[store.categoryId]) || null,
    })),
    read.center,
    read.floor.key,
    4
  )
  const urls = [
    ...drawn.flatMap(assetUrls),
    ...pinStores.map((store) => store.logo).filter((url): url is string => Boolean(url)),
    ...PRODUCTS.flatMap((name) =>
      read.products[name].menu.items
        .map((item) => item.logo)
        .filter((url): url is string => Boolean(url))
    ),
  ]
  const iconNames = [
    ...FIXED_ICONS,
    ...familyGlyphs(),
    ...pinStores.map((store) => store.icon[1]),
    ...PRODUCTS.flatMap((name) =>
      read.products[name].menu.items
        .map((item) => item.icon)
        .filter((icon): icon is string => Boolean(icon))
    ),
  ]
  const [assets, icons] = await Promise.all([
    embedAssets(urls),
    pickIcons(deps.iconsFile, iconNames),
  ])

  const snapshot = {
    map: read.map,
    place: read.place,
    floor: read.floor,
    center: read.center,
    product,
    variant: input.variant ?? null,
    applyToAll: input.applyToAll,
    stores: pinStores,
    products: Object.fromEntries(
      PRODUCTS.map((name) => {
        const { theme: _theme, liveTheme: _liveTheme, ...rest } = read.products[name]
        return [
          name,
          {
            ...rest,
            settings: settings[name],
            liveSettings: live[name],
            proposed: proposed[name] ?? null,
          },
        ]
      })
    ),
    proposal:
      input.settings || input.welcome || input.menuOps
        ? {
            settings: files.settings ?? null,
            welcome: input.welcome ?? null,
            menuOps: files.menuOps ?? null,
            changed,
            errors,
            adjusted,
          }
        : null,
    inlineMap,
    mapProblem,
    assets,
    icons,
    defaults: APPEARANCE_DEFAULTS,
  }

  const productState = (name: AppearanceProduct) => ({
    layer: read.products[name].layer?.id ?? null,
    themeFrom: read.products[name].themeSource,
    unpublishedDraft: read.products[name].unpublished,
    // publish-config takes the layer's current draft hash.
    draftHash: read.products[name].draftHash,
    overriddenByVariant: read.products[name].overridden,
    settings: settings[name],
    ...(proposed[name] ? { proposed: proposed[name], changed: changed[name] } : {}),
  })
  const summary = {
    map: read.map,
    place: read.place,
    product,
    products: { totem: productState("totem"), directory: productState("directory") },
    welcome: read.products[product].welcome,
    languages: [read.products[product].defaultLanguage, ...read.products[product].languages],
    categories: read.products[product].menu.items,
    ...(snapshot.proposal
      ? { errors, adjusted, ...(uploads.length ? { uploads } : {}), toSave: calls }
      : {}),
    ...(mapProblem ? { mapProblem } : {}),
  }
  // The answer names files by name and sha256: their bytes travel only to the widget.
  const told = withoutDataUrls(summary, files.previews) as typeof summary
  const name = product === "totem" ? "kiosk" : "QR directory"
  const text =
    `Personalization of ${read.map.title} (${name}).` +
    (read.products[product].unpublished ? " Its theme has an unpublished draft." : "") +
    (errors.length ? ` Not valid, left unchanged: ${errors.join("; ")}.` : "") +
    (adjusted.length ? ` Out of range, brought into range: ${adjusted.join("; ")}.` : "") +
    (snapshot.proposal
      ? uploads.length && calls.length
        ? ` Previewed, not saved. It uses ${uploads.length} file(s) not uploaded yet (\`uploads\`). To save it, after the person says yes, make the calls in \`toSave\` in order: the connector's, and this plugin's (\`server: "plugin"\`), filling each <…> with what the call before answered (when start answers status 'stored', skip that file's upload and finish and use its asset.url); the last one, viewer_appearance with \`assetUrls\`, answers the draft calls.`
        : calls.length
          ? " Previewed, not saved. To save it, after the person says yes, make the connector calls in `toSave`, in order, with their input as given."
          : " The proposal changes nothing."
      : "") +
    `\n${JSON.stringify(told)}`
  return {
    content: [{ type: "text" as const, text }],
    structuredContent: told,
    _meta: { [APPEARANCE_META_KEY]: snapshot },
  }
}
