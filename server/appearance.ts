/**
 * The client portal's "Personalización — Kioscos y pantallas" editor as pure logic: the settings a
 * client customizes per product (totems, directory) of a map, how they are checked on edit, how
 * they are read back from and written into a configuration layer's theme (`css_customization`),
 * and the pure parts of its live preview. Bundled both into the MCP server and into a browser
 * widget, so it has no runtime dependencies and no `node:` imports.
 *
 * Ported from mvx-client-portal `src/app/modules/admin/components/channels-appearance/`, keeping
 * its behaviour:
 * - `channels-appearance.model.ts`: settings shape, defaults, ranges, choices, icon families,
 *   Google fonts, clamps, weight fitting;
 * - `appearance-theme.ts`: reading settings back from a theme, normalization, building the theme;
 * - `appearance-settings-changes.ts`: changed settings and "apply this style to all products";
 * - `channels-appearance-store.service.ts`: the rules each edit is checked with
 *   ({@link applySettingsPatch});
 * - `appearance-pin-shapes.ts`, `appearance-fonts.service.ts`, `appearance-directory.model.ts`;
 * - `appearance-preview/appearance-preview-{stores,tiles,directory}.ts` and the preview
 *   component's sample pins and screen sizes;
 * - `src/app/modules/shared/utils/color.util.ts` (`normalizeHex`) and
 *   `src/app/modules/admin/utils/menu-tree.ts` (`localizedDisplay`).
 */

// ---------------------------------------------------------------------------------------------
// Settings shape
// ---------------------------------------------------------------------------------------------

/** Product whose appearance is edited: the totems or the directory (web and QR). */
export type AppearanceProduct = "totem" | "directory"

export const APPEARANCE_PRODUCTS: readonly AppearanceProduct[] = ["totem", "directory"]

/**
 * Screen a product is previewed on: a totem stands vertical or horizontal, the directory opens on
 * a desktop or a mobile browser.
 */
export type AppearanceVariant = "horizontal" | "vertical" | "desktop" | "mobile"

/** The colors of the Colors & graphics tab, in the order the panel lists them. */
export type AppearanceColorRole = "primary" | "secondary" | "icons"

/** Canonical uppercase hex (`#RRGGBB`) per color role. */
export type AppearanceColors = Record<AppearanceColorRole, string>

/** Spacing and card settings of the Layout tab, in kiosk screen pixels. */
export type AppearanceLayoutSetting =
  "horizontalGap" | "verticalGap" | "cornerRadius" | "borderWidth" | "innerSpacing"

/**
 * A spot of the map frame for the controls drawn over the map (Figma v0.2 "Map controls": a 3 × 3
 * picker whose center stays free for the map).
 */
export type AppearanceMapSpot =
  | "top-left"
  | "top-center"
  | "top-right"
  | "middle-left"
  | "middle-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right"

/** How the floor selector lays out its level buttons. */
export type AppearanceOrientation = "vertical" | "horizontal"

/** The controls drawn over the map, in panel order. */
export type AppearanceMapControl = "floorSelector" | "mapButtons"

/**
 * Where the floor selector (level buttons) and the map buttons (north, recenter, + / −) sit over
 * the map; the floor selector also has an orientation.
 */
export interface AppearanceMapControls {
  floorSelector: { spot: AppearanceMapSpot; orientation: AppearanceOrientation }
  mapButtons: { spot: AppearanceMapSpot }
}

/** The home category grid, the style of its cards and the map controls. */
export interface AppearanceLayout extends Record<AppearanceLayoutSetting, number> {
  columns: number
  rows: number
  mapControls: AppearanceMapControls
}

/** Side of the pin a place's name is drawn on. */
export type AppearanceLabelPlacement = "top" | "bottom" | "left" | "right"

/** What a place matching the active filter shows on the map. */
export type AppearanceFilterOption = "icons" | "names" | "outline"

/** Built-in shapes of the pin that holds a place's icon, in panel order. */
export type AppearancePinPreset =
  "pin" | "drop" | "circle" | "rounded" | "square" | "hexagon" | "tag"

/** A preset shape, or `custom`: the SVG the client uploaded. */
export type AppearancePinShape = AppearancePinPreset | "custom"

/** A pin shape uploaded by the client. */
export interface AppearanceCustomPin {
  /** File name without the extension, shown on its tile. */
  name: string
  /** The SVG as a `data:image/svg+xml` URL, or the URL the portal stored it at. */
  src: string
}

/** Pin measures listed under "Pin container", in px. */
export type AppearancePinSetting = "pinPadding" | "pinOffset" | "pinSize"

/** Pin measures and the size of a family's icons, in px. */
export type AppearanceIconSetting = AppearancePinSetting | "iconSize"

/** Icon families the client can replace. */
export type AppearanceIconFamily = "menu" | "categories" | "place"

/**
 * Size and color of one family's icons (Figma sets them per family). A null color follows the
 * Icons color of Colors & graphics.
 */
export interface AppearanceFamilyStyle {
  size: number
  color: string | null
}

/** Formats an icon file can have. */
export type AppearanceIconFormat = "SVG" | "PNG" | "JPG"

/** An image the client uploaded to replace icons of a family. */
export interface AppearanceIconFile {
  /** Tells files apart while they are assigned; a new upload of the same name keeps it. */
  id: string
  /** File name as uploaded, extension included. */
  name: string
  /** Weight in bytes. */
  size: number
  /** Format shown next to the size. */
  format: AppearanceIconFormat
  /** The image as a `data:` URL, or the URL the portal stored it at. */
  src: string
}

/**
 * The icon set a client uploaded for one family: the files and which icon each replaces (icon id
 * → file id). An icon left out keeps the MapVX design; one file may replace several icons.
 */
export interface AppearanceCustomFamily {
  files: AppearanceIconFile[]
  assignments: Record<string, string>
}

/**
 * Where the icons inside the map pins come from (Figma v0.2 "Map icon source"): the Font Awesome
 * icon of each category, the client's own designs (uploaded per family), or each place's logo,
 * Font Awesome where it has none.
 */
export type AppearanceMapIconSource = "fontAwesome" | "custom" | "storeLogos"

/** Map behavior and iconography (the Icons tab). */
export interface AppearanceIcons extends Record<AppearancePinSetting, number> {
  mapIconSource: AppearanceMapIconSource
  labelPlacement: AppearanceLabelPlacement
  filter: Record<AppearanceFilterOption, boolean>
  pinShape: AppearancePinShape
  customPin: AppearanceCustomPin | null
  /** Families whose icons the client replaced ("Custom"); the others keep the MapVX icons. */
  customFamilies: Partial<Record<AppearanceIconFamily, AppearanceCustomFamily>>
  /** Size and color of each family's icons. */
  familyStyles: Record<AppearanceIconFamily, AppearanceFamilyStyle>
}

/** Text roles of the Typography tab, in panel order. */
export type AppearanceTypeRole = "headings" | "body" | "labels"

/** Weights a role can take: Regular, Semibold, Bold and Extra (bold). */
export type AppearanceFontWeight = 400 | 600 | 700 | 800

/** How a role's text is capitalized: as typed, all caps, or each word. */
export type AppearanceTextCase = "none" | "uppercase" | "capitalize"

/** Numeric settings of a role: size in px, line height as a multiplier, tracking in %. */
export type AppearanceTypeSetting = "size" | "lineHeight" | "tracking"

/** How one text role looks. */
export interface AppearanceTypeRoleSettings extends Record<AppearanceTypeSetting, number> {
  weight: AppearanceFontWeight
  textCase: AppearanceTextCase
}

/** Formats a font file can have. */
export type AppearanceFontFormat = "WOFF" | "WOFF2" | "TTF" | "OTF"

/** One weight of a font family the client uploaded. */
export interface AppearanceFontFile {
  /** File name as uploaded, extension included. */
  name: string
  /** Weight in bytes. */
  size: number
  weight: AppearanceFontWeight
  format: AppearanceFontFormat
  /** The font as a `data:` URL, or the URL the portal stored it at. */
  src: string
}

/** A font family the client uploaded, one file per weight. */
export interface AppearanceCustomFont {
  /** Name shown ("Brand Sans"), taken from the file names. */
  family: string
  files: AppearanceFontFile[]
}

/** The Typography tab: the font and how each text role looks. */
export interface AppearanceTypography {
  /** Name of a default font, or the uploaded family's when it is the one in use. */
  font: string
  customFont: AppearanceCustomFont | null
  roles: Record<AppearanceTypeRole, AppearanceTypeRoleSettings>
}

/**
 * What the home grid's category tiles show by default (Figma v0.2 Directory "Tile style"): the
 * category icon, an image, or the name alone. A category with an icon of its own ("Custom tile")
 * keeps it whatever the style.
 */
export type AppearanceTileStyle = "icon" | "image" | "name"

/** The Directory tab's settings kept with the theme (its categories live in the menu). */
export interface AppearanceDirectory {
  tileStyle: AppearanceTileStyle
}

/** Everything the editor lets a client customize for one product of one map. */
export interface AppearanceSettings {
  colors: AppearanceColors
  layout: AppearanceLayout
  icons: AppearanceIcons
  typography: AppearanceTypography
  directory: AppearanceDirectory
}

/** `T` with every key optional, at every depth (lists are taken whole). */
export type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T

// ---------------------------------------------------------------------------------------------
// Ranges and choices
// ---------------------------------------------------------------------------------------------

/** Range of a numeric setting, how much its − / + buttons move it and its decimals. */
export interface AppearanceRange {
  readonly min: number
  readonly max: number
  readonly step: number
  readonly decimals: number
}

const APPEARANCE_COLOR_ROLES: readonly AppearanceColorRole[] = ["primary", "secondary", "icons"]

/** Size limits of the home category grid, per axis. */
const GRID_RANGE: AppearanceRange = { min: 1, max: 5, step: 1, decimals: 0 }

/**
 * Range and step of each Layout setting: the − / + buttons move 1 px (Figma's user story); the
 * limits are the prototype's, since Figma leaves them open.
 */
const LAYOUT_RANGES: Readonly<Record<AppearanceLayoutSetting, AppearanceRange>> = {
  horizontalGap: { min: 0, max: 24, step: 1, decimals: 0 },
  verticalGap: { min: 0, max: 24, step: 1, decimals: 0 },
  cornerRadius: { min: 0, max: 24, step: 1, decimals: 0 },
  borderWidth: { min: 0, max: 8, step: 1, decimals: 0 },
  innerSpacing: { min: 4, max: 24, step: 1, decimals: 0 },
}

const LAYOUT_SETTINGS = Object.keys(LAYOUT_RANGES) as AppearanceLayoutSetting[]

/** Range and step of each pin measure and of the icon size, as in the prototype. */
const ICON_RANGES: Readonly<Record<AppearanceIconSetting, AppearanceRange>> = {
  pinPadding: { min: 0, max: 10, step: 1, decimals: 0 },
  pinOffset: { min: 0, max: 10, step: 1, decimals: 0 },
  pinSize: { min: 12, max: 40, step: 2, decimals: 0 },
  iconSize: { min: 20, max: 56, step: 2, decimals: 0 },
}

const PIN_SETTINGS: readonly AppearancePinSetting[] = ["pinPadding", "pinOffset", "pinSize"]

/** Range, step and decimals of each numeric text setting, as in the prototype. */
const TYPE_RANGES: Readonly<Record<AppearanceTypeSetting, AppearanceRange>> = {
  size: { min: 8, max: 72, step: 1, decimals: 0 },
  lineHeight: { min: 0.8, max: 2.2, step: 0.05, decimals: 2 },
  tracking: { min: -10, max: 20, step: 1, decimals: 0 },
}

const TYPE_SETTINGS = Object.keys(TYPE_RANGES) as AppearanceTypeSetting[]

/** The map-control picker's cells row by row; `null` is the center, which cannot be picked. */
export const MAP_CONTROL_SPOT_GRID: readonly (AppearanceMapSpot | null)[] = [
  "top-left",
  "top-center",
  "top-right",
  "middle-left",
  null,
  "middle-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
]

/** The spots a map control can take, with the portal's (Spanish) names. */
export const MAP_CONTROL_SPOTS: readonly { id: AppearanceMapSpot; label: string }[] = [
  { id: "top-left", label: "Arriba a la izquierda" },
  { id: "top-center", label: "Arriba al centro" },
  { id: "top-right", label: "Arriba a la derecha" },
  { id: "middle-left", label: "Al medio a la izquierda" },
  { id: "middle-right", label: "Al medio a la derecha" },
  { id: "bottom-left", label: "Abajo a la izquierda" },
  { id: "bottom-center", label: "Abajo al centro" },
  { id: "bottom-right", label: "Abajo a la derecha" },
]

const MAP_SPOT_IDS: readonly AppearanceMapSpot[] = MAP_CONTROL_SPOTS.map((spot) => spot.id)
const ORIENTATIONS: readonly AppearanceOrientation[] = ["vertical", "horizontal"]
const LABEL_PLACEMENTS: readonly AppearanceLabelPlacement[] = ["top", "bottom", "left", "right"]
const FILTER_OPTIONS: readonly AppearanceFilterOption[] = ["icons", "names", "outline"]
const PIN_PRESETS: readonly AppearancePinPreset[] = [
  "pin",
  "drop",
  "circle",
  "rounded",
  "square",
  "hexagon",
  "tag",
]
const PIN_SHAPE_IDS: readonly AppearancePinShape[] = [...PIN_PRESETS, "custom"]
const MAP_ICON_SOURCES: readonly AppearanceMapIconSource[] = ["fontAwesome", "custom", "storeLogos"]
const ICON_FAMILY_IDS: readonly AppearanceIconFamily[] = ["menu", "categories", "place"]
const TYPE_ROLES: readonly AppearanceTypeRole[] = ["headings", "body", "labels"]
const TILE_STYLES: readonly AppearanceTileStyle[] = ["icon", "image", "name"]
const ICON_FORMATS: readonly AppearanceIconFormat[] = ["SVG", "PNG", "JPG"]
const FONT_FORMATS: readonly AppearanceFontFormat[] = ["WOFF", "WOFF2", "TTF", "OTF"]

/** The weights a role can take, with the portal's names. */
export const FONT_WEIGHTS: readonly { value: AppearanceFontWeight; label: string }[] = [
  { value: 400, label: "Regular" },
  { value: 600, label: "Semibold" },
  { value: 700, label: "Bold" },
  { value: 800, label: "Extra" },
]

const FONT_WEIGHT_VALUES: readonly AppearanceFontWeight[] = FONT_WEIGHTS.map((w) => w.value)

/** How a role's text can be capitalized, with the portal's sample of each. */
export const TEXT_CASES: readonly { id: AppearanceTextCase; label: string }[] = [
  { id: "none", label: "Aa" },
  { id: "uppercase", label: "AA" },
  { id: "capitalize", label: "Ab" },
]

const TEXT_CASE_IDS: readonly AppearanceTextCase[] = TEXT_CASES.map((textCase) => textCase.id)

/**
 * Every numeric range and every list of choices of the settings, shaped for building controls:
 * `ranges` by dotted settings path (`*` stands for any role or family), `choices` by what they
 * pick.
 */
export const APPEARANCE_LIMITS = {
  ranges: {
    "layout.columns": GRID_RANGE,
    "layout.rows": GRID_RANGE,
    "layout.horizontalGap": LAYOUT_RANGES.horizontalGap,
    "layout.verticalGap": LAYOUT_RANGES.verticalGap,
    "layout.cornerRadius": LAYOUT_RANGES.cornerRadius,
    "layout.borderWidth": LAYOUT_RANGES.borderWidth,
    "layout.innerSpacing": LAYOUT_RANGES.innerSpacing,
    "icons.pinPadding": ICON_RANGES.pinPadding,
    "icons.pinOffset": ICON_RANGES.pinOffset,
    "icons.pinSize": ICON_RANGES.pinSize,
    "icons.familyStyles.*.size": ICON_RANGES.iconSize,
    "typography.roles.*.size": TYPE_RANGES.size,
    "typography.roles.*.lineHeight": TYPE_RANGES.lineHeight,
    "typography.roles.*.tracking": TYPE_RANGES.tracking,
  } as const satisfies Record<string, AppearanceRange>,
  choices: {
    product: APPEARANCE_PRODUCTS,
    colorRole: APPEARANCE_COLOR_ROLES,
    mapSpot: MAP_SPOT_IDS,
    orientation: ORIENTATIONS,
    mapControl: ["floorSelector", "mapButtons"] as readonly AppearanceMapControl[],
    mapIconSource: MAP_ICON_SOURCES,
    labelPlacement: LABEL_PLACEMENTS,
    filterOption: FILTER_OPTIONS,
    pinShape: PIN_SHAPE_IDS,
    pinPreset: PIN_PRESETS,
    iconFamily: ICON_FAMILY_IDS,
    iconFormat: ICON_FORMATS,
    typeRole: TYPE_ROLES,
    fontWeight: FONT_WEIGHT_VALUES,
    textCase: TEXT_CASE_IDS,
    fontFormat: FONT_FORMATS,
    tileStyle: TILE_STYLES,
  },
} as const

/**
 * Fonts offered by default (Google Fonts), MapVX's first: Figma's list plus the prototype's
 * Poppins, Lato and Roboto. `weights` are the ones asked to Google Fonts (Lato has no 600 nor
 * 800: the browser draws the nearest).
 */
export const GOOGLE_FONTS: readonly { name: string; weights: readonly number[] }[] = [
  { name: "Open Sans", weights: [400, 600, 700, 800] },
  { name: "Nunito Sans", weights: [400, 600, 700, 800] },
  { name: "Raleway", weights: [400, 600, 700, 800] },
  { name: "Inter", weights: [400, 600, 700, 800] },
  { name: "Montserrat", weights: [400, 600, 700, 800] },
  { name: "Nata Sans", weights: [400, 600, 700, 800] },
  { name: "Poppins", weights: [400, 600, 700, 800] },
  { name: "Lato", weights: [400, 700, 900] },
  { name: "Roboto", weights: [400, 600, 700, 800] },
]

/** One icon of a family, as MapVX ships it. */
export interface AppearanceFamilyIcon {
  /** Key of its replacement in a family's `assignments`. */
  readonly id: string
  /** Name the portal shows (Spanish). */
  readonly label: string
  /** Font Awesome icon (`far`) drawn while it is not replaced. */
  readonly glyph: string
  /**
   * Bits of a file name that tie the file to this icon ("ic-map.svg" holds "map" → Map), as in
   * the prototype, plus Spanish ones; lowercase and without accents.
   */
  readonly keywords: readonly string[]
}

/**
 * The icons of each family, in panel order, with the names (as the portal shows them in Spanish)
 * and keywords of the design's prototype ("Personalización Products Portal - Dev").
 */
export const ICON_FAMILIES: readonly {
  readonly id: AppearanceIconFamily
  readonly label: string
  readonly icons: readonly AppearanceFamilyIcon[]
}[] = [
  {
    id: "menu",
    label: "Menú principal",
    icons: [
      {
        id: "directory",
        label: "Directorio",
        glyph: "bars",
        keywords: ["dir", "list", "store", "menu", "tienda"],
      },
      { id: "map", label: "Mapa", glyph: "map", keywords: ["map"] },
      {
        id: "events",
        label: "Eventos",
        glyph: "calendar",
        keywords: ["event", "calendar", "evento", "calendario"],
      },
      {
        id: "services",
        label: "Servicios",
        glyph: "star",
        keywords: ["service", "star", "info", "servicio"],
      },
    ],
  },
  {
    id: "categories",
    label: "Categorías internas",
    icons: [
      {
        id: "paint",
        label: "Pinturas y terminaciones",
        glyph: "paint-roller",
        keywords: ["paint", "finish", "brush", "roller", "pintura"],
      },
      {
        id: "restrooms",
        label: "Baños",
        glyph: "restroom",
        keywords: ["restroom", "wc", "toilet", "bath", "bano"],
      },
      {
        id: "food",
        label: "Patio de comidas",
        glyph: "utensils",
        keywords: ["food", "court", "restaurant", "dining", "comida"],
      },
      {
        id: "fashion",
        label: "Moda",
        glyph: "shirt",
        keywords: ["fashion", "hanger", "cloth", "apparel", "moda", "ropa"],
      },
      {
        id: "bank",
        label: "Bancos y cajeros",
        glyph: "building-columns",
        keywords: ["bank", "atm", "banco", "cajero"],
      },
      {
        id: "parking",
        label: "Estacionamiento",
        glyph: "square-parking",
        keywords: ["parking", "car", "lot", "estacionamiento", "parqueadero"],
      },
    ],
  },
  {
    id: "place",
    label: "Perfil del lugar",
    icons: [
      { id: "phone", label: "Teléfono", glyph: "phone", keywords: ["phone", "call", "tel"] },
      {
        id: "hours",
        label: "Horario",
        glyph: "clock",
        keywords: ["hour", "clock", "time", "horario"],
      },
      {
        id: "website",
        label: "Sitio web",
        glyph: "globe",
        keywords: ["web", "globe", "site", "link", "sitio"],
      },
    ],
  },
]

/** Variants of each product, in the order the preview offers them, and the one it opens on. */
export const PREVIEW_VARIANTS: Readonly<
  Record<
    AppearanceProduct,
    {
      readonly options: readonly { id: AppearanceVariant; label: string }[]
      readonly default: AppearanceVariant
    }
  >
> = {
  totem: {
    options: [
      { id: "horizontal", label: "Horizontal" },
      { id: "vertical", label: "Vertical" },
    ],
    default: "vertical",
  },
  directory: {
    options: [
      { id: "desktop", label: "Escritorio" },
      { id: "mobile", label: "Móvil" },
    ],
    default: "desktop",
  },
}

const TOTEM_SIZES = { options: ['32"', '43"', '49"', '55"', '65"'], default: '55"' } as const

/**
 * Screen sizes the preview offers per variant, with the one it starts on (totems share their sizes
 * in both orientations). As in the design's prototype, picking a size only relabels the control:
 * the frame keeps its proportions.
 */
export const PREVIEW_SIZES: Readonly<
  Record<AppearanceVariant, { readonly options: readonly string[]; readonly default: string }>
> = {
  horizontal: TOTEM_SIZES,
  vertical: TOTEM_SIZES,
  desktop: { options: ['21.5"', '24"', '27"', '32"'], default: '27"' },
  mobile: { options: ['5.5"', '6.1"', '6.7"'], default: '6.1"' },
}

// ---------------------------------------------------------------------------------------------
// Defaults, copies and comparisons
// ---------------------------------------------------------------------------------------------

/**
 * Values a product starts from (and goes back to on reset). These are the client's kiosk colors,
 * not portal UI colors. Taken from Figma; the colors from the design's prototype
 * ("Personalización Products Portal - Dev"), since Figma's inputs still show placeholders.
 */
export const APPEARANCE_DEFAULTS: AppearanceSettings = {
  colors: {
    primary: "#0C0C0C",
    secondary: "#276EF1",
    icons: "#667085",
  },
  layout: {
    columns: 3,
    rows: 3,
    horizontalGap: 7,
    verticalGap: 7,
    cornerRadius: 7,
    borderWidth: 1,
    innerSpacing: 4,
    mapControls: {
      floorSelector: { spot: "top-left", orientation: "vertical" },
      mapButtons: { spot: "top-right" },
    },
  },
  icons: {
    mapIconSource: "fontAwesome",
    labelPlacement: "top",
    filter: { icons: true, names: true, outline: true },
    pinShape: "pin",
    customPin: null,
    customFamilies: {},
    familyStyles: {
      menu: { size: 34, color: null },
      categories: { size: 34, color: null },
      place: { size: 34, color: null },
    },
    pinPadding: 4,
    pinOffset: 3,
    pinSize: 20,
  },
  typography: {
    font: "Open Sans",
    customFont: null,
    roles: {
      headings: { weight: 800, size: 34, lineHeight: 1.1, tracking: -1, textCase: "none" },
      body: { weight: 400, size: 16, lineHeight: 1.5, tracking: 0, textCase: "none" },
      labels: { weight: 700, size: 13, lineHeight: 1.2, tracking: 0, textCase: "none" },
    },
  },
  directory: { tileStyle: "icon" },
}

/** A deep copy of `settings`. */
export function cloneSettings(settings: AppearanceSettings): AppearanceSettings {
  return {
    colors: { ...settings.colors },
    layout: cloneLayout(settings.layout),
    icons: cloneIcons(settings.icons),
    typography: cloneTypography(settings.typography),
    directory: { ...settings.directory },
  }
}

function cloneLayout(layout: AppearanceLayout): AppearanceLayout {
  return {
    ...layout,
    mapControls: {
      floorSelector: { ...layout.mapControls.floorSelector },
      mapButtons: { ...layout.mapControls.mapButtons },
    },
  }
}

function cloneIcons(icons: AppearanceIcons): AppearanceIcons {
  return {
    ...icons,
    filter: { ...icons.filter },
    customPin: icons.customPin ? { ...icons.customPin } : null,
    customFamilies: cloneCustomFamilies(icons.customFamilies),
    familyStyles: {
      menu: { ...icons.familyStyles.menu },
      categories: { ...icons.familyStyles.categories },
      place: { ...icons.familyStyles.place },
    },
  }
}

function cloneCustomFamilies(
  families: AppearanceIcons["customFamilies"]
): AppearanceIcons["customFamilies"] {
  const copy: AppearanceIcons["customFamilies"] = {}
  for (const [id, family] of Object.entries(families) as [
    AppearanceIconFamily,
    AppearanceCustomFamily,
  ][]) {
    copy[id] = {
      files: family.files.map((file) => ({ ...file })),
      assignments: { ...family.assignments },
    }
  }
  return copy
}

function cloneTypography(typography: AppearanceTypography): AppearanceTypography {
  return {
    font: typography.font,
    customFont: typography.customFont
      ? {
          family: typography.customFont.family,
          files: typography.customFont.files.map((file) => ({ ...file })),
        }
      : null,
    roles: {
      headings: { ...typography.roles.headings },
      body: { ...typography.roles.body },
      labels: { ...typography.roles.labels },
    },
  }
}

function colorsEqual(a: AppearanceColors, b: AppearanceColors): boolean {
  return APPEARANCE_COLOR_ROLES.every((role) => a[role] === b[role])
}

function mapControlsEqual(a: AppearanceMapControls, b: AppearanceMapControls): boolean {
  return (
    a.floorSelector.spot === b.floorSelector.spot &&
    a.floorSelector.orientation === b.floorSelector.orientation &&
    a.mapButtons.spot === b.mapButtons.spot
  )
}

function layoutsEqual(a: AppearanceLayout, b: AppearanceLayout): boolean {
  return (
    a.columns === b.columns &&
    a.rows === b.rows &&
    LAYOUT_SETTINGS.every((setting) => a[setting] === b[setting]) &&
    mapControlsEqual(a.mapControls, b.mapControls)
  )
}

function typographyEqual(a: AppearanceTypography, b: AppearanceTypography): boolean {
  const filesOf = (typography: AppearanceTypography) =>
    (typography.customFont?.files ?? [])
      .map((file) => `${file.weight}:${file.name}:${file.src}`)
      .sort((x, y) => x.localeCompare(y))
      .join("|")
  return (
    a.font === b.font &&
    a.customFont?.family === b.customFont?.family &&
    filesOf(a) === filesOf(b) &&
    TYPE_ROLES.every(
      (role) =>
        a.roles[role].weight === b.roles[role].weight &&
        a.roles[role].textCase === b.roles[role].textCase &&
        TYPE_SETTINGS.every((setting) => a.roles[role][setting] === b.roles[role][setting])
    )
  )
}

/** Whether two families hold the same files and replace the same icons with the same images. */
function customFamilyEqual(
  a: AppearanceCustomFamily | undefined,
  b: AppearanceCustomFamily | undefined
): boolean {
  if (!a || !b) return a === b
  const imageOf = (family: AppearanceCustomFamily, iconId: string) =>
    family.files.find((file) => file.id === family.assignments[iconId])?.src
  // The same images in any order: a file added again goes to the end.
  const images = (family: AppearanceCustomFamily) =>
    family.files.map((file) => file.src).sort((x, y) => x.localeCompare(y))
  const imagesOfB = images(b)
  const iconIds = new Set([...Object.keys(a.assignments), ...Object.keys(b.assignments)])
  return (
    a.files.length === b.files.length &&
    images(a).every((src, index) => src === imagesOfB[index]) &&
    [...iconIds].every((iconId) => imageOf(a, iconId) === imageOf(b, iconId))
  )
}

// ---------------------------------------------------------------------------------------------
// Clamps, colors and weights
// ---------------------------------------------------------------------------------------------

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/** `#abc`, `abc`, `#aabbcc` or `aabbcc` as `#AABBCC`; null when not a hex color. */
export function normalizeHex(value: string): string | null {
  const match = HEX_PATTERN.exec(value.trim())
  if (!match) return null
  const digits =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : match[1]
  return `#${digits.toUpperCase()}`
}

/** A grid size (columns or rows) as a whole number within the grid limits. */
export function clampGridSize(value: number): number {
  return Math.min(GRID_RANGE.max, Math.max(GRID_RANGE.min, Math.round(value)))
}

/** `value` as a whole number of pixels within the range of `setting`. */
export function clampLayoutValue(setting: AppearanceLayoutSetting, value: number): number {
  const { min, max } = LAYOUT_RANGES[setting]
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** `value` as a whole number of pixels within the range of `setting`. */
export function clampIconValue(setting: AppearanceIconSetting, value: number): number {
  const { min, max } = ICON_RANGES[setting]
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** `value` within the range of `setting`, rounded to its decimals. */
export function clampTypeValue(setting: AppearanceTypeSetting, value: number): number {
  const { min, max, decimals } = TYPE_RANGES[setting]
  const factor = 10 ** decimals
  return Math.min(max, Math.max(min, Math.round(value * factor) / factor))
}

/** Weights the font in use offers: every one, or only the uploaded family's. */
export function availableFontWeights(
  typography: AppearanceTypography
): readonly AppearanceFontWeight[] {
  const custom = typography.customFont
  if (custom?.family !== typography.font) return FONT_WEIGHT_VALUES
  return FONT_WEIGHT_VALUES.filter((weight) => custom.files.some((file) => file.weight === weight))
}

/**
 * The weight of `available` closest to `weight`, the lighter one on a tie (Extra → Bold; Bold →
 * Semibold when only Semibold and Extra exist).
 */
export function closestFontWeight(
  weight: AppearanceFontWeight,
  available: readonly AppearanceFontWeight[]
): AppearanceFontWeight {
  if (available.length === 0 || available.includes(weight)) return weight
  return [...available].sort((a, b) => Math.abs(a - weight) - Math.abs(b - weight) || a - b)[0]
}

/** The size of a family's icons and the color they are drawn in (its own, or the Icons color). */
export function familyIconStyle(
  icons: AppearanceIcons,
  colors: AppearanceColors,
  family: AppearanceIconFamily
): { size: number; color: string } {
  const style = icons.familyStyles[family]
  return { size: style.size, color: style.color ?? colors.icons }
}

// ---------------------------------------------------------------------------------------------
// Fonts
// ---------------------------------------------------------------------------------------------

/** The Google Fonts stylesheet URL of `name` in `weights`. */
function googleFontsUrl(name: string, weights: readonly number[]): string {
  const family = name.replaceAll(" ", "+")
  return `https://fonts.googleapis.com/css2?family=${family}:wght@${weights.join(";")}&display=swap`
}

/** The Google Fonts stylesheet of a default font in its weights; null for any other font. */
export function googleFontStylesheet(font: string): string | null {
  const google = GOOGLE_FONTS.find((item) => item.name === font)
  return google ? googleFontsUrl(google.name, google.weights) : null
}

/**
 * The CSS family an uploaded family is registered under in the portal: its name plus its weights
 * and sizes, so a new upload never reuses an older one's faces.
 */
export function customFontCssName(font: AppearanceCustomFont): string {
  const files = font.files.map((file) => `${file.weight}-${file.size}`).join(" ")
  return `MVX ${font.family.replaceAll(/["'\\]/g, "")} ${files}`
}

/** The CSS `font-family` text `typography` is drawn with, MapVX's font as the fallback. */
export function typographyFontStack(typography: AppearanceTypography): string {
  const fallback = `'${APPEARANCE_DEFAULTS.typography.font}', sans-serif`
  const custom = typography.customFont
  if (custom?.family === typography.font) return `'${customFontCssName(custom)}', ${fallback}`
  return `'${typography.font}', ${fallback}`
}

// ---------------------------------------------------------------------------------------------
// Pin shapes
// ---------------------------------------------------------------------------------------------

/** View box the preset pin paths are drawn in: the pointer reaches the bottom. */
export const PIN_SHAPE_VIEWBOX = "0 0 24 28"

/**
 * Each preset pin shape: its outline (as in the design's prototype), the view box it is drawn
 * in, and the height in the view box of the middle of its body (its pointer left out), where the
 * place icon is centered, as in Figma.
 */
export const PIN_SHAPES: Readonly<
  Record<
    AppearancePinPreset,
    { readonly path: string; readonly viewBox: string; readonly bodyY: number }
  >
> = {
  pin: {
    path: "M5 1h14a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4h-4.4L12 27l-2.6-4H5a4 4 0 0 1-4-4V5a4 4 0 0 1 4-4z",
    viewBox: PIN_SHAPE_VIEWBOX,
    bodyY: 12,
  },
  drop: {
    path: "M12 1a11 11 0 0 1 11 11c0 7-11 15-11 15S1 19 1 12A11 11 0 0 1 12 1z",
    viewBox: PIN_SHAPE_VIEWBOX,
    bodyY: 12,
  },
  circle: {
    path: "M12 1.5a11.5 11.5 0 1 1 0 23 11.5 11.5 0 1 1 0-23z",
    viewBox: PIN_SHAPE_VIEWBOX,
    bodyY: 13,
  },
  rounded: {
    path: "M7 2h10a6 6 0 0 1 6 6v10a6 6 0 0 1-6 6H7a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6z",
    viewBox: PIN_SHAPE_VIEWBOX,
    bodyY: 13,
  },
  square: { path: "M1 2h22v22H1z", viewBox: PIN_SHAPE_VIEWBOX, bodyY: 13 },
  hexagon: { path: "M12 1l10.5 6v12L12 25 1.5 19V7z", viewBox: PIN_SHAPE_VIEWBOX, bodyY: 13 },
  tag: { path: "M2 2h20v17H14l-2 4-2-4H2z", viewBox: PIN_SHAPE_VIEWBOX, bodyY: 10.5 },
}

/**
 * The outline drawn for `shape`. An uploaded shape (`custom`) is drawn from its file; the portal
 * centers the icon at the pin's body and falls back to the pin's outline when the file cannot be
 * drawn, so `custom` (and any unknown shape) answers the pin's.
 */
export function pinShape(shape: string): { path: string; viewBox: string; bodyY: number } {
  const preset = (PIN_PRESETS as readonly string[]).includes(shape)
    ? (shape as AppearancePinPreset)
    : "pin"
  return { ...PIN_SHAPES[preset] }
}

// ---------------------------------------------------------------------------------------------
// Reading settings back from a theme
// ---------------------------------------------------------------------------------------------

/**
 * Key, inside each theme the editor writes, of the editor's own copy of its settings. The products
 * only read `screens` and `definitions`, so this block is ignored by them; it lets the editor
 * reopen exactly what was saved, including the settings the products do not read yet.
 */
export const APPEARANCE_THEME_BLOCK = "appearance"

/** Version of {@link APPEARANCE_THEME_BLOCK}'s shape. */
export const APPEARANCE_THEME_VERSION = 1

/** Key, in the editor block, of the text tokens the editor scales from. */
const TEXT_FONTS_BASE = "textFontsBase"

/** Themes the editor always writes (the products apply the first one). */
const EDITOR_THEMES = ["light", "dark"] as const

/** Path of the totem home grid's `element` key `name`. */
const grid = (element: string, name: string): readonly string[] => [
  "screens",
  "homeScreen",
  "categoryGrid",
  element,
  name,
]

/**
 * Paths of the theme the products read today, as the totem SCSS consumes them. The totem reads
 * the home grid from the `portrait-*` keys when it stands vertical (mvx-totems
 * `category-grid.component.scss`), so the grid goes to both.
 */
const PATHS = {
  primary: ["definitions", "colors", "primary", "900"],
  secondary: ["definitions", "colors", "secondary", "700"],
  icons: ["screens", "sharedComponents", "itemsList", "categoryIcon", "color"],
  columns: grid("gridContainer", "columns"),
  portraitColumns: grid("gridContainer", "portrait-columns"),
  gap: grid("gridContainer", "gap"),
  portraitGap: grid("gridContainer", "portrait-gap"),
  padding: grid("gridItem", "padding"),
  portraitPadding: grid("gridItem", "portrait-padding"),
  categoryIconSize: grid("categoryIcon", "font-size"),
  portraitCategoryIconSize: grid("categoryIcon", "portrait-font-size"),
  /** The icon of a place's profile (`profile-header.component.scss`). */
  placeIconColor: ["screens", "sharedComponents", "profileDetail", "businessLogo", "icon-color"],
  textFonts: ["definitions", "textFonts"],
} as const

/** Path of the products' map key `name` (`screens.sharedComponents.map`). */
const map = (...name: string[]): readonly string[] => [
  "screens",
  "sharedComponents",
  "map",
  ...name,
]

/**
 * Keys written for settings the products do not read yet (Figma v0.2): where the map controls
 * sit, where the pin icons come from, and what of the typography the `font` shorthand cannot carry
 * (letter spacing, case, the uploaded family's files). The editor block keeps them too; these give
 * the kiosk and QR apps a stable place to read them from.
 */
const NEW_PATHS = {
  floorSelectorPosition: map("floorSelector", "position"),
  floorSelectorOrientation: map("floorSelector", "orientation"),
  mapButtonsPosition: map("mapButtons", "position"),
  mapIconSource: map("iconSource"),
  /** What the home grid's tiles show by default: "icon", "image" or "name". */
  tileStyle: grid("gridItem", "tileStyle"),
  /** Corner radius of the home grid's cards ("7px"). */
  cornerRadius: grid("gridItem", "border-radius"),
  /** Border width of the home grid's cards ("1px"), drawn in Primary 200 as the preview does. */
  borderWidth: grid("gridItem", "border-width"),
  /** Text token → its CSS `letter-spacing` ("-0.01em"). */
  textLetterSpacing: ["definitions", "textLetterSpacing"],
  /** Text token → its CSS `text-transform` ("none", "uppercase", "capitalize"). */
  textTransform: ["definitions", "textTransform"],
  /** The uploaded family: `family` and `files` (weight → file URL). */
  customFont: ["definitions", "customFont"],
  /** Google Fonts stylesheet URL of the typography's font, when it is not an uploaded one. */
  fontStylesheet: ["definitions", "fontStylesheet"],
} as const

/**
 * The totem's own text tokens (mvx-totems `styles.scss`), the ones an editor role styles: written
 * when a theme without text tokens gets the editor's typography, and again when the typography
 * goes back to the defaults.
 */
const KIOSK_TEXT_FONTS: Readonly<Record<string, string>> = {
  "title-1": "700 5rem 'Open Sans', sans-serif",
  "title-2": "600 5rem 'Open Sans', sans-serif",
  "title-3": "700 3.125rem 'Open Sans', sans-serif",
  "title-4": "400 3.125rem 'Open Sans', sans-serif",
  "title-5": "700 2.5rem 'Open Sans', sans-serif",
  "title-6": "600 1.875rem 'Open Sans', sans-serif",
  "subtitle-1": "600 2.125rem 'Open Sans', sans-serif",
  "subtitle-2": "600 1.875rem 'Open Sans', sans-serif",
  "subtitle-3": "700 1.5625rem 'Open Sans', sans-serif",
  "subtitle-4": "600 1.5625rem 'Open Sans', sans-serif",
  "subtitle-5": "400 1.5625rem 'Open Sans', sans-serif",
  "subtitle-6": "600 1.25rem 'Open Sans', sans-serif",
  "subtitle-7": "400 1.25rem 'Open Sans', sans-serif",
  "body-1": "700 2.125rem 'Open Sans', sans-serif",
  "body-2": "700 1.5625rem 'Open Sans', sans-serif",
  "body-3": "400 1.5625rem 'Open Sans', sans-serif",
  "body-4": "700 1.25rem 'Open Sans', sans-serif",
  input: "600 2.1875rem 'Open Sans', sans-serif",
  "link-1": "700 1.875rem 'Open Sans', sans-serif",
  "link-2": "600 1.5625rem 'Open Sans', sans-serif",
  "button-1": "600 2.125rem 'Open Sans', sans-serif",
  "button-2": "600 1.875rem 'Open Sans', sans-serif",
  "button-3": "700 1.75rem 'Open Sans', sans-serif",
  "button-4": "600 1.5625rem 'Open Sans', sans-serif",
  "button-5": "600 1.25rem 'Open Sans', sans-serif",
}

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json =>
  !!value && typeof value === "object" && !Array.isArray(value)

/**
 * A theme of `theme` is an object holding `screens`, `definitions` or the editor's own block (a
 * theme the editor saved with every setting at its default holds only that block).
 */
const isThemeObject = (value: unknown): value is Json =>
  isRecord(value) &&
  (isRecord(value["screens"]) ||
    isRecord(value["definitions"]) ||
    isRecord(value[APPEARANCE_THEME_BLOCK]))

function readPath(source: unknown, path: readonly string[]): unknown {
  let current: unknown = source
  for (const key of path) {
    if (!isRecord(current)) return undefined
    current = current[key]
  }
  return current
}

function writePath(target: Json, path: readonly string[], value: unknown): void {
  let current = target
  for (const key of path.slice(0, -1)) {
    if (!isRecord(current[key])) current[key] = {}
    current = current[key] as Json
  }
  const last = path.at(-1)
  if (last !== undefined) current[last] = value
}

/** `12px`, `12`, 12 → 12; anything else → null. */
function readPx(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value !== "string") return null
  // Trimmed first, so no two `\s*` meet in the pattern (linear on any text).
  const match = /^(-?\d+(?:\.\d+)?)\s*(?:px)?$/i.exec(value.trim())
  return match ? Number(match[1]) : null
}

function readHex(value: unknown): string | null {
  return typeof value === "string" ? normalizeHex(value) : null
}

/**
 * The theme the products apply: the first theme object of `theme`, so an entry of another kind
 * stored before it (a legacy key, the 3D scene) is not read as the theme; only when none is one,
 * its first object.
 */
function appliedTheme(theme: unknown): Json | null {
  if (!isRecord(theme)) return null
  const values = Object.values(theme)
  return values.find(isThemeObject) ?? values.find(isRecord) ?? null
}

/**
 * The editor's settings read back from a layer's theme (`css_customization`: theme name → its
 * object): its own block (`appearance.settings`) when the editor saved it, else what the products'
 * keys tell (colors, grid, category icon size), the rest at its default; the defaults when there
 * is no theme.
 */
export function settingsFromTheme(theme: unknown): AppearanceSettings {
  return readAppearanceSettings(theme) ?? cloneSettings(APPEARANCE_DEFAULTS)
}

/** As {@link settingsFromTheme}, but null when there is no theme (the portal's own reader). */
export function readAppearanceSettings(theme: unknown): AppearanceSettings | null {
  const applied = appliedTheme(theme)
  if (!applied) return null
  const block = applied[APPEARANCE_THEME_BLOCK]
  if (isRecord(block) && isRecord(block["settings"])) {
    return normalizeSettings(block["settings"])
  }
  const settings = cloneSettings(APPEARANCE_DEFAULTS)
  settings.colors.primary = readHex(readPath(applied, PATHS.primary)) ?? settings.colors.primary
  settings.colors.secondary =
    readHex(readPath(applied, PATHS.secondary)) ?? settings.colors.secondary
  settings.colors.icons = readHex(readPath(applied, PATHS.icons)) ?? settings.colors.icons

  const columns = Number(readPath(applied, PATHS.columns))
  if (Number.isFinite(columns) && columns > 0) {
    settings.layout.columns = clampGridSize(columns)
  }
  const gap = readPath(applied, PATHS.gap)
  if (typeof gap === "string" || typeof gap === "number") {
    const [vertical, horizontal] = String(gap).trim().split(/\s+/)
    const v = readPx(vertical)
    const h = readPx(horizontal ?? vertical)
    if (v !== null) settings.layout.verticalGap = clampLayoutValue("verticalGap", v)
    if (h !== null) settings.layout.horizontalGap = clampLayoutValue("horizontalGap", h)
  }
  const padding = readPx(readPath(applied, PATHS.padding))
  if (padding !== null) {
    settings.layout.innerSpacing = clampLayoutValue("innerSpacing", padding)
  }
  const iconSize = readPx(readPath(applied, PATHS.categoryIconSize))
  if (iconSize !== null) {
    settings.icons.familyStyles.categories.size = clampIconValue("iconSize", iconSize)
  }
  return settings
}

// ---------------------------------------------------------------------------------------------
// Building the theme
// ---------------------------------------------------------------------------------------------

/**
 * The theme to save into `css_customization`: `base` (the theme the layer applies today, kept
 * whole so nothing of a client's theme is lost, since the column replaces the inherited theme as
 * a block) with the editor's settings written into `light`, `dark` and every other theme it holds.
 * A group of the products' keys is written when the editor changed it from its defaults or the
 * base already sets that key; the editor's own block is always written. `base` is not modified.
 */
export function buildAppearanceTheme(
  base: Record<string, unknown> | null | undefined,
  settings: AppearanceSettings
): Record<string, unknown> {
  const theme: Record<string, Json> = {}
  const source = isRecord(base) ? base : {}
  const template = appliedTheme(source) ?? {}
  for (const [name, value] of Object.entries(source)) {
    if (isRecord(value)) theme[name] = structuredClone(value)
  }
  for (const name of EDITOR_THEMES) {
    if (!theme[name]) theme[name] = structuredClone(template)
  }
  for (const [name, value] of Object.entries(theme)) {
    const isEditorTheme = (EDITOR_THEMES as readonly string[]).includes(name)
    if (isEditorTheme || isThemeObject(value)) applySettings(value, settings)
  }
  return theme
}

function applySettings(theme: Json, settings: AppearanceSettings): void {
  const defaults = APPEARANCE_DEFAULTS
  const set = (path: readonly string[], value: unknown, changed: boolean): void => {
    if (changed || readPath(theme, path) !== undefined) writePath(theme, path, value)
  }

  const colorsChanged = !colorsEqual(settings.colors, defaults.colors)
  set(PATHS.primary, settings.colors.primary, colorsChanged)
  set(PATHS.secondary, settings.colors.secondary, colorsChanged)
  set(PATHS.icons, settings.colors.icons, colorsChanged)

  const layout = settings.layout
  // The grid and its cards; the map controls go on their own keys below.
  const layoutChanged = !layoutsEqual(
    { ...layout, mapControls: defaults.layout.mapControls },
    defaults.layout
  )
  const columns = String(layout.columns)
  const gap = `${layout.verticalGap}px ${layout.horizontalGap}px`
  const padding = `${layout.innerSpacing}px`
  set(PATHS.columns, columns, layoutChanged)
  set(PATHS.portraitColumns, columns, layoutChanged)
  set(PATHS.gap, gap, layoutChanged)
  set(PATHS.portraitGap, gap, layoutChanged)
  set(PATHS.padding, padding, layoutChanged)
  set(PATHS.portraitPadding, padding, layoutChanged)
  // Each one only once the client moved it: the kiosk draws its own corners and no border, so
  // saving another grid setting leaves its cards as they are.
  set(
    NEW_PATHS.cornerRadius,
    `${layout.cornerRadius}px`,
    layout.cornerRadius !== defaults.layout.cornerRadius
  )
  set(
    NEW_PATHS.borderWidth,
    `${layout.borderWidth}px`,
    layout.borderWidth !== defaults.layout.borderWidth
  )

  const controls = layout.mapControls
  const controlsChanged = !mapControlsEqual(controls, defaults.layout.mapControls)
  set(NEW_PATHS.floorSelectorPosition, controls.floorSelector.spot, controlsChanged)
  set(NEW_PATHS.floorSelectorOrientation, controls.floorSelector.orientation, controlsChanged)
  set(NEW_PATHS.mapButtonsPosition, controls.mapButtons.spot, controlsChanged)

  set(
    NEW_PATHS.mapIconSource,
    settings.icons.mapIconSource,
    settings.icons.mapIconSource !== defaults.icons.mapIconSource
  )
  set(
    NEW_PATHS.tileStyle,
    settings.directory.tileStyle,
    settings.directory.tileStyle !== defaults.directory.tileStyle
  )

  const iconSize = settings.icons.familyStyles.categories.size
  const iconSizeChanged = iconSize !== defaults.icons.familyStyles.categories.size
  set(PATHS.categoryIconSize, `${iconSize}px`, iconSizeChanged)
  set(PATHS.portraitCategoryIconSize, `${iconSize}px`, iconSizeChanged)

  const placeColor = familyIconStyle(settings.icons, settings.colors, "place").color
  set(
    PATHS.placeIconColor,
    placeColor,
    placeColor !== familyIconStyle(defaults.icons, defaults.colors, "place").color
  )

  // The tokens the sizes scale from, read before the block is rewritten.
  const base = textFontsBase(theme)
  const typographyChanged = !typographyEqual(settings.typography, defaults.typography)
  if (typographyChanged) {
    writeTextFonts(theme, settings, base)
  } else if (editorChangedTypography(theme)) {
    // Back to the defaults: the tokens the editor rewrote return to the ones it started from.
    resetTextFonts(theme, base)
  }

  theme[APPEARANCE_THEME_BLOCK] = {
    version: APPEARANCE_THEME_VERSION,
    settings: cloneSettings(settings),
    // Kept while the editor styles the text, so every save scales from the same sizes instead
    // of the ones it already scaled.
    ...(typographyChanged && base ? { [TEXT_FONTS_BASE]: base } : {}),
  }
}

/**
 * The text tokens the sizes scale from: the copy the editor block keeps once the editor styled
 * the text; before that, the theme's own tokens. A block saved before that copy existed held
 * tokens already scaled once by its own typography, so those are scaled back. Null while the
 * theme has no tokens.
 */
function textFontsBase(theme: Json): Json | null {
  const block = theme[APPEARANCE_THEME_BLOCK]
  if (isRecord(block) && isRecord(block[TEXT_FONTS_BASE])) return { ...block[TEXT_FONTS_BASE] }
  const tokens = readPath(theme, PATHS.textFonts)
  if (!isRecord(tokens)) return null
  if (!isRecord(block) || !editorChangedTypography(theme)) return { ...tokens }
  const previous = normalizeSettings(block["settings"]).typography
  const base: Json = {}
  for (const [token, value] of Object.entries(tokens)) {
    const role = textFontRole(token)
    const font = typeof value === "string" ? readFontShorthand(value) : null
    base[token] =
      role && font
        ? resizeFontShorthand(font, font.size / sizeRatio(previous.roles[role].size, role))
        : value
  }
  return base
}

/** How much a role's size moves its tokens: the role's size against its default. */
function sizeRatio(size: number, role: AppearanceTypeRole): number {
  return size / APPEARANCE_DEFAULTS.typography.roles[role].size
}

/** Text tokens of `definitions.textFonts` → the editor role that styles them. */
export function textFontRole(token: string): AppearanceTypeRole | null {
  if (token.startsWith("title-") || token.startsWith("subtitle-")) return "headings"
  if (token.startsWith("body-") || token === "input" || token.startsWith("link-")) return "body"
  if (token.startsWith("button-")) return "labels"
  return null
}

/** What the editor keeps of a CSS `font` shorthand: its style and its size. */
interface FontShorthand {
  style: string | null
  size: number
  unit: string
  /** The shorthand split on spaces, and where its size is. */
  parts: string[]
  sizeIndex: number
}

/** A size with its unit and an optional line height glued to it ("2rem/1.5"). */
const FONT_SIZE = /^(\d+(?:\.\d+)?)(px|rem|em)(\/\S*)?$/i

/**
 * `[style] [weight] size[/line-height] family` read from a `font` shorthand; null when it does not
 * have that shape (no size, or no family after it).
 */
function readFontShorthand(value: string): FontShorthand | null {
  const parts = value.trim().split(/\s+/)
  let index = 0
  const style = /^(italic|oblique)$/i.test(parts[index]) ? parts[index] : null
  if (style) index++
  if (/^(\d{3}|normal|bold)$/i.test(parts[index] ?? "")) index++
  const size = FONT_SIZE.exec(parts[index] ?? "")
  if (!size) return null
  index++
  // A line height written apart from the size: "2rem / 1.5" or "2rem /1.5".
  if (!size[3] && parts[index]?.startsWith("/")) {
    index += parts[index] === "/" ? 2 : 1
  }
  if (index >= parts.length) return null
  return {
    style,
    size: Number(size[1]),
    unit: size[2],
    parts,
    sizeIndex: parts.indexOf(size[0]),
  }
}

/** `font` with its size set to `size` (four decimals), the rest as it was. */
function resizeFontShorthand(font: FontShorthand, size: number): string {
  const parts = [...font.parts]
  const rounded = Math.round(size * 10000) / 10000
  parts[font.sizeIndex] = parts[font.sizeIndex].replace(/^\d+(?:\.\d+)?/, String(rounded))
  return parts.join(" ")
}

/** Whether the editor block `theme` holds already had a typography of its own. */
function editorChangedTypography(theme: Json): boolean {
  const block = theme[APPEARANCE_THEME_BLOCK]
  if (!isRecord(block) || !isRecord(block["settings"])) return false
  return !typographyEqual(
    normalizeSettings(block["settings"]).typography,
    APPEARANCE_DEFAULTS.typography
  )
}

/**
 * The text tokens the editor started from back in `theme` (the kiosk's own when it does not know
 * them), any other token kept; the letter spacing, case and font files (uploaded family, Google
 * stylesheet) the editor added are dropped.
 */
function resetTextFonts(theme: Json, base: Json | null): void {
  const tokens = readPath(theme, PATHS.textFonts)
  const block = theme[APPEARANCE_THEME_BLOCK]
  const known = isRecord(block) && isRecord(block[TEXT_FONTS_BASE])
  writePath(theme, PATHS.textFonts, {
    ...(isRecord(tokens) ? tokens : {}),
    ...(known && base ? base : KIOSK_TEXT_FONTS),
  })
  const definitions = theme["definitions"]
  if (isRecord(definitions)) {
    for (const path of [
      NEW_PATHS.textLetterSpacing,
      NEW_PATHS.textTransform,
      NEW_PATHS.customFont,
      NEW_PATHS.fontStylesheet,
    ]) {
      delete definitions[path[1]]
    }
  }
}

/**
 * Rewrites the `font` shorthand of each text token with the editor's font, and its role's weight
 * and line height; its size is the one in `base` (the tokens the editor started from) scaled by
 * the role's size against the role's default, so the products' size steps keep their proportions
 * and saving again changes nothing. A theme without text tokens starts from the kiosk's own, so
 * the typography reaches the products. Tokens it cannot parse are left as they are.
 */
function writeTextFonts(theme: Json, settings: AppearanceSettings, base: Json | null): void {
  if (!isRecord(readPath(theme, PATHS.textFonts))) {
    writePath(theme, PATHS.textFonts, { ...KIOSK_TEXT_FONTS })
  }
  const tokens = readPath(theme, PATHS.textFonts)
  if (!isRecord(tokens)) return
  const from = base ?? { ...KIOSK_TEXT_FONTS }
  const typography = settings.typography
  const family = `'${typography.font.replaceAll("'", "")}', sans-serif`
  const letterSpacing: Json = {}
  const textTransform: Json = {}
  for (const [token, value] of Object.entries(tokens)) {
    const role = textFontRole(token)
    if (!role || typeof value !== "string") continue
    const settingsOfRole = typography.roles[role]
    // Tracking is a percentage of the font size: -1 % is -0.01em.
    letterSpacing[token] = `${Math.round(settingsOfRole.tracking * 100) / 10000}em`
    textTransform[token] = settingsOfRole.textCase
    const started = from[token]
    const font = readFontShorthand(typeof started === "string" ? started : value)
    if (!font) continue
    // Four decimals keep the kiosk's rem steps exact (1.5625rem = 25 px).
    const scaled = Math.round(font.size * sizeRatio(settingsOfRole.size, role) * 10000) / 10000
    tokens[token] = [
      font.style,
      String(settingsOfRole.weight),
      `${scaled}${font.unit}/${settingsOfRole.lineHeight}`,
      family,
    ]
      .filter(Boolean)
      .join(" ")
  }
  writePath(theme, NEW_PATHS.textLetterSpacing, letterSpacing)
  writePath(theme, NEW_PATHS.textTransform, textTransform)
  writeFontFiles(theme, typography)
}

/**
 * Where the products load the typography's font from: the uploaded family's files, or the Google
 * Fonts stylesheet of a listed font (the products only bundle Open Sans, and not all its
 * weights). The other one is dropped.
 */
function writeFontFiles(theme: Json, typography: AppearanceTypography): void {
  const custom = typography.customFont
  const isUploaded = custom?.family === typography.font
  const google = isUploaded ? undefined : GOOGLE_FONTS.find((font) => font.name === typography.font)
  if (isUploaded) {
    writePath(theme, NEW_PATHS.customFont, {
      family: custom.family,
      files: Object.fromEntries(custom.files.map((file) => [String(file.weight), file.src])),
    })
  }
  if (google) {
    writePath(theme, NEW_PATHS.fontStylesheet, googleFontsUrl(google.name, google.weights))
  }
  const definitions = theme["definitions"]
  if (!isRecord(definitions)) return
  if (!isUploaded) delete definitions[NEW_PATHS.customFont[1]]
  if (!google) delete definitions[NEW_PATHS.fontStylesheet[1]]
}

// ---------------------------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------------------------

/**
 * `raw` (the editor's block, as stored) as complete settings: every value of the expected type
 * taken, the rest at its default, numbers kept in range, choices it does not know back to their
 * default. Never throws.
 */
export function normalizeSettings(raw: unknown): AppearanceSettings {
  const settings = mergeShape(cloneSettings(APPEARANCE_DEFAULTS), raw) as AppearanceSettings
  for (const role of TYPE_ROLES) {
    if (!settings.typography.roles[role]) {
      settings.typography.roles[role] = { ...APPEARANCE_DEFAULTS.typography.roles[role] }
    }
  }
  settings.layout.columns = clampGridSize(settings.layout.columns)
  settings.layout.rows = clampGridSize(settings.layout.rows)
  for (const key of LAYOUT_SETTINGS) {
    settings.layout[key] = clampLayoutValue(key, settings.layout[key])
  }
  for (const key of PIN_SETTINGS) {
    settings.icons[key] = clampIconValue(key, settings.icons[key])
  }
  for (const style of Object.values(settings.icons.familyStyles)) {
    style.size = clampIconValue("iconSize", style.size)
  }
  for (const key of APPEARANCE_COLOR_ROLES) {
    settings.colors[key] = normalizeHex(settings.colors[key]) ?? APPEARANCE_DEFAULTS.colors[key]
  }
  normalizeChoices(settings)
  return settings
}

/** Each setting picked from a list back to its default when it is not one of them. */
function normalizeChoices(settings: AppearanceSettings): void {
  const defaults = APPEARANCE_DEFAULTS
  const { floorSelector, mapButtons } = settings.layout.mapControls
  if (!MAP_SPOT_IDS.includes(floorSelector.spot)) {
    floorSelector.spot = defaults.layout.mapControls.floorSelector.spot
  }
  if (!ORIENTATIONS.includes(floorSelector.orientation)) {
    floorSelector.orientation = defaults.layout.mapControls.floorSelector.orientation
  }
  if (!MAP_SPOT_IDS.includes(mapButtons.spot)) {
    mapButtons.spot = defaults.layout.mapControls.mapButtons.spot
  }
  if (!MAP_ICON_SOURCES.includes(settings.icons.mapIconSource)) {
    settings.icons.mapIconSource = defaults.icons.mapIconSource
  }
  if (!TILE_STYLES.includes(settings.directory.tileStyle)) {
    settings.directory.tileStyle = defaults.directory.tileStyle
  }
  // An unknown pin shape or label side has no drawing or text of its own.
  const { icons } = settings
  if (!PIN_SHAPE_IDS.includes(icons.pinShape)) icons.pinShape = defaults.icons.pinShape
  if (!LABEL_PLACEMENTS.includes(icons.labelPlacement)) {
    icons.labelPlacement = defaults.icons.labelPlacement
  }
  // The weight and the case reach the products' CSS: only the supported ones.
  for (const role of TYPE_ROLES) {
    const roleSettings = settings.typography.roles[role]
    const fallback = defaults.typography.roles[role]
    if (!FONT_WEIGHT_VALUES.includes(roleSettings.weight)) roleSettings.weight = fallback.weight
    if (!TEXT_CASE_IDS.includes(roleSettings.textCase)) roleSettings.textCase = fallback.textCase
  }
}

/**
 * `shape` with the values of `raw` that have the same type laid over it: objects merge key by key
 * (keys `shape` does not know are taken when `shape` holds a map of such entries, e.g. replaced
 * icon families), arrays and nullable objects are taken as they are.
 */
function mergeShape(shape: unknown, raw: unknown): unknown {
  if (raw === undefined) return shape
  if (isRecord(shape)) return isRecord(raw) ? mergeRecord(shape, raw) : shape
  if (Array.isArray(shape)) return Array.isArray(raw) ? structuredClone(raw) : shape
  if (shape === null) return fitsNullable(raw) ? structuredClone(raw) : shape
  return typeof raw === typeof shape ? raw : shape
}

/**
 * `shape` with `raw` laid over it key by key; an empty `shape` is a map of entries (e.g. replaced
 * icon families), so it takes every key of `raw`.
 */
function mergeRecord(shape: Json, raw: Json): Json {
  const isOpenMap = Object.keys(shape).length === 0
  const merged: Json = { ...shape }
  for (const [key, value] of Object.entries(raw)) {
    if (key in shape) merged[key] = mergeShape(shape[key], value)
    else if (isOpenMap) merged[key] = structuredClone(value)
  }
  return merged
}

/** What a nullable setting (an uploaded pin or font) may hold: null, an object or text. */
function fitsNullable(raw: unknown): boolean {
  return raw === null || isRecord(raw) || typeof raw === "string"
}

// ---------------------------------------------------------------------------------------------
// Changes and "apply this style to all products"
// ---------------------------------------------------------------------------------------------

/**
 * The settings that differ from `before` to `after`, as dotted paths, each at the deepest key that
 * holds a value, so that putting them on other settings ({@link applyChangesToOther}) changes only
 * what was edited. A setting that is files and what they replace (the custom pin, a replaced icon
 * family, the uploaded font) is one path: it only makes sense whole.
 */
export function changedPaths(before: AppearanceSettings, after: AppearanceSettings): string[] {
  const changes: string[][] = []
  collectChanges(before, after, [], changes)
  return changes.map((path) => path.join("."))
}

/**
 * "Apply this style to all products": `other` (another product's settings) with the settings at
 * `changed` (from {@link changedPaths}) taken from `edited`, the rest of `other` as it is; a
 * setting `edited` no longer has (a family back to the MapVX icons) is removed. Each role's
 * weight the resulting font lacks then moves to the closest it has, since a font copied from the
 * edited product may lack weights this product's roles use. Neither input is modified.
 */
export function applyChangesToOther(
  other: AppearanceSettings,
  edited: AppearanceSettings,
  changed: readonly string[]
): AppearanceSettings {
  const next = cloneSettings(other)
  for (const dotted of changed) {
    const path = dotted.split(".")
    setAt(next as unknown as Json, path, copy(readPath(edited, path)))
  }
  return fitFontWeights(next)
}

function collectChanges(
  before: unknown,
  after: unknown,
  path: readonly string[],
  changes: string[][]
): void {
  if (isRecord(before) && isRecord(after) && !holdsFiles(before) && !holdsFiles(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    for (const key of keys) collectChanges(before[key], after[key], [...path, key], changes)
    return
  }
  const same = isFamily(path)
    ? customFamilyEqual(
        before as AppearanceCustomFamily | undefined,
        after as AppearanceCustomFamily | undefined
      )
    : sameValue(before, after)
  if (!same) changes.push([...path])
}

function setAt(target: Json, path: readonly string[], value: unknown): void {
  let node = target
  for (const key of path.slice(0, -1)) {
    if (!isRecord(node[key])) node[key] = {}
    node = node[key] as Json
  }
  const last = path.at(-1)
  if (last === undefined) return
  if (value === undefined) delete node[last]
  else node[last] = copy(value)
}

/**
 * A setting that is files and what they replace (an uploaded pin `{ name, src }`, a replaced
 * family `{ files, assignments }`, an uploaded font `{ family, files }`): it only makes sense
 * whole, never key by key. Told by its shape, so a file-backed setting added later is taken whole
 * as well.
 */
function holdsFiles(value: Json): boolean {
  return typeof value["src"] === "string" || Array.isArray(value["files"])
}

/** A replaced icon family: the same images and icons, whatever their order. */
function isFamily(path: readonly string[]): boolean {
  return path.length === 3 && path[0] === "icons" && path[1] === "customFamilies"
}

/**
 * Settings are plain data (text, numbers, URLs, lists), compared by content: lists item by item,
 * objects key by key whatever order the keys were set in; a key set to `undefined` counts as
 * missing.
 */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => sameValue(item, b[index]))
  }
  if (!isRecord(a) || !isRecord(b)) return false
  const keysOfA = definedKeys(a)
  const keysOfB = new Set(definedKeys(b))
  return (
    keysOfA.length === keysOfB.size &&
    keysOfA.every((key) => keysOfB.has(key) && sameValue(a[key], b[key]))
  )
}

function definedKeys(record: Json): string[] {
  return Object.keys(record).filter((key) => record[key] !== undefined)
}

function copy<T>(value: T): T {
  return value === undefined ? value : structuredClone(value)
}

/** `settings` with each role's weight its font lacks moved to the closest it has. */
function fitFontWeights(settings: AppearanceSettings): AppearanceSettings {
  const available = availableFontWeights(settings.typography)
  for (const role of TYPE_ROLES) {
    const roleSettings = settings.typography.roles[role]
    roleSettings.weight = closestFontWeight(roleSettings.weight, available)
  }
  return settings
}

// ---------------------------------------------------------------------------------------------
// Editing: a patch checked with the portal's rules
// ---------------------------------------------------------------------------------------------

/** What {@link applySettingsPatch} answers. */
export interface AppearancePatchResult {
  /** The settings with every valid field of the patch applied. */
  settings: AppearanceSettings
  /** One message per field left unchanged: its dotted path and what it accepts. */
  errors: string[]
  /** Dotted paths whose value actually changed ({@link changedPaths}). */
  changed: string[]
  /**
   * Fields applied with another value than asked, as the portal's controls do: a number clamped
   * or rounded into its range, a weight moved to one the font has, the pin shape back to the
   * default when the custom pin is removed, unassigned icon files dropped.
   */
  adjusted: string[]
}

/** `value` and the dotted path it sits at in the patch. */
type Field = { path: string; value: unknown }

const quote = (values: readonly unknown[]): string =>
  values.map((value) => JSON.stringify(value)).join(", ")

const shown = (value: unknown): string => {
  if (value === undefined) return "nothing"
  try {
    const text = JSON.stringify(value)
    return text.length > 60 ? `${text.slice(0, 57)}...` : text
  } catch {
    return String(value)
  }
}

/** Whether `src` is a file URL the products can load: a `data:` URL or an http(s) URL. */
const isFileUrl = (src: unknown): src is string =>
  typeof src === "string" && /^(data:|https?:\/\/)\S/i.test(src.trim())

/**
 * `current` with the deep-partial `patch` applied, each field checked as the portal's editor
 * checks it (`ChannelsAppearanceStore`):
 * - numbers are clamped (and rounded to their step's decimals) into their range; a value that is
 *   not a finite number is refused;
 * - colors must be hex (`#RGB` / `#RRGGBB`, stored uppercase); a family color may be null to
 *   follow the Icons color;
 * - choices must be one of their values ({@link APPEARANCE_LIMITS}`.choices`);
 * - `icons.filter` keeps at least one option on;
 * - `icons.customPin` (`{ name, src }`) picks the custom shape; null removes it, a pin using it
 *   going back to the default shape; `icons.pinShape: "custom"` needs a custom pin;
 * - `icons.customFamilies.<family>` (`{ files, assignments }`, or null for the MapVX icons) keeps
 *   only the files assigned to an icon of the family; none assigned gives the family back;
 * - `typography.customFont` (`{ family, files }`, at least one file, one per weight) is used for
 *   every role; null removes it, text using it going back to the default font;
 *   `typography.font` must be a Google font ({@link GOOGLE_FONTS}) or the uploaded family's name;
 *   a role's weight must be one the font in use has, and every role's weight the font lacks
 *   moves to the closest it has.
 * Whole values (the custom pin, a family, the font) are replaced, not merged. Invalid fields are
 * reported in `errors` and left unchanged; `current` is not modified.
 */
export function applySettingsPatch(
  current: AppearanceSettings,
  patch: unknown
): AppearancePatchResult {
  const before = normalizeSettings(current)
  const next = cloneSettings(before)
  const errors: string[] = []
  const adjusted: string[] = []
  const editor = new PatchEditor(next, errors, adjusted)
  const fields = editor.object({ path: "", value: patch }, [
    "colors",
    "layout",
    "icons",
    "typography",
    "directory",
  ])
  if (fields) {
    if (fields.colors) editor.colors(fields.colors)
    if (fields.layout) editor.layout(fields.layout)
    if (fields.icons) editor.icons(fields.icons)
    if (fields.typography) editor.typography(fields.typography)
    if (fields.directory) editor.directory(fields.directory)
  }
  return { settings: next, errors, changed: changedPaths(current, next), adjusted }
}

/** Applies the groups of a patch to `settings`, collecting errors and adjustments. */
class PatchEditor {
  private readonly settings: AppearanceSettings
  private readonly errors: string[]
  private readonly adjusted: string[]

  constructor(settings: AppearanceSettings, errors: string[], adjusted: string[]) {
    this.settings = settings
    this.errors = errors
    this.adjusted = adjusted
  }

  /** The keys of an object field present in the patch; unknown keys are reported. */
  object<K extends string>(field: Field, keys: readonly K[]): Partial<Record<K, Field>> | null {
    const where = field.path || "patch"
    if (!isRecord(field.value)) {
      this.errors.push(`${where}: expected an object, got ${shown(field.value)}`)
      return null
    }
    const fields: Partial<Record<K, Field>> = {}
    for (const [key, value] of Object.entries(field.value)) {
      const path = field.path ? `${field.path}.${key}` : key
      if ((keys as readonly string[]).includes(key)) {
        fields[key as K] = { path, value }
      } else {
        this.errors.push(`${path}: unknown setting; expected one of ${quote(keys)}`)
      }
    }
    return fields
  }

  /** A finite number brought into its range by `clamp`; null when refused. */
  private number(field: Field, range: AppearanceRange, clamp: (value: number) => number) {
    if (typeof field.value !== "number" || !Number.isFinite(field.value)) {
      this.errors.push(
        `${field.path}: expected a number from ${range.min} to ${range.max} (step ${range.step}), got ${shown(field.value)}`
      )
      return null
    }
    const value = clamp(field.value)
    if (value !== field.value) {
      this.adjusted.push(
        `${field.path}: ${field.value} set to ${value} (range ${range.min} to ${range.max}, step ${range.step})`
      )
    }
    return value
  }

  /** `field`'s value when it is one of `allowed`; null when refused. */
  private choice<T>(field: Field, allowed: readonly T[]): T | null {
    if ((allowed as readonly unknown[]).includes(field.value)) return field.value as T
    this.errors.push(`${field.path}: expected one of ${quote(allowed)}, got ${shown(field.value)}`)
    return null
  }

  /** A hex color as `#RRGGBB`; null when refused. */
  private color(field: Field): string | null {
    const color = typeof field.value === "string" ? normalizeHex(field.value) : null
    if (!color) {
      this.errors.push(
        `${field.path}: expected a hex color such as "#276EF1" or "#27F", got ${shown(field.value)}`
      )
    }
    return color
  }

  private text(field: Field): string | null {
    if (typeof field.value === "string" && field.value.trim() !== "") return field.value
    this.errors.push(`${field.path}: expected a non-empty text, got ${shown(field.value)}`)
    return null
  }

  private fileUrl(field: Field): string | null {
    if (isFileUrl(field.value)) return field.value.trim()
    this.errors.push(
      `${field.path}: expected a data: or https:// URL of the file, got ${shown(field.value)}`
    )
    return null
  }

  colors(field: Field): void {
    const fields = this.object(field, APPEARANCE_COLOR_ROLES)
    if (!fields) return
    for (const role of APPEARANCE_COLOR_ROLES) {
      const entry = fields[role]
      if (!entry) continue
      const color = this.color(entry)
      if (color) this.settings.colors[role] = color
    }
  }

  layout(field: Field): void {
    const fields = this.object(field, ["columns", "rows", ...LAYOUT_SETTINGS, "mapControls"])
    if (!fields) return
    const layout = this.settings.layout
    for (const axis of ["columns", "rows"] as const) {
      const entry = fields[axis]
      if (!entry) continue
      const value = this.number(entry, GRID_RANGE, clampGridSize)
      if (value !== null) layout[axis] = value
    }
    for (const setting of LAYOUT_SETTINGS) {
      const entry = fields[setting]
      if (!entry) continue
      const value = this.number(entry, LAYOUT_RANGES[setting], (v) => clampLayoutValue(setting, v))
      if (value !== null) layout[setting] = value
    }
    if (fields.mapControls) this.mapControls(fields.mapControls)
  }

  private mapControls(field: Field): void {
    const fields = this.object(field, ["floorSelector", "mapButtons"])
    if (!fields) return
    const controls = this.settings.layout.mapControls
    if (fields.floorSelector) {
      const selector = this.object(fields.floorSelector, ["spot", "orientation"])
      if (selector?.spot) {
        const spot = this.choice(selector.spot, MAP_SPOT_IDS)
        if (spot) controls.floorSelector.spot = spot
      }
      if (selector?.orientation) {
        const orientation = this.choice(selector.orientation, ORIENTATIONS)
        if (orientation) controls.floorSelector.orientation = orientation
      }
    }
    if (fields.mapButtons) {
      const buttons = this.object(fields.mapButtons, ["spot"])
      if (buttons?.spot) {
        const spot = this.choice(buttons.spot, MAP_SPOT_IDS)
        if (spot) controls.mapButtons.spot = spot
      }
    }
  }

  icons(field: Field): void {
    const fields = this.object(field, [
      "mapIconSource",
      "labelPlacement",
      "filter",
      "pinShape",
      "customPin",
      "customFamilies",
      "familyStyles",
      ...PIN_SETTINGS,
    ])
    if (!fields) return
    const icons = this.settings.icons
    if (fields.mapIconSource) {
      const source = this.choice(fields.mapIconSource, MAP_ICON_SOURCES)
      if (source) icons.mapIconSource = source
    }
    if (fields.labelPlacement) {
      const placement = this.choice(fields.labelPlacement, LABEL_PLACEMENTS)
      if (placement) icons.labelPlacement = placement
    }
    if (fields.filter) this.filter(fields.filter)
    // The uploaded shape first: uploading one picks it, and a shape given with it wins.
    if (fields.customPin) this.customPin(fields.customPin)
    if (fields.pinShape) this.pinShape(fields.pinShape)
    if (fields.customFamilies) this.customFamilies(fields.customFamilies)
    if (fields.familyStyles) this.familyStyles(fields.familyStyles)
    for (const setting of PIN_SETTINGS) {
      const entry = fields[setting]
      if (!entry) continue
      const value = this.number(entry, ICON_RANGES[setting], (v) => clampIconValue(setting, v))
      if (value !== null) icons[setting] = value
    }
  }

  /** "On filter selection": the options given, as long as one stays on. */
  private filter(field: Field): void {
    const fields = this.object(field, FILTER_OPTIONS)
    if (!fields) return
    const filter = { ...this.settings.icons.filter }
    let valid = true
    for (const option of FILTER_OPTIONS) {
      const entry = fields[option]
      if (!entry) continue
      if (typeof entry.value === "boolean") {
        filter[option] = entry.value
      } else {
        valid = false
        this.errors.push(`${entry.path}: expected true or false, got ${shown(entry.value)}`)
      }
    }
    if (!valid) return
    if (!FILTER_OPTIONS.some((option) => filter[option])) {
      this.errors.push(
        `${field.path}: at least one of ${quote(FILTER_OPTIONS)} must stay on; filter left as it was`
      )
      return
    }
    this.settings.icons.filter = filter
  }

  private customPin(field: Field): void {
    const icons = this.settings.icons
    if (field.value === null) {
      icons.customPin = null
      if (icons.pinShape === "custom") {
        icons.pinShape = APPEARANCE_DEFAULTS.icons.pinShape
        this.adjusted.push(
          `icons.pinShape: back to ${JSON.stringify(icons.pinShape)} with the custom pin removed`
        )
      }
      return
    }
    const fields = this.object(field, ["name", "src"])
    if (!fields) return
    const name = fields.name
      ? this.text(fields.name)
      : this.missing(`${field.path}.name`, "the file name without its extension")
    const src = fields.src
      ? this.fileUrl(fields.src)
      : this.missing(`${field.path}.src`, "the SVG as a data:image/svg+xml or https:// URL")
    if (name === null || src === null) return
    icons.customPin = { name: name.trim(), src }
    icons.pinShape = "custom"
  }

  private missing(path: string, what: string): null {
    this.errors.push(`${path}: required (${what})`)
    return null
  }

  private pinShape(field: Field): void {
    const shape = this.choice(field, PIN_SHAPE_IDS)
    if (!shape) return
    if (shape === "custom" && !this.settings.icons.customPin) {
      this.errors.push(
        `${field.path}: "custom" needs icons.customPin (an uploaded SVG) first; presets are ${quote(PIN_PRESETS)}`
      )
      return
    }
    this.settings.icons.pinShape = shape
  }

  private customFamilies(field: Field): void {
    const fields = this.object(field, ICON_FAMILY_IDS)
    if (!fields) return
    for (const family of ICON_FAMILY_IDS) {
      const entry = fields[family]
      if (entry) this.customFamily(family, entry)
    }
  }

  /**
   * Replaces icons of `family` with the client's images, or gives the family back the MapVX icons
   * when the value is null or replaces none. Only the files in use are kept.
   */
  private customFamily(family: AppearanceIconFamily, field: Field): void {
    const families = this.settings.icons.customFamilies
    if (field.value === null) {
      delete families[family]
      return
    }
    const fields = this.object(field, ["files", "assignments"])
    if (!fields) return
    const files = this.iconFiles(fields.files, `${field.path}.files`)
    const assignments = this.assignments(family, fields.assignments, `${field.path}.assignments`)
    if (!files || !assignments) return
    const fileIds = new Set(files.map((file) => file.id))
    const assigned = Object.fromEntries(
      Object.entries(assignments).filter(([, fileId]) => fileIds.has(fileId))
    )
    const used = new Set(Object.values(assigned))
    const kept = files.filter((file) => used.has(file.id))
    if (
      kept.length < files.length ||
      Object.keys(assigned).length < Object.keys(assignments).length
    ) {
      this.adjusted.push(
        `${field.path}: kept ${kept.length} of ${files.length} files (only the ones assigned to an icon)`
      )
    }
    if (kept.length > 0) {
      families[family] = { files: kept, assignments: assigned }
    } else {
      delete families[family]
      this.adjusted.push(`${field.path}: no icon replaced, back to the MapVX icons`)
    }
  }

  private iconFiles(field: Field | undefined, path: string): AppearanceIconFile[] | null {
    if (!field) return this.missing(path, "a list of { id, name, src, format?, size? }")
    if (!Array.isArray(field.value)) {
      this.errors.push(`${path}: expected a list of files, got ${shown(field.value)}`)
      return null
    }
    const files: AppearanceIconFile[] = []
    let valid = true
    field.value.forEach((value: unknown, index) => {
      const fields = this.object({ path: `${path}.${index}`, value }, [
        "id",
        "name",
        "src",
        "format",
        "size",
      ])
      if (!fields) {
        valid = false
        return
      }
      const id = fields.id
        ? this.text(fields.id)
        : this.missing(`${path}.${index}.id`, "the id assignments refer to")
      const name = fields.name
        ? this.text(fields.name)
        : this.missing(`${path}.${index}.name`, "the file name with its extension")
      const src = fields.src
        ? this.fileUrl(fields.src)
        : this.missing(`${path}.${index}.src`, "the image as a data: or https:// URL")
      const format = fields.format
        ? this.choice(fields.format, ICON_FORMATS)
        : iconFormatOf(name ?? "", src ?? "")
      if (!fields.format && !format && name !== null && src !== null) {
        this.errors.push(
          `${path}.${index}.format: required; expected one of ${quote(ICON_FORMATS)}`
        )
      }
      const size = fields.size ? this.byteSize(fields.size) : 0
      if (id === null || name === null || src === null || !format || size === null) {
        valid = false
        return
      }
      files.push({ id, name, size, format, src })
    })
    return valid ? files : null
  }

  private byteSize(field: Field): number | null {
    if (typeof field.value === "number" && Number.isFinite(field.value) && field.value >= 0) {
      return field.value
    }
    this.errors.push(`${field.path}: expected the size in bytes, got ${shown(field.value)}`)
    return null
  }

  private assignments(
    family: AppearanceIconFamily,
    field: Field | undefined,
    path: string
  ): Record<string, string> | null {
    if (!field) return this.missing(path, "icon id → file id")
    const iconIds = ICON_FAMILIES.find((item) => item.id === family)?.icons.map((icon) => icon.id)
    const fields = this.object({ path, value: field.value }, iconIds ?? [])
    if (!fields || Object.keys(fields).length < Object.keys(field.value as Json).length) return null
    const assignments: Record<string, string> = {}
    for (const [iconId, entry] of Object.entries(fields) as [string, Field][]) {
      const fileId = this.text(entry)
      if (fileId === null) return null
      assignments[iconId] = fileId
    }
    return assignments
  }

  private familyStyles(field: Field): void {
    const fields = this.object(field, ICON_FAMILY_IDS)
    if (!fields) return
    for (const family of ICON_FAMILY_IDS) {
      const entry = fields[family]
      if (!entry) continue
      const style = this.object(entry, ["size", "color"])
      if (!style) continue
      const target = this.settings.icons.familyStyles[family]
      if (style.size) {
        const size = this.number(style.size, ICON_RANGES.iconSize, (v) =>
          clampIconValue("iconSize", v)
        )
        if (size !== null) target.size = size
      }
      if (style.color) {
        if (style.color.value === null) {
          target.color = null
        } else {
          const color = this.color(style.color)
          if (color) target.color = color
        }
      }
    }
  }

  typography(field: Field): void {
    const fields = this.object(field, ["font", "customFont", "roles"])
    if (!fields) return
    const typography = this.settings.typography
    if (fields.customFont) this.customFont(fields.customFont)
    if (fields.font) {
      const font = fields.font.value
      const known =
        typeof font === "string" &&
        (GOOGLE_FONTS.some((item) => item.name === font) || typography.customFont?.family === font)
      if (known) {
        typography.font = font
      } else {
        const options = [
          ...GOOGLE_FONTS.map((item) => item.name),
          ...(typography.customFont ? [typography.customFont.family] : []),
        ]
        this.errors.push(
          `${fields.font.path}: expected one of ${quote(options)} (a Google font or the uploaded family), got ${shown(font)}`
        )
      }
    }
    if (fields.roles) this.roles(fields.roles)
    // Every role's weight the font in use lacks moves to the closest it has.
    const available = availableFontWeights(typography)
    for (const role of TYPE_ROLES) {
      const from = typography.roles[role].weight
      const to = closestFontWeight(from, available)
      if (to !== from) {
        typography.roles[role].weight = to
        this.adjusted.push(
          `typography.roles.${role}.weight: ${from} moved to ${to} (${typography.font} has ${available.join(", ")})`
        )
      }
    }
  }

  private customFont(field: Field): void {
    const typography = this.settings.typography
    if (field.value === null) {
      if (typography.customFont && typography.font === typography.customFont.family) {
        typography.font = APPEARANCE_DEFAULTS.typography.font
        this.adjusted.push(
          `typography.font: back to ${JSON.stringify(typography.font)} with the uploaded family removed`
        )
      }
      typography.customFont = null
      return
    }
    const fields = this.object(field, ["family", "files"])
    if (!fields) return
    const family = fields.family
      ? this.text(fields.family)
      : this.missing(`${field.path}.family`, "the family name")
    const files = this.fontFiles(fields.files, `${field.path}.files`)
    if (family === null || files === null) return
    const name = family.trim()
    typography.customFont = { family: name, files }
    typography.font = name
  }

  private fontFiles(field: Field | undefined, path: string): AppearanceFontFile[] | null {
    if (!field) return this.missing(path, "a list of { name, weight, src, format?, size? }")
    if (!Array.isArray(field.value) || field.value.length === 0) {
      this.errors.push(`${path}: expected at least one font file, got ${shown(field.value)}`)
      return null
    }
    const files: AppearanceFontFile[] = []
    let valid = true
    field.value.forEach((value: unknown, index) => {
      const at = `${path}.${index}`
      const fields = this.object({ path: at, value }, ["name", "weight", "src", "format", "size"])
      if (!fields) {
        valid = false
        return
      }
      const name = fields.name
        ? this.text(fields.name)
        : this.missing(`${at}.name`, "the file name with its extension")
      const weight = fields.weight
        ? this.choice(fields.weight, FONT_WEIGHT_VALUES)
        : this.missing(`${at}.weight`, `one of ${FONT_WEIGHT_VALUES.join(", ")}`)
      const src = fields.src
        ? this.fileUrl(fields.src)
        : this.missing(`${at}.src`, "the font as a data: or https:// URL")
      const format = fields.format
        ? this.choice(fields.format, FONT_FORMATS)
        : fontFormatOf(name ?? "")
      if (!fields.format && !format && name !== null) {
        this.errors.push(`${at}.format: required; expected one of ${quote(FONT_FORMATS)}`)
      }
      const size = fields.size ? this.byteSize(fields.size) : 0
      if (name === null || weight === null || src === null || !format || size === null) {
        valid = false
        return
      }
      if (files.some((file) => file.weight === weight)) {
        this.errors.push(`${at}.weight: ${weight} is given twice; one file per weight`)
        valid = false
        return
      }
      files.push({ name, size, weight, format, src })
    })
    return valid ? files : null
  }

  private roles(field: Field): void {
    const fields = this.object(field, TYPE_ROLES)
    if (!fields) return
    const typography = this.settings.typography
    for (const role of TYPE_ROLES) {
      const entry = fields[role]
      if (!entry) continue
      const settings = this.object(entry, ["weight", ...TYPE_SETTINGS, "textCase"])
      if (!settings) continue
      const target = typography.roles[role]
      if (settings.weight) {
        const weight = this.choice(settings.weight, FONT_WEIGHT_VALUES)
        const available = availableFontWeights(typography)
        if (weight !== null && available.includes(weight)) {
          target.weight = weight
        } else if (weight !== null) {
          this.errors.push(
            `${settings.weight.path}: ${typography.font} has no ${weight}; expected one of ${quote(available)}`
          )
        }
      }
      for (const setting of TYPE_SETTINGS) {
        const value = settings[setting]
        if (!value) continue
        const clamped = this.number(value, TYPE_RANGES[setting], (v) => clampTypeValue(setting, v))
        if (clamped !== null) target[setting] = clamped
      }
      if (settings.textCase) {
        const textCase = this.choice(settings.textCase, TEXT_CASE_IDS)
        if (textCase) target.textCase = textCase
      }
    }
  }

  directory(field: Field): void {
    const fields = this.object(field, ["tileStyle"])
    if (fields?.tileStyle) {
      const tileStyle = this.choice(fields.tileStyle, TILE_STYLES)
      if (tileStyle) this.settings.directory.tileStyle = tileStyle
    }
  }
}

/** The format of an icon file told by its extension, else by its `data:` URL's type. */
function iconFormatOf(name: string, src: string): AppearanceIconFormat | null {
  const extension = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase()
  const type = /^data:image\/([a-z+]+)/i.exec(src.trim())?.[1]?.toLowerCase()
  const kind = extension ?? type
  if (kind === "svg" || kind === "svg+xml") return "SVG"
  if (kind === "png") return "PNG"
  if (kind === "jpg" || kind === "jpeg") return "JPG"
  return null
}

/** The format of a font file told by its extension. */
function fontFormatOf(name: string): AppearanceFontFormat | null {
  const extension = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toUpperCase()
  return (FONT_FORMATS as readonly string[]).includes(extension ?? "")
    ? (extension as AppearanceFontFormat)
    : null
}

// ---------------------------------------------------------------------------------------------
// Preview: store pins
// ---------------------------------------------------------------------------------------------

/** A Font Awesome icon: its style prefix (`fas`, `far`…) and its name. */
export type IconRef = [prefix: string, name: string]

/** Whether the icon library can draw an icon; the default draws every one. */
export type HasIcon = (prefix: string, name: string) => boolean

const anyIcon: HasIcon = () => true

/**
 * A place of the map, as the preview needs it to draw a pin on it (the portal reads these off its
 * `VxPlace`: `lzPlace.position`, `inFloors[0]`, `logo`, the category's icon).
 */
export interface PinStoreInput {
  readonly id: string
  readonly name?: string | null
  readonly position?: { readonly lat: number; readonly lng: number } | null
  /** Floor key it sits on (its first one); empty or missing for outdoor places. */
  readonly floorId?: string | null
  /** URL of the place's logo. */
  readonly logo?: string | null
  /** Font Awesome icon name of its category (`far` style), when it has one. */
  readonly categoryGlyph?: string | null
  /** A venue (a place other places hang from): never gets a pin. */
  readonly isParentPlace?: boolean
}

/** A store the preview draws the pin being edited on. */
export interface PinStore {
  id: string
  name: string
  /** Its category's icon, or the store glyph when the category has none. */
  icon: IconRef
  position: { lat: number; lng: number }
  /** Floor key it sits on; empty for outdoor places. */
  floorId: string
  /** URL of the place's logo; null when it has none. */
  logo: string | null
  /**
   * Icon of the "Internal categories" family its category stands for (its id in
   * {@link ICON_FAMILIES}); null when it matches none.
   */
  categoryIcon: string | null
}

/** What a pin shows in place of its Font Awesome glyph. */
export interface PinImage {
  src: string
  /** A place's logo fills the pin's body; a replaced icon sits in it like the glyph. */
  kind: "logo" | "icon"
}

/** Stores the preview draws pins on: enough to see them, few enough to stay readable. */
export const PREVIEW_STORES_SHOWN = 4

/** Glyph of a store whose category has no icon, as on the sample pins. */
export const PREVIEW_STORE_ICON: IconRef = ["fas", "store"]

/**
 * Sample store pins at % of the map area, drawn while the map has no stores to draw on. Their
 * categories show the client's own icons with "Custom designs"; having no logo, they keep the
 * glyph with "Store logos".
 */
export const SAMPLE_PIN_STORES: readonly {
  readonly name: string
  readonly x: number
  readonly y: number
  readonly categoryIcon: string
  readonly logo: null
}[] = [
  { name: "Zara", x: 24, y: 30, categoryIcon: "fashion", logo: null },
  { name: "Tottus", x: 62, y: 60, categoryIcon: "food", logo: null },
]

/** The icons of the "Internal categories" family, the ones a store's category can stand for. */
const CATEGORY_ICONS = ICON_FAMILIES.find((family) => family.id === "categories")?.icons ?? []

/** A floor key without the `__<n>` suffix the portal adds to duplicated floors. */
function canonicalFloorKey(key: string): string {
  return key.replace(/__\d+$/, "")
}

/**
 * The stores to draw the pin on: named places with a position (venues left out), the ones
 * nearest `position` (where the map opens) first, keeping the first `count` on `floor`. Some maps
 * list their stores under other floor keys than the map's own (a venue moved to the map editor
 * keeps its older keys), so when none is on that floor the nearest stores stand in, to always
 * show the pin on real stores. `hasIcon` tells whether the icon library has a category's icon
 * (`far`, as the portal's map markers draw them).
 */
export function pickPinStores(
  stores: readonly PinStoreInput[],
  position: { lat: number; lng: number } | null | undefined,
  floor: string,
  count: number = PREVIEW_STORES_SHOWN,
  hasIcon: HasIcon = anyIcon
): PinStore[] {
  const distance = (at: { lat: number; lng: number }): number =>
    position ? (at.lat - position.lat) ** 2 + (at.lng - position.lng) ** 2 : 0
  const sorted = stores
    .map((store) => pinStoreOf(store, hasIcon))
    .filter((store): store is PinStore => store !== null)
    .map((store) => ({ store, distance: distance(store.position) }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ store }) => store)
  const key = canonicalFloorKey(floor)
  const onFloor = sorted.filter((store) => canonicalFloorKey(store.floorId) === key)
  return (onFloor.length > 0 ? onFloor : sorted).slice(0, count)
}

function pinStoreOf(place: PinStoreInput, hasIcon: HasIcon): PinStore | null {
  const name = place.name?.trim()
  const position = place.position
  if (
    place.isParentPlace ||
    !place.id ||
    !name ||
    !position ||
    !Number.isFinite(position.lat) ||
    !Number.isFinite(position.lng)
  ) {
    return null
  }
  const glyph = place.categoryGlyph?.trim() || undefined
  return {
    id: place.id,
    name,
    icon: glyph && hasIcon("far", glyph) ? ["far", glyph] : [...PREVIEW_STORE_ICON],
    position: { lat: position.lat, lng: position.lng },
    floorId: place.floorId ?? "",
    logo: place.logo?.trim() || null,
    categoryIcon: categoryFamilyIconOf(glyph),
  }
}

/**
 * The icon of the "Internal categories" family a category's Font Awesome icon stands for: the one
 * drawn with that glyph or a variant of it ("plate-utensils" → Food), else the first with a
 * keyword among the words of its name ("restroom-simple" → Restrooms, "car" → Parking); null for
 * none.
 */
export function categoryFamilyIconOf(glyph: string | null | undefined): string | null {
  const name = glyph?.trim().toLowerCase()
  if (!name) return null
  const words = name.split("-")
  const icon =
    CATEGORY_ICONS.find(({ glyph: own }) => name === own || name.endsWith(`-${own}`)) ??
    CATEGORY_ICONS.find(({ keywords }) => words.some((word) => keywords.includes(word)))
  return icon?.id ?? null
}

/**
 * What a pin shows instead of its glyph under the "Map icon source" picked: nothing with Font
 * Awesome; the client's image for the store's category with "Custom designs"; the store's logo
 * with "Store logos". Null (the glyph stays) when the store has no logo or its category has no
 * image assigned.
 */
export function pinImageOf(
  store: { readonly logo: string | null; readonly categoryIcon: string | null },
  settings: AppearanceSettings
): PinImage | null {
  const icons = settings.icons
  if (icons.mapIconSource === "storeLogos") {
    return store.logo ? { src: store.logo, kind: "logo" } : null
  }
  if (icons.mapIconSource !== "custom" || !store.categoryIcon) return null
  const family = icons.customFamilies.categories
  const fileId = family?.assignments[store.categoryIcon]
  const file = family?.files.find((item) => item.id === fileId)
  return file ? { src: file.src, kind: "icon" } : null
}

// ---------------------------------------------------------------------------------------------
// Preview: home grid tiles
// ---------------------------------------------------------------------------------------------

/** One button of the home screen's category grid drawn from the SDK menu or the samples. */
export interface PreviewTile {
  id: string
  icon: IconRef
  /** The category's own name; sample tiles carry `labelKey` (and a `label` in the language asked). */
  label?: string
  /** Key of a sample tile's name ({@link SAMPLE_TILE_LABELS}). */
  labelKey?: string
}

/** Shown while a map has no menu (or it cannot be read), so the grid is never empty. */
export const SAMPLE_PREVIEW_TILES: readonly PreviewTile[] = [
  { id: "restrooms", icon: ["fas", "restroom"], labelKey: "restrooms" },
  { id: "services", icon: ["fas", "star"], labelKey: "services" },
  { id: "entertainment", icon: ["fas", "trophy"], labelKey: "entertainment" },
  { id: "fashion", icon: ["fas", "shirt"], labelKey: "fashion" },
  { id: "food", icon: ["fas", "utensils"], labelKey: "food" },
  { id: "parking", icon: ["fas", "square-parking"], labelKey: "parking" },
  { id: "banks", icon: ["fas", "building-columns"], labelKey: "banks" },
  { id: "health", icon: ["fas", "heart-pulse"], labelKey: "health" },
  { id: "information", icon: ["fas", "circle-info"], labelKey: "information" },
]

/** The portal's names of the sample tiles and of the "More" tile, per language. */
export const SAMPLE_TILE_LABELS: Readonly<Record<"es" | "en", Readonly<Record<string, string>>>> = {
  es: {
    restrooms: "Baños",
    services: "Servicios",
    entertainment: "Entretención",
    fashion: "Moda",
    food: "Comida",
    parking: "Estacionamiento",
    banks: "Bancos",
    health: "Salud",
    information: "Información",
    more: "Más",
  },
  en: {
    restrooms: "Restrooms",
    services: "Services",
    entertainment: "Entertainment",
    fashion: "Fashion",
    food: "Food",
    parking: "Parking",
    banks: "Banks",
    health: "Health",
    information: "Information",
    more: "More",
  },
}

/** Cells of the home grid: the tiles only follow the columns and the rows. */
const gridCells = (settings: AppearanceSettings): number =>
  settings.layout.columns * settings.layout.rows

/**
 * Sample tiles filling the grid (columns × rows), repeating the samples when the grid has more
 * cells, each with a unique id and its name in `lang` (Spanish when the language has none).
 */
export function sampleTiles(settings: AppearanceSettings, lang = "es"): PreviewTile[] {
  const labels = lang === "en" ? SAMPLE_TILE_LABELS.en : SAMPLE_TILE_LABELS.es
  return Array.from({ length: Math.max(0, gridCells(settings)) }, (_, index) => {
    const tile = SAMPLE_PREVIEW_TILES[index % SAMPLE_PREVIEW_TILES.length]
    return {
      ...tile,
      icon: [...tile.icon] as IconRef,
      id: `${tile.id}-${index}`,
      label: labels[tile.labelKey ?? ""],
    }
  })
}

/** A category of the menu the SDK serves a product (`GET …/menu`), as the preview reads it. */
export interface SdkMenuCategory {
  readonly id: string
  readonly name?: string | null
  /** `Nested`, `Place`, `Text`, `Url`, `Phone`… */
  readonly type: string
  readonly icon?: string | null
  readonly iconPrefix?: string | null
}

/** Icon for a category without a usable one, by SDK menu type. */
const TYPE_ICONS: Readonly<Record<string, string>> = {
  Nested: "folder",
  Place: "store",
  Text: "circle-info",
  Url: "link",
  Phone: "phone",
}

const ICON_PREFIXES: ReadonlySet<string> = new Set(["fas", "far", "fal", "fad"])

/**
 * A menu's categories as grid tiles, all of them: the grid shows as many rows as the layout sets
 * and the rest scrolls, as on the kiosk. Categories without a name are skipped. A category's own
 * icon is kept when it can be drawn (client kit `fak` icons cannot, nor names `hasIcon` does not
 * know), otherwise its type's icon stands in.
 */
export function sdkMenuTiles(
  categories: readonly SdkMenuCategory[],
  hasIcon: HasIcon = anyIcon
): PreviewTile[] {
  return categories
    .filter((category) => !!category.name?.trim())
    .map((category) => ({
      id: category.id,
      label: category.name?.trim(),
      icon: sdkIconOf(category, hasIcon),
    }))
}

function sdkIconOf(category: SdkMenuCategory, hasIcon: HasIcon): IconRef {
  const name = category.icon?.trim()
  const prefix = category.iconPrefix?.trim() || "fas"
  if (name && ICON_PREFIXES.has(prefix) && hasIcon(prefix, name)) return [prefix, name]
  return ["fas", TYPE_ICONS[category.type] ?? "store"]
}

/** A translatable text of the menu: a bare string (the default) or language → text. */
export type LocalizedText = string | Readonly<Record<string, string>>

/**
 * A top-level item of the product's configuration-layer menu: a category of the home grid. Only
 * the fields the Directory tab reads; any other is ignored.
 */
export interface DirectoryMenuItem {
  readonly id: string
  /** Its name; the `default` key (or a bare string) is what the SDK falls back to. */
  readonly key?: LocalizedText | null
  /** Font Awesome icon (Channel setup, or `system` mode) and its style. */
  readonly icon?: string | null
  readonly iconPrefix?: string | null
  /** `svg` / `image` mode: the file's URL. */
  readonly logo?: string | null
  /**
   * How the tile draws its icon: `default` follows the tile style, `system` a Font Awesome icon,
   * `svg` / `image` an uploaded file (`logo`), `text` up to four characters (`iconText`), `none`
   * only the name. Missing or unknown: `default`.
   */
  readonly iconMode?: string | null
  readonly iconText?: string | null
  /** Any other field of the menu item (`type`, `child_properties`…) is ignored. */
  readonly [field: string]: unknown
}

/** How a home tile is drawn: an icon, a photo, an SVG, a short text, the name alone, or "More". */
export type DirectoryTileKind = "glyph" | "photo" | "svg" | "text" | "name" | "more"

/** One cell of the device's home grid drawn from the Directory tab. */
export interface DirectoryTileView {
  id: string
  kind: DirectoryTileKind
  /** The category's name; empty on the "More" tile ({@link SAMPLE_TILE_LABELS}`.*.more`). */
  name: string
  /** glyph: the icon drawn (a drawable stand-in when the library lacks it). */
  icon: IconRef
  /** photo / svg: the file's URL; null draws the photo's grey placeholder. */
  src: string | null
  /** text: up to four characters. */
  text: string
}

/** Id of the "More" tile, which no menu item can take (menu ids are not this). */
export const DIRECTORY_MORE_TILE_ID = "__more__"

/** Icon of a category whose own icon the library cannot draw (a kit icon, a typo). */
export const DIRECTORY_FALLBACK_ICON: IconRef = ["fas", "folder"]

/** Style of the icons the category editor offers and draws (Font Awesome regular). */
const CATEGORY_ICON_PREFIX = "far"

type CategoryIconMode = "default" | "system" | "svg" | "image" | "text" | "none"

const CATEGORY_ICON_MODES: readonly CategoryIconMode[] = [
  "default",
  "system",
  "svg",
  "image",
  "text",
  "none",
]

const keywordsOf = (glyph: string): readonly string[] => {
  const icon = CATEGORY_ICONS.find((item) => item.glyph === glyph)
  return icon ? [icon.id, ...icon.keywords] : []
}

/**
 * The nine icons "System icon" offers: shopping first (what a category suggests when its name
 * holds no keyword), the categories family of the Icons tab (same keywords) and footwear and
 * gifts.
 */
const CATEGORY_ICON_CHOICES: readonly { glyph: string; keywords: readonly string[] }[] = [
  { glyph: "bag-shopping", keywords: ["shop", "store", "retail", "boutique", "tienda", "compra"] },
  { glyph: "utensils", keywords: keywordsOf("utensils") },
  { glyph: "shirt", keywords: keywordsOf("shirt") },
  { glyph: "shoe-prints", keywords: ["shoe", "footwear", "sneaker", "calzado", "zapat"] },
  { glyph: "restroom", keywords: keywordsOf("restroom") },
  { glyph: "square-parking", keywords: keywordsOf("square-parking") },
  { glyph: "building-columns", keywords: keywordsOf("building-columns") },
  { glyph: "paint-roller", keywords: keywordsOf("paint-roller") },
  { glyph: "gift", keywords: ["gift", "toy", "kid", "regalo", "juguet", "nino"] },
]

/** A name as matched against the keywords: lowercase and without accents. */
function matchableName(name: string): string {
  return name.trim().toLowerCase().normalize("NFD").replaceAll(/\p{M}/gu, "")
}

/**
 * The icon a category named `name` suggests: the first whose keywords the name holds ("Calzado"
 * → shoe prints), else the first icon (shopping).
 */
export function suggestCategoryIcon(name: string): string {
  const text = matchableName(name)
  const found = text
    ? CATEGORY_ICON_CHOICES.find((icon) => icon.keywords.some((keyword) => text.includes(keyword)))
    : undefined
  return (found ?? CATEGORY_ICON_CHOICES[0]).glyph
}

const isText = (value: unknown): value is string => typeof value === "string" && value !== ""

/** The value of a translatable text in one language (a bare string is the default). */
function localizedValue(value: LocalizedText | null | undefined, lang: string): string {
  if (typeof value === "string") return lang === "default" ? value : ""
  if (!isRecord(value)) return ""
  const text = value[lang]
  return typeof text === "string" ? text : ""
}

/** What a reader in `lang` sees: its own value, else the default language's, else `default`. */
function localizedDisplay(
  value: LocalizedText | null | undefined,
  lang: string,
  defaultLang: string
): string {
  const own = localizedValue(value, lang).trim()
  if (own) return own
  return (
    localizedValue(value, defaultLang).trim() ||
    (typeof value === "string" ? value.trim() : localizedValue(value, "default").trim())
  )
}

function categoryIconMode(item: DirectoryMenuItem): CategoryIconMode {
  const mode = item.iconMode
  return CATEGORY_ICON_MODES.includes(mode as CategoryIconMode)
    ? (mode as CategoryIconMode)
    : "default"
}

/** Whether `src` can be drawn by an `<img>` (a stored asset or a file read in the browser). */
function drawableSrc(src: unknown): src is string {
  return isText(src) && /^(https?:|data:image\/)/i.test(src)
}

/** What a category tile draws, resolved with the tile style. */
type CategoryTile =
  | { kind: "glyph"; prefix: string; icon: string }
  | { kind: "image"; src: string | null }
  | { kind: "text"; text: string }
  | { kind: "name" }

/**
 * What `item`'s tile draws with the tile style `tileStyle`: its own icon, file or text, or,
 * following the tile style, its icon (the suggested one when it has none), its image, or the
 * name alone.
 */
function categoryTile(
  item: DirectoryMenuItem,
  tileStyle: AppearanceTileStyle,
  defaultLanguage: string
): CategoryTile {
  const glyph = (): CategoryTile =>
    isText(item.icon)
      ? {
          kind: "glyph",
          prefix: isText(item.iconPrefix) ? item.iconPrefix : CATEGORY_ICON_PREFIX,
          icon: item.icon,
        }
      : {
          kind: "glyph",
          prefix: CATEGORY_ICON_PREFIX,
          icon: suggestCategoryIcon(localizedDisplay(item.key, defaultLanguage, defaultLanguage)),
        }
  const image = (): CategoryTile => ({
    kind: "image",
    src: drawableSrc(item.logo) ? item.logo : null,
  })
  switch (categoryIconMode(item)) {
    case "system":
      return glyph()
    case "svg":
    case "image":
      return image()
    case "text":
      return { kind: "text", text: isText(item.iconText) ? item.iconText : "" }
    case "none":
      return { kind: "name" }
    default:
      if (tileStyle === "image") return image()
      if (tileStyle === "name") return { kind: "name" }
      return glyph()
  }
}

/**
 * The home grid the Directory tab sets, cell by cell, from the menu's top-level `items`: every
 * category when they fit in columns × rows, else the first ones and a "More" tile in the last
 * cell, as the kiosk groups the rest. Names are in `lang`, else in `defaultLanguage` (`lang` when
 * not given). Empty without categories (the preview then draws the SDK menu's tiles or the
 * samples). `hasIcon` tells whether the icon library can draw a category's icon.
 */
export function directoryTiles(
  items: readonly DirectoryMenuItem[],
  settings: AppearanceSettings,
  lang: string,
  options: { defaultLanguage?: string; hasIcon?: HasIcon } = {}
): DirectoryTileView[] {
  const defaultLanguage = options.defaultLanguage ?? lang
  const hasIcon = options.hasIcon ?? anyIcon
  const cells = gridCells(settings)
  if (items.length === 0) return []
  const overflow = items.length > cells
  const shown = overflow ? items.slice(0, Math.max(cells - 1, 0)) : items
  const tiles = shown.map((item): DirectoryTileView => {
    const view: DirectoryTileView = {
      id: item.id,
      kind: "name",
      name: localizedDisplay(item.key, lang, defaultLanguage),
      icon: [...DIRECTORY_FALLBACK_ICON],
      src: null,
      text: "",
    }
    const tile = categoryTile(item, settings.directory.tileStyle, defaultLanguage)
    switch (tile.kind) {
      case "glyph": {
        const icon: IconRef = [tile.prefix, tile.icon]
        return { ...view, kind: "glyph", icon: hasIcon(...icon) ? icon : view.icon }
      }
      case "image":
        // An uploaded SVG is an icon; a photo fills the top of the tile.
        return categoryIconMode(item) === "svg" && tile.src
          ? { ...view, kind: "svg", src: tile.src }
          : { ...view, kind: "photo", src: tile.src }
      case "text":
        return { ...view, kind: "text", text: tile.text }
      default:
        return view
    }
  })
  return overflow
    ? [
        ...tiles,
        {
          id: DIRECTORY_MORE_TILE_ID,
          kind: "more",
          name: "",
          icon: [...DIRECTORY_FALLBACK_ICON],
          src: null,
          text: "",
        },
      ]
    : tiles
}

// ---------------------------------------------------------------------------------------------
// Welcome message (mvx-client-portal: channel-setup/config-editor/config-editor-fields.ts)
// ---------------------------------------------------------------------------------------------

/** The welcome message of the home screen, by language, with the logo it keeps. */
export interface WelcomeMessage {
  byLang: Record<string, string>
  logo?: string
}

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * `welcome_message` keeps `text` (what the SDK reads, in the default language) and
 * `translations` per language; a legacy value whose `text` is already a per-language dict is
 * read as such.
 */
export function readWelcome(value: unknown, defaultLanguage: string): WelcomeMessage {
  if (!isPlainRecord(value)) {
    return { byLang: typeof value === "string" ? { [defaultLanguage]: value } : {} }
  }
  const byLang: Record<string, string> = {}
  const translations = value.translations
  if (isPlainRecord(translations)) {
    for (const [lang, text] of Object.entries(translations))
      if (typeof text === "string") byLang[lang] = text
  }
  const text = value.text
  if (isPlainRecord(text)) {
    for (const [lang, entry] of Object.entries(text))
      if (typeof entry === "string") byLang[lang] = entry
  } else if (typeof text === "string" && !(defaultLanguage in byLang)) {
    byLang[defaultLanguage] = text
  }
  const logo = typeof value.logo === "string" ? value.logo : undefined
  return logo ? { byLang, logo } : { byLang }
}

/** What the portal saves: empty languages left out; null when nothing is left. */
export function writeWelcome(
  message: WelcomeMessage,
  defaultLanguage: string
): Record<string, unknown> | null {
  const byLang = Object.fromEntries(
    Object.entries(message.byLang).filter(([, text]) => text.trim() !== "")
  )
  if (Object.keys(byLang).length === 0 && !message.logo) return null
  const text = byLang[defaultLanguage] ?? Object.values(byLang)[0] ?? ""
  return {
    text,
    translations: byLang,
    ...(message.logo ? { logo: message.logo } : {}),
  }
}
