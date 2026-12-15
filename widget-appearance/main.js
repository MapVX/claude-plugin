// The personalization widget: an MCP App page the Claude desktop app draws under a viewer_appearance
// call. It is the portal's "Personalización — Kioscos y pantallas" in the chat: the kiosk (or QR
// directory) preview with the map the viewer shows, and the five tabs of settings. Edits are
// previewed here, with the portal's own rules (server/appearance.ts); saving goes through Claude,
// which writes the drafts with the MapVX agent connector. The page holds no credential and loads
// nothing but the Google fonts a theme names: everything else came with the result.
import { App } from "@modelcontextprotocol/ext-apps"
import { LngLatBounds, Map as MapLibreMap, Marker } from "maplibre-gl"
import {
  APPEARANCE_LIMITS,
  GOOGLE_FONTS,
  ICON_FAMILIES,
  PREVIEW_SIZES,
  PREVIEW_VARIANTS,
  SAMPLE_PIN_STORES,
  applyChangesToOther,
  applySettingsPatch,
  availableFontWeights,
  changedPaths,
  directoryTiles,
  googleFontStylesheet,
  pinImageOf,
  pinShape,
  readWelcome,
  sampleTiles,
} from "../server/appearance.ts"
import {
  ASSET_ACCEPT,
  describeAssetProblem,
  fontFamilyFromName,
  fontFormatOfAsset,
  fontWeightFromName,
  iconFormatOfAsset,
  inspectAsset,
  matchIconFiles,
} from "../server/appearanceAssets.ts"
import { buildStyle } from "../widget/floorStyle.js"
import { decodeImages, fromBase64, setInlineData, setupMapLibre } from "../widget/maplibreSetup.js"

const SNAPSHOT_KEY = "mapvx/appearance"
const PRODUCTS = ["totem", "directory"]
/** The QR app does not read these tabs yet (the portal's APPEARANCE_TABS_NOT_APPLIED). */
const NOT_APPLIED = { directory: ["layout", "icons"], totem: [] }
/** The nine glyphs "System icon" offers (portal: APPEARANCE_CATEGORY_ICONS). */
const SYSTEM_GLYPHS = [
  "bag-shopping",
  "utensils",
  "shirt",
  "shoe-prints",
  "restroom",
  "square-parking",
  "building-columns",
  "paint-roller",
  "gift",
]

setupMapLibre()

// ── Words ────────────────────────────────────────────────────────────────────
const WORDS = {
  es: {
    totem: "Kiosco",
    directory: "QR",
    vertical: "Vertical",
    horizontal: "Horizontal",
    desktop: "Escritorio",
    mobile: "Móvil",
    draft: "Borrador",
    live: "Publicado",
    tabs: {
      colors: "Colores y gráficos",
      directory: "Directorio",
      layout: "Diseño",
      icons: "Íconos",
      typography: "Tipografía",
    },
    applyAll: "Aplicar este estilo a todos los productos",
    discard: "Descartar cambios",
    save: "Pedir a Claude que lo guarde",
    sent: "Enviado a Claude: guardará los borradores en el conector.",
    noChanges: "Sin cambios por guardar.",
    changes: (n) => `${n} ${n === 1 ? "cambio" : "cambios"} sin guardar`,
    unpublished: "Tiene un borrador sin publicar",
    published: "Publicado",
    overridden: "Una variante define el tema de algunos dispositivos",
    from: {
      product: "capa del producto",
      base: "capa base",
      variant: "variante",
      default: "por defecto",
    },
    themeFrom: "Tema desde",
    proposal: "Propuesta de Claude (sin guardar)",
    liveReadOnly: "Así está publicado. Vuelve a Borrador para editar.",
    notApplied: "La app QR todavía no lee esta pestaña: se guarda, pero no se ve en el QR.",
    welcomeFallback: "Bienvenido a…",
    search: "¿Qué estás buscando?",
    here: "Estás aquí",
    searchShort: "Buscar",
    homeShort: "Inicio",
    more: "Más",
    noMap: "El mapa no cabe en el chat",
    colors: {
      primary: [
        "Primario",
        "Base de la interfaz: menú, títulos, textos, el pin «Estás aquí» y los controles",
      ],
      secondary: [
        "Secundario",
        "Estados seleccionados o activos: ítem activo del menú, lugares destacados",
      ],
      icons: ["Íconos", "Los íconos del menú, de las categorías y de los lugares"],
    },
    tileStyle: ["Estilo de las tarjetas", { icon: "Ícono", image: "Imagen", name: "Nombre" }],
    welcome: "Mensaje de bienvenida",
    categories: "Categorías",
    categoriesNote:
      "Las categorías no tienen borrador: se aplican cuando el staff de MapVX aprueba la propuesta.",
    addCategory: "Agregar categoría",
    newCategory: "Nueva categoría",
    iconMode: {
      default: "Según el estilo",
      system: "Ícono del sistema",
      svg: "SVG",
      image: "Imagen",
      text: "Texto",
      none: "Sin ícono",
    },
    iconText: "Texto (hasta 4)",
    remove: "Quitar",
    grid: "Grilla de categorías",
    layout: {
      columns: "Columnas",
      rows: "Filas",
      horizontalGap: "Espacio horizontal",
      verticalGap: "Espacio vertical",
      cornerRadius: "Esquinas",
      borderWidth: "Borde",
      innerSpacing: "Relleno interior",
    },
    mapControls: "Controles del mapa",
    floorSelector: "Selector de pisos",
    mapButtons: "Botones del mapa",
    orientation: { vertical: "Vertical", horizontal: "Horizontal" },
    spots: {
      "top-left": "↖",
      "top-center": "↑",
      "top-right": "↗",
      "middle-left": "←",
      "middle-right": "→",
      "bottom-left": "↙",
      "bottom-center": "↓",
      "bottom-right": "↘",
    },
    iconSource: [
      "Íconos del mapa",
      { fontAwesome: "Font Awesome", custom: "Propios", storeLogos: "Logos de tiendas" },
    ],
    labelPlacement: [
      "Etiqueta",
      { top: "Arriba", bottom: "Abajo", left: "Izquierda", right: "Derecha" },
    ],
    filter: ["Mostrar", { icons: "Íconos", names: "Nombres", outline: "Contorno" }],
    pinShape: "Forma del pin",
    pin: { pinSize: "Tamaño", pinPadding: "Relleno", pinOffset: "Desplazamiento" },
    families: { menu: "Menú", categories: "Categorías", place: "Lugar" },
    familySize: "Tamaño",
    familyColor: "Color propio",
    uploadPin: "Subir forma de pin (SVG)",
    removePin: "Quitar forma propia",
    replaceIcons: "Reemplazar íconos (SVG, PNG, JPG)",
    removeIcons: "Volver a los íconos MapVX",
    mapvxIcon: "Ícono MapVX",
    iconsReplaced: (n, total) => `${n} de ${total} íconos reemplazados`,
    noMatch: (n) =>
      `${n} archivo(s) sin ícono que coincida por nombre: asígnalos en la lista de abajo.`,
    uploadFont: "Subir fuente (WOFF2, WOFF, TTF, OTF)",
    removeFont: "Quitar fuente propia",
    fontFiles: (family, weights) => `${family}: pesos ${weights}`,
    tileImage: "Imagen…",
    removeImage: "Quitar imagen",
    fileProblem: (name, why) => `${name}: ${why}`,
    problems: {
      too_large: (kb, kind) => `pesa más de los ${kb} KB permitidos (${kind})`,
      unsupported_type: (formats) => `no es un archivo válido: debe ser ${formats}`,
      unsafe_svg: (rule) =>
        rule === "encoding"
          ? "es un SVG con una codificación distinta de UTF-8"
          : `es un SVG con contenido no permitido (${rule})`,
      invalid_file: () => "está vacío o dañado",
    },
    handing: "Preparando los archivos…",
    handFailed: (why) => `No se pudieron preparar los archivos para subirlos: ${why}`,
    font: "Fuente",
    roles: { headings: "Títulos", body: "Cuerpo", labels: "Etiquetas" },
    role: {
      weight: "Peso",
      size: "Tamaño",
      lineHeight: "Interlineado",
      tracking: "Espaciado (%)",
      textCase: "Mayúsculas",
    },
    cases: { none: "Normal", uppercase: "MAYÚSCULAS", capitalize: "Capitalizar" },
    customFont: "Fuente propia",
    legend: (size) => `Vista previa · pantalla de ${size}`,
    message: (input) =>
      "Guarda como borrador estos cambios de personalización que hice en el widget. " +
      "Llama viewer_appearance con este input y luego haz las llamadas que indique (toSave), " +
      "del conector y del plugin (subir los archivos primero, si los hay):\n```json\n" +
      JSON.stringify(input, null, 1) +
      "\n```",
  },
  en: {
    totem: "Kiosk",
    directory: "QR",
    vertical: "Vertical",
    horizontal: "Horizontal",
    desktop: "Desktop",
    mobile: "Mobile",
    draft: "Draft",
    live: "Published",
    tabs: {
      colors: "Colors",
      directory: "Directory",
      layout: "Layout",
      icons: "Icons",
      typography: "Typography",
    },
    applyAll: "Apply this style to every product",
    discard: "Discard changes",
    save: "Ask Claude to save it",
    sent: "Sent to Claude: it will save the drafts with the connector.",
    noChanges: "Nothing to save.",
    changes: (n) => `${n} unsaved ${n === 1 ? "change" : "changes"}`,
    unpublished: "Has an unpublished draft",
    published: "Published",
    overridden: "A variant sets the theme of some devices",
    from: { product: "product layer", base: "base layer", variant: "variant", default: "default" },
    themeFrom: "Theme from",
    proposal: "Claude's proposal (not saved)",
    liveReadOnly: "This is what is published. Switch back to Draft to edit.",
    notApplied: "The QR app does not read this tab yet: it is saved, but the QR does not show it.",
    welcomeFallback: "Welcome to…",
    search: "What are you looking for?",
    here: "You are here",
    searchShort: "Search",
    homeShort: "Home",
    more: "More",
    noMap: "The map does not fit in the chat",
    colors: {
      primary: [
        "Primary",
        "The interface: menu, titles, text, the “You are here” pin and the controls",
      ],
      secondary: ["Secondary", "Selected or active states: the active menu item, featured places"],
      icons: ["Icons", "The icons of the menu, the categories and the places"],
    },
    tileStyle: ["Tile style", { icon: "Icon", image: "Image", name: "Name" }],
    welcome: "Welcome message",
    categories: "Categories",
    categoriesNote: "Categories have no draft: they apply when MapVX staff approve the proposal.",
    addCategory: "Add category",
    newCategory: "New category",
    iconMode: {
      default: "As the style",
      system: "System icon",
      svg: "SVG",
      image: "Image",
      text: "Text",
      none: "No icon",
    },
    iconText: "Text (up to 4)",
    remove: "Remove",
    grid: "Category grid",
    layout: {
      columns: "Columns",
      rows: "Rows",
      horizontalGap: "Horizontal gap",
      verticalGap: "Vertical gap",
      cornerRadius: "Corners",
      borderWidth: "Border",
      innerSpacing: "Inner spacing",
    },
    mapControls: "Map controls",
    floorSelector: "Floor selector",
    mapButtons: "Map buttons",
    orientation: { vertical: "Vertical", horizontal: "Horizontal" },
    spots: {
      "top-left": "↖",
      "top-center": "↑",
      "top-right": "↗",
      "middle-left": "←",
      "middle-right": "→",
      "bottom-left": "↙",
      "bottom-center": "↓",
      "bottom-right": "↘",
    },
    iconSource: [
      "Map icons",
      { fontAwesome: "Font Awesome", custom: "Custom", storeLogos: "Store logos" },
    ],
    labelPlacement: ["Label", { top: "Top", bottom: "Bottom", left: "Left", right: "Right" }],
    filter: ["Show", { icons: "Icons", names: "Names", outline: "Outline" }],
    pinShape: "Pin shape",
    pin: { pinSize: "Size", pinPadding: "Padding", pinOffset: "Offset" },
    families: { menu: "Menu", categories: "Categories", place: "Place" },
    familySize: "Size",
    familyColor: "Own color",
    uploadPin: "Upload a pin shape (SVG)",
    removePin: "Remove the custom shape",
    replaceIcons: "Replace icons (SVG, PNG, JPG)",
    removeIcons: "Back to the MapVX icons",
    mapvxIcon: "MapVX icon",
    iconsReplaced: (n, total) => `${n} of ${total} icons replaced`,
    noMatch: (n) => `${n} file(s) match no icon by name: assign them in the list below.`,
    uploadFont: "Upload a font (WOFF2, WOFF, TTF, OTF)",
    removeFont: "Remove the custom font",
    fontFiles: (family, weights) => `${family}: weights ${weights}`,
    tileImage: "Image…",
    removeImage: "Remove image",
    fileProblem: (name, why) => `${name}: ${why}`,
    problems: null,
    handing: "Preparing the files…",
    handFailed: (why) => `The files could not be prepared for upload: ${why}`,
    font: "Font",
    roles: { headings: "Headings", body: "Body", labels: "Labels" },
    role: {
      weight: "Weight",
      size: "Size",
      lineHeight: "Line height",
      tracking: "Tracking (%)",
      textCase: "Case",
    },
    cases: { none: "Normal", uppercase: "UPPERCASE", capitalize: "Capitalize" },
    customFont: "Custom font",
    legend: (size) => `Preview · ${size} screen`,
    message: (input) =>
      "Save as drafts these personalization changes I made in the widget. " +
      "Call viewer_appearance with this input, then make the calls it lists (toSave), " +
      "the connector's and the plugin's (uploading the files first, if any):\n```json\n" +
      JSON.stringify(input, null, 1) +
      "\n```",
  },
}
let W = WORDS.es

// ── Helpers ──────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id)
const el = (tag, attributes = {}, ...children) => {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue
    if (key === "class") node.className = value
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value === true ? "" : value)
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue
    node.append(child instanceof Node ? child : document.createTextNode(String(child)))
  }
  return node
}
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const getPath = (object, path) => path.split(".").reduce((value, key) => value?.[key], object)
const patchOf = (path, value) =>
  path
    .split(".")
    .reverse()
    .reduce((inner, key) => ({ [key]: inner }), value)

/** A Font Awesome icon the result carried, as an inline SVG; a neutral one when it did not. */
const icon = (name, prefix = "fas") => {
  const icons = data?.icons ?? { solid: {}, regular: {} }
  const bare = String(name ?? "").replace(/^fa-/, "")
  const entry =
    (prefix === "far" ? icons.regular[bare] : null) ??
    icons.solid[bare] ??
    icons.regular[bare] ??
    icons.solid.shapes ??
    icons.solid["circle-info"]
  const svgNode = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  if (!entry) return svgNode
  const [width, height, path] = entry
  svgNode.setAttribute("viewBox", `0 0 ${width} ${height}`)
  svgNode.setAttribute("aria-hidden", "true")
  const pathNode = document.createElementNS("http://www.w3.org/2000/svg", "path")
  pathNode.setAttribute("d", path)
  svgNode.append(pathNode)
  return svgNode
}
/** Whether the result carried an icon (the free sets): what it did not, the helpers replace. */
const hasIcon = (prefix, name) => {
  const bare = String(name ?? "").replace(/^fa-/, "")
  return Boolean(data?.icons?.solid?.[bare] || (prefix === "far" && data?.icons?.regular?.[bare]))
}
/** An address the result embedded (data: URL), or a data: URL itself. */
const assetUrl = (url) =>
  typeof url === "string" && url.startsWith("data:") ? url : (url && data?.assets?.[url]) || null

const showMessage = (text) => {
  $("message").textContent = text
  $("message").hidden = false
  $("body").hidden = true
}

const applyTheme = (context) => {
  const dark =
    context?.theme === "dark" ||
    (!context?.theme && matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.dataset.theme = dark ? "dark" : "light"
  const locale = context?.locale ?? navigator.language ?? "es"
  W = locale.toLowerCase().startsWith("es") ? WORDS.es : WORDS.en
  document.documentElement.lang = W === WORDS.es ? "es" : "en"
}

// ── State ────────────────────────────────────────────────────────────────────
let data = null
let app = null
let product = "totem"
let variant = "vertical"
let size = null
let tab = "colors"
let version = "draft"
let applyAll = true
let status = { text: "", error: false }
/** Per product: the settings, welcome texts and menu as edited here, and what they started from. */
const work = {}

const baselineOf = (name) => data.products[name].settings
const languagesOf = (name) => {
  const state = data.products[name]
  return [...new Set([state.defaultLanguage, ...(state.languages ?? [])])].filter(Boolean)
}
/** The welcome text of `lang`, read as the portal reads `welcome_message`. */
const welcomeOf = (value, lang, defaultLanguage) =>
  readWelcome(value, defaultLanguage).byLang[lang] || null
const labelOf = (key, lang) => {
  if (typeof key === "string") return key
  if (!key || typeof key !== "object") return ""
  return key[lang] ?? key.default ?? Object.values(key)[0] ?? ""
}

const resetWork = (name, { keepProposal = true } = {}) => {
  const state = data.products[name]
  work[name] = {
    settings: clone((keepProposal && state.proposed) || state.settings),
    welcome: {},
    menu: clone(state.menu.items),
  }
  const proposal = data.proposal
  if (keepProposal && proposal && name === data.product) {
    if (proposal.welcome) work[name].welcome = { ...proposal.welcome }
    if (proposal.menuOps) work[name].menu = applyMenuOps(work[name].menu, proposal.menuOps)
  }
}

/** The edited menu, as `patch-menu` ops on the layer's top-level items. */
const menuOps = (name) => {
  const before = data.products[name].menu.items
  const after = work[name].menu
  const lang = data.products[name].defaultLanguage
  const ops = []
  const kept = new Set(after.map((item) => item.id))
  for (const item of before) if (!kept.has(item.id)) ops.push({ op: "remove", id: item.id })
  const known = new Map(before.map((item) => [item.id, item]))
  after.forEach((item, index) => {
    const old = known.get(item.id)
    if (!old) {
      ops.push({
        op: "add",
        item: {
          id: item.id,
          type: "section",
          key: { [lang]: labelOf(item.key, lang), default: labelOf(item.key, lang) },
          child_properties: [],
          ...(item.iconMode ? { iconMode: item.iconMode } : {}),
          ...(item.icon ? { icon: item.icon, iconPrefix: item.iconPrefix ?? "far" } : {}),
          ...(item.iconText ? { iconText: item.iconText } : {}),
          ...(item.logo ? { logo: item.logo } : {}),
        },
        parentId: null,
        index,
      })
      return
    }
    const patch = {}
    if (labelOf(old.key, lang) !== labelOf(item.key, lang)) {
      patch.key = {
        ...(typeof old.key === "object" && old.key ? old.key : {}),
        [lang]: labelOf(item.key, lang),
        default: labelOf(item.key, lang),
      }
    }
    for (const field of ["iconMode", "icon", "iconPrefix", "iconText"])
      if ((old[field] ?? null) !== (item[field] ?? null) && item[field] != null)
        patch[field] = item[field]
    // A picture may also be taken away.
    if ((old.logo ?? null) !== (item.logo ?? null)) patch.logo = item.logo ?? null
    if (Object.keys(patch).length) ops.push({ op: "update", id: item.id, patch })
  })
  // Order last: the final position of every top-level item that moved.
  const order = before.filter((item) => kept.has(item.id)).map((item) => item.id)
  const added = after.filter((item) => !known.has(item.id)).map((item) => item.id)
  const current = [...order, ...added]
  after.forEach((item, index) => {
    if (current[index] !== item.id) {
      ops.push({ op: "move", id: item.id, parentId: null, index })
      current.splice(current.indexOf(item.id), 1)
      current.splice(index, 0, item.id)
    }
  })
  return ops
}

/** A proposal's ops applied to a top-level menu, for the preview. */
const applyMenuOps = (items, ops) => {
  let list = clone(items)
  for (const op of ops ?? []) {
    if (op.op === "remove") list = list.filter((item) => item.id !== op.id)
    else if (op.op === "update")
      list = list.map((item) => (item.id === op.id ? { ...item, ...op.patch } : item))
    else if (op.op === "add" && !op.parentId) {
      const item = { ...op.item, children: 0 }
      list.splice(op.index ?? list.length, 0, item)
    } else if (op.op === "move" && !op.parentId) {
      const at = list.findIndex((item) => item.id === op.id)
      if (at >= 0) list.splice(op.index, 0, ...list.splice(at, 1))
    }
  }
  return list
}

const welcomeChanges = (name) => {
  const state = data.products[name]
  const changes = {}
  for (const [lang, text] of Object.entries(work[name].welcome)) {
    if ((welcomeOf(state.welcome, lang, state.defaultLanguage) ?? "") !== text) changes[lang] = text
  }
  return changes
}

const pending = (name) => {
  const paths = changedPaths(baselineOf(name), work[name].settings)
  return {
    paths,
    welcome: welcomeChanges(name),
    ops: menuOps(name),
    count: paths.length + Object.keys(welcomeChanges(name)).length + menuOps(name).length,
  }
}

const shownSettings = () =>
  version === "live" ? data.products[product].liveSettings : work[product].settings

// ── Editing ──────────────────────────────────────────────────────────────────
/** One edit of the product shown, with the portal's rules; with applyAll, the other takes it too. */
const edit = (path, value) => {
  const result = applySettingsPatch(work[product].settings, patchOf(path, value))
  status = result.errors.length
    ? { text: result.errors.join(" · "), error: true }
    : { text: "", error: false }
  if (!result.changed.length) {
    render()
    return
  }
  work[product].settings = result.settings
  if (applyAll) {
    const other = product === "totem" ? "directory" : "totem"
    work[other].settings = applyChangesToOther(
      work[other].settings,
      result.settings,
      result.changed
    )
  }
  render()
}

// ── Panel ────────────────────────────────────────────────────────────────────
const changedSet = () => new Set(changedPaths(baselineOf(product), work[product].settings))
const isChanged = (path) => {
  for (const changed of changedSet())
    if (changed === path || changed.startsWith(`${path}.`)) return true
  return false
}

/** A number's range: by its path, or with the role or family as `*` (`typography.roles.*.size`). */
const limitOf = (path) => {
  const ranges = APPEARANCE_LIMITS.ranges
  if (ranges[path]) return ranges[path]
  const keys = path.split(".")
  if (keys.length === 4) return ranges[[keys[0], keys[1], "*", keys[3]].join(".")] ?? {}
  return {}
}

const numberField = (label, path, hint) => {
  const settings = shownSettings()
  const range = limitOf(path)
  const input = el("input", {
    type: "number",
    min: range.min,
    max: range.max,
    step: range.step ?? 1,
    value: getPath(settings, path),
    disabled: version === "live",
    onchange: (event) => edit(path, Number(event.target.value)),
  })
  return el(
    "div",
    { class: `field${isChanged(path) ? " changed" : ""}` },
    el("label", {}, label),
    input,
    hint ? el("div", { class: "hint" }, hint) : null
  )
}

const choiceField = (label, path, options, render = (value, text) => text) => {
  const current = getPath(shownSettings(), path)
  return el(
    "div",
    { class: `field${isChanged(path) ? " changed" : ""}` },
    el("label", {}, label),
    el("span"),
    el(
      "div",
      { class: "choices" },
      Object.entries(options).map(([value, text]) =>
        el(
          "button",
          {
            type: "button",
            "aria-pressed": String(current === value),
            disabled: version === "live",
            onclick: () => edit(path, value),
            title: text,
          },
          render(value, text)
        )
      )
    )
  )
}

const colorField = (label, path, hint, { nullable = false } = {}) => {
  const value = getPath(shownSettings(), path)
  const live = version === "live"
  const text = el("input", {
    type: "text",
    value: value ?? "",
    placeholder: nullable ? "—" : "#RRGGBB",
    disabled: live || (nullable && value == null),
    onchange: (event) => edit(path, event.target.value.trim()),
  })
  const picker = el("input", {
    type: "color",
    value: /^#[0-9a-f]{6}$/i.test(value ?? "") ? value : "#000000",
    disabled: live || (nullable && value == null),
    onchange: (event) => edit(path, event.target.value.toUpperCase()),
  })
  const toggle = nullable
    ? el("input", {
        type: "checkbox",
        checked: value != null,
        disabled: live,
        title: W.familyColor,
        onchange: (event) => edit(path, event.target.checked ? shownSettings().colors.icons : null),
      })
    : null
  return el(
    "div",
    { class: `field${isChanged(path) ? " changed" : ""}` },
    el("label", {}, label),
    el("span", { class: "color" }, toggle, picker, text),
    hint ? el("div", { class: "hint" }, hint) : null
  )
}

const checkField = (label, path) =>
  el(
    "label",
    { class: `field${isChanged(path) ? " changed" : ""}` },
    el("span", {}, label),
    el("input", {
      type: "checkbox",
      checked: Boolean(getPath(shownSettings(), path)),
      disabled: version === "live",
      onchange: (event) => edit(path, event.target.checked),
    })
  )

const group = (title, ...children) => el("div", { class: "group" }, el("h3", {}, title), children)

const notAppliedNote = (name) =>
  NOT_APPLIED[product].includes(name) ? el("p", { class: "note warn" }, W.notApplied) : null

// ── Files ────────────────────────────────────────────────────────────────────
// Files the person picks are checked here as MapVX's upload checks them and drawn from data URLs;
// saving hands them to the plugin (appearance_file_stash), so the message names them, and Claude
// uploads them through the connector before writing the drafts.
const toBase64 = (bytes) => {
  let binary = ""
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCodePoint(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** The files the person picks for `kind`, read and checked; the refused ones go to the status. */
const pickFiles = (kind, multiple = false) =>
  new Promise((done) => {
    const input = el("input", { type: "file", accept: ASSET_ACCEPT[kind], multiple, hidden: true })
    const finish = (files) => {
      input.remove()
      done(files)
    }
    input.addEventListener("cancel", () => finish([]))
    input.addEventListener("change", async () => {
      const read = []
      const problems = []
      for (const file of input.files ?? []) {
        const bytes = new Uint8Array(await file.arrayBuffer())
        const inspection = inspectAsset(kind, bytes)
        if (!inspection.ok) {
          problems.push(W.fileProblem(file.name, problemText(kind, inspection)))
          continue
        }
        read.push({
          name: file.name,
          size: bytes.length,
          format: inspection.format,
          src: `data:${inspection.contentType.split(";")[0]};base64,${toBase64(bytes)}`,
        })
      }
      status = problems.length
        ? { text: problems.join(" · "), error: true }
        : { text: "", error: false }
      finish(read)
    })
    document.body.append(input)
    input.click()
  })

/** Why a file was refused, in the widget's language (the server's words in English). */
const problemText = (kind, inspection) => {
  const say = W.problems?.[inspection.problem]
  if (!say) return describeAssetProblem(kind, inspection)
  if (inspection.problem === "too_large")
    return say(Math.round((inspection.maxBytes ?? 0) / 1024), kind)
  if (inspection.problem === "unsupported_type")
    return say((inspection.accepted ?? []).map((format) => format.toUpperCase()).join(", "))
  if (inspection.problem === "unsafe_svg") return say(inspection.rule)
  return say()
}

const fileButton = (text, onclick) =>
  el("button", { type: "button", class: "file", disabled: version === "live", onclick }, text)

/** Icon files picked but not assigned yet, per product and family: the lists offer them. */
const iconPool = {}

const pinUpload = (settings) =>
  el(
    "div",
    { class: "row files" },
    fileButton(W.uploadPin, async () => {
      const [file] = await pickFiles("pin")
      if (!file) return render()
      edit("icons.customPin", { name: file.name.replace(/\.[a-z0-9]+$/i, ""), src: file.src })
    }),
    settings.icons.customPin ? fileButton(W.removePin, () => edit("icons.customPin", null)) : null
  )

/** A family's replaced icons: upload (matched by file name, as the portal does) and assign. */
const familyEditor = (family, settings) => {
  const definition = ICON_FAMILIES.find((item) => item.id === family)
  if (!definition) return null
  const key = `${product}/${family}`
  const current = settings.icons.customFamilies?.[family] ?? { files: [], assignments: {} }
  const files = [
    ...current.files,
    ...(iconPool[key] ?? []).filter((file) => !current.files.some((kept) => kept.id === file.id)),
  ]
  const write = (all, assignments) => {
    const used = new Set(Object.values(assignments))
    if (used.size === 0) return edit(`icons.customFamilies.${family}`, null)
    edit(`icons.customFamilies.${family}`, {
      files: all.filter((file) => used.has(file.id)),
      assignments,
    })
  }
  const replaced = Object.keys(current.assignments).length
  return [
    el(
      "div",
      { class: "row files" },
      fileButton(W.replaceIcons, async () => {
        const picked = await pickFiles("icon", true)
        if (!picked.length) return render()
        const stamp = Date.now().toString(36)
        const added = picked.map((file, index) => ({
          id: `f${stamp}${index}`,
          name: file.name,
          size: file.size,
          format: iconFormatOfAsset(file.format),
          src: file.src,
        }))
        iconPool[key] = [...(iconPool[key] ?? []), ...added]
        const assignments = matchIconFiles(added, definition.icons, current.assignments)
        const matched = new Set(Object.values(assignments))
        const unmatched = added.filter((file) => !matched.has(file.id)).length
        write([...files, ...added], assignments)
        if (unmatched) {
          status = { text: W.noMatch(unmatched), error: false }
          render()
        }
      }),
      replaced
        ? fileButton(W.removeIcons, () => {
            iconPool[key] = []
            edit(`icons.customFamilies.${family}`, null)
          })
        : null
    ),
    files.length
      ? el(
          "details",
          { class: "assign", open: true },
          el("summary", {}, W.iconsReplaced(replaced, definition.icons.length)),
          definition.icons.map((item) =>
            el(
              "div",
              { class: `field${current.assignments[item.id] ? " changed" : ""}` },
              el("label", {}, item.label),
              el(
                "select",
                {
                  disabled: version === "live",
                  onchange: (event) => {
                    const assignments = { ...current.assignments }
                    if (event.target.value) assignments[item.id] = event.target.value
                    else delete assignments[item.id]
                    write(files, assignments)
                  },
                },
                el("option", { value: "" }, W.mapvxIcon),
                files.map((file) =>
                  el(
                    "option",
                    { value: file.id, selected: current.assignments[item.id] === file.id },
                    file.name
                  )
                )
              )
            )
          )
        )
      : null,
  ]
}

/** The uploaded family: one weight per file, by its name; a later file of a weight wins. */
const fontUpload = (settings) => {
  const custom = settings.typography.customFont
  return [
    el(
      "div",
      { class: "row files" },
      fileButton(W.uploadFont, async () => {
        const picked = await pickFiles("font", true)
        if (!picked.length) return render()
        const byWeight = new Map()
        for (const file of picked) {
          const weight = fontWeightFromName(file.name)
          byWeight.set(weight, {
            name: file.name,
            size: file.size,
            weight,
            format: fontFormatOfAsset(file.format),
            src: file.src,
          })
        }
        const files = [...byWeight.values()].sort((a, b) => a.weight - b.weight)
        edit("typography.customFont", {
          family: fontFamilyFromName(files[0].name) ?? W.customFont,
          files,
        })
      }),
      custom ? fileButton(W.removeFont, () => edit("typography.customFont", null)) : null
    ),
    custom
      ? el(
          "p",
          { class: "note" },
          W.fontFiles(custom.family, custom.files.map((file) => file.weight).join(", "))
        )
      : null,
  ]
}

/** The text of a data URL's bytes as base64, whichever way the URL carries them. */
const dataUrlBase64 = (src) => {
  const comma = src.indexOf(",")
  const header = src.slice(0, comma)
  const payload = src.slice(comma + 1)
  return header.endsWith(";base64")
    ? payload
    : toBase64(new TextEncoder().encode(decodeURIComponent(payload)))
}

/** Hands every file an input carries inline to the plugin; the input then names them (file://). */
const handOverFiles = async (input) => {
  const handed = new Map()
  const handOver = async (kind, src, name) => {
    if (typeof src !== "string" || !src.startsWith("data:")) return src
    if (handed.has(src)) return handed.get(src)
    const result = await app.callServerTool({
      name: "appearance_file_stash",
      arguments: { kind, name: name || kind, data: dataUrlBase64(src) },
    })
    if (result?.isError)
      throw new Error(result.content?.find((item) => item.type === "text")?.text ?? "refused")
    const ref = result?.structuredContent?.ref
    if (!ref) throw new Error("the plugin did not keep the file")
    handed.set(src, ref)
    return ref
  }
  const copy = clone(input)
  const icons = copy.settings?.icons
  if (icons?.customPin?.src)
    icons.customPin.src = await handOver("pin", icons.customPin.src, `${icons.customPin.name}.svg`)
  for (const family of Object.values(icons?.customFamilies ?? {}))
    for (const file of family?.files ?? []) file.src = await handOver("icon", file.src, file.name)
  for (const file of copy.settings?.typography?.customFont?.files ?? [])
    file.src = await handOver("font", file.src, file.name)
  for (const op of copy.menuOps ?? []) {
    const holder = op.op === "add" ? op.item : op.op === "update" ? op.patch : null
    if (holder?.logo) holder.logo = await handOver("category", holder.logo, holder.id ?? op.id)
  }
  return copy
}

const panels = {
  colors: () =>
    group(
      W.tabs.colors,
      ...["primary", "secondary", "icons"].map((key) =>
        colorField(W.colors[key][0], `colors.${key}`, W.colors[key][1])
      )
    ),

  directory: () => {
    const state = data.products[product]
    const lang = state.defaultLanguage
    const items = work[product].menu
    const live = version === "live"
    const welcome = el(
      "div",
      { class: "group" },
      el("h3", {}, W.welcome),
      languagesOf(product).map((code) => {
        const current = work[product].welcome[code] ?? welcomeOf(state.welcome, code, lang) ?? ""
        return el(
          "div",
          { class: `field${welcomeChanges(product)[code] !== undefined ? " changed" : ""}` },
          el("label", {}, code.toUpperCase()),
          el("span"),
          el("input", {
            type: "text",
            maxlength: 48,
            value: current,
            disabled: live,
            onchange: (event) => {
              work[product].welcome[code] = event.target.value
              render()
            },
          })
        )
      })
    )
    const original = new Map(state.menu.items.map((item) => [item.id, item]))
    const move = (index, by) => {
      const target = index + by
      if (target < 0 || target >= items.length) return
      items.splice(target, 0, ...items.splice(index, 1))
      render()
    }
    const categories = el(
      "div",
      { class: "group" },
      el("h3", {}, W.categories),
      el("p", { class: "note" }, W.categoriesNote),
      items.map((item, index) => {
        const old = original.get(item.id)
        const changed = !old || JSON.stringify(old) !== JSON.stringify(item)
        const mode = item.iconMode ?? "default"
        return el(
          "div",
          { class: `menu-item${changed ? " changed" : ""}` },
          el("input", {
            type: "text",
            maxlength: 80,
            value: labelOf(item.key, lang),
            disabled: live,
            onchange: (event) => {
              const name = event.target.value.trim()
              if (!name) return render()
              item.key = {
                ...(typeof item.key === "object" && item.key ? item.key : {}),
                [lang]: name,
                default: name,
              }
              render()
            },
          }),
          el(
            "div",
            { class: "tools" },
            el(
              "button",
              {
                type: "button",
                disabled: live || index === 0,
                onclick: () => move(index, -1),
                title: "↑",
              },
              "↑"
            ),
            el(
              "button",
              {
                type: "button",
                disabled: live || index === items.length - 1,
                onclick: () => move(index, 1),
                title: "↓",
              },
              "↓"
            ),
            el(
              "button",
              {
                type: "button",
                disabled: live,
                title: W.remove,
                onclick: () => {
                  items.splice(index, 1)
                  render()
                },
              },
              "✕"
            )
          ),
          el(
            "div",
            { class: "row" },
            el(
              "button",
              {
                type: "button",
                class: "file",
                disabled: live,
                onclick: async () => {
                  const [file] = await pickFiles("category")
                  if (file) {
                    item.logo = file.src
                    item.iconMode = file.format === "svg" ? "svg" : "image"
                  }
                  render()
                },
              },
              W.tileImage
            ),
            item.logo && ["svg", "image"].includes(mode)
              ? el(
                  "button",
                  {
                    type: "button",
                    class: "file",
                    disabled: live,
                    onclick: () => {
                      item.logo = null
                      item.iconMode = "default"
                      render()
                    },
                  },
                  W.removeImage
                )
              : null,
            el(
              "select",
              {
                disabled: live,
                onchange: (event) => {
                  item.iconMode = event.target.value
                  if (item.iconMode === "system" && !item.icon) {
                    item.icon = SYSTEM_GLYPHS[0]
                    item.iconPrefix = "far"
                  }
                  render()
                },
              },
              Object.entries(W.iconMode)
                // svg and image need an uploaded file: offer them only to an item that has one.
                .filter(([value]) => !["svg", "image"].includes(value) || item.logo)
                .map(([value, text]) => el("option", { value, selected: value === mode }, text))
            ),
            mode === "system"
              ? el(
                  "div",
                  { class: "choices" },
                  SYSTEM_GLYPHS.map((glyph) =>
                    el(
                      "button",
                      {
                        type: "button",
                        "aria-pressed": String(item.icon === glyph),
                        disabled: live,
                        title: glyph,
                        onclick: () => {
                          item.icon = glyph
                          item.iconPrefix = "far"
                          render()
                        },
                      },
                      icon(glyph, "far")
                    )
                  )
                )
              : null,
            mode === "text"
              ? el("input", {
                  type: "text",
                  value: item.iconText ?? "",
                  placeholder: W.iconText,
                  disabled: live,
                  onchange: (event) => {
                    item.iconText = Array.from(event.target.value).slice(0, 4).join("")
                    render()
                  },
                })
              : null
          )
        )
      }),
      el(
        "button",
        {
          type: "button",
          class: "small",
          disabled: live,
          onclick: () => {
            const id = `mi_${Math.random().toString(36).slice(2, 10)}`
            items.push({
              id,
              type: "section",
              key: { [lang]: W.newCategory, default: W.newCategory },
              children: 0,
            })
            render()
          },
        },
        `+ ${W.addCategory}`
      )
    )
    return [choiceField(W.tileStyle[0], "directory.tileStyle", W.tileStyle[1]), welcome, categories]
  },

  layout: () => {
    const spotOptions = Object.fromEntries(
      APPEARANCE_LIMITS.choices.mapSpot.map((spot) => [spot, W.spots[spot] ?? spot])
    )
    return [
      notAppliedNote("layout"),
      group(
        W.grid,
        ...[
          "columns",
          "rows",
          "horizontalGap",
          "verticalGap",
          "cornerRadius",
          "borderWidth",
          "innerSpacing",
        ].map((key) => numberField(W.layout[key], `layout.${key}`))
      ),
      group(
        W.mapControls,
        choiceField(W.floorSelector, "layout.mapControls.floorSelector.spot", spotOptions),
        choiceField("", "layout.mapControls.floorSelector.orientation", W.orientation),
        choiceField(W.mapButtons, "layout.mapControls.mapButtons.spot", spotOptions)
      ),
    ]
  },

  icons: () => {
    const settings = shownSettings()
    const shapes = Object.fromEntries(
      APPEARANCE_LIMITS.choices.pinShape
        .filter((shape) => shape !== "custom" || settings.icons.customPin)
        .map((shape) => [shape, shape])
    )
    return [
      notAppliedNote("icons"),
      choiceField(W.iconSource[0], "icons.mapIconSource", W.iconSource[1]),
      choiceField(W.labelPlacement[0], "icons.labelPlacement", W.labelPlacement[1]),
      group(
        W.filter[0],
        ...Object.entries(W.filter[1]).map(([key, text]) => checkField(text, `icons.filter.${key}`))
      ),
      choiceField(W.pinShape, "icons.pinShape", shapes, (shape) => shapePreview(shape, settings)),
      pinUpload(settings),
      group(
        W.pinShape,
        ...Object.entries(W.pin).map(([key, text]) => numberField(text, `icons.${key}`))
      ),
      ...Object.entries(W.families).map(([family, text]) =>
        group(
          text,
          numberField(W.familySize, `icons.familyStyles.${family}.size`),
          colorField(W.familyColor, `icons.familyStyles.${family}.color`, null, { nullable: true }),
          ...(familyEditor(family, settings) ?? [])
        )
      ),
    ]
  },

  typography: () => {
    const settings = shownSettings()
    const custom = settings.typography.customFont?.family
    const fonts = Object.fromEntries(
      [...GOOGLE_FONTS.map((font) => font.name), ...(custom ? [custom] : [])].map((font) => [
        font,
        font,
      ])
    )
    const weights = availableFontWeights(settings.typography)
    return [
      el(
        "div",
        { class: `field${isChanged("typography.font") ? " changed" : ""}` },
        el("label", {}, W.font),
        el(
          "select",
          {
            disabled: version === "live",
            onchange: (event) => edit("typography.font", event.target.value),
          },
          Object.keys(fonts).map((font) =>
            el(
              "option",
              { value: font, selected: font === settings.typography.font },
              font === custom ? `${font} (${W.customFont})` : font
            )
          )
        )
      ),
      ...fontUpload(settings),
      ...Object.entries(W.roles).map(([role, text]) =>
        group(
          text,
          el(
            "div",
            { class: `field${isChanged(`typography.roles.${role}.weight`) ? " changed" : ""}` },
            el("label", {}, W.role.weight),
            el(
              "select",
              {
                disabled: version === "live",
                onchange: (event) =>
                  edit(`typography.roles.${role}.weight`, Number(event.target.value)),
              },
              weights.map((weight) =>
                el(
                  "option",
                  { value: weight, selected: weight === settings.typography.roles[role].weight },
                  weight
                )
              )
            )
          ),
          numberField(W.role.size, `typography.roles.${role}.size`),
          numberField(W.role.lineHeight, `typography.roles.${role}.lineHeight`),
          numberField(W.role.tracking, `typography.roles.${role}.tracking`),
          choiceField(W.role.textCase, `typography.roles.${role}.textCase`, W.cases)
        )
      ),
    ]
  },
}

const renderPanel = () => {
  const counts = {
    colors: "colors",
    directory: "directory",
    layout: "layout",
    icons: "icons",
    typography: "typography",
  }
  const changed = [...changedSet()]
  $("tabs").replaceChildren(
    ...Object.entries(W.tabs).map(([key, text]) => {
      const dirty =
        changed.some((path) => path.startsWith(`${counts[key]}.`)) ||
        (key === "directory" &&
          (Object.keys(welcomeChanges(product)).length > 0 || menuOps(product).length > 0))
      return el(
        "button",
        {
          type: "button",
          role: "tab",
          "aria-selected": String(tab === key),
          onclick: () => {
            tab = key
            render()
          },
        },
        text,
        dirty ? el("span", { class: "dot" }) : null
      )
    })
  )
  const fields = $("fields")
  const scroll = fields.scrollTop
  fields.replaceChildren(
    ...[
      version === "live" ? el("p", { class: "note" }, W.liveReadOnly) : null,
      data.proposal && version === "draft" && data.product === product
        ? el("p", { class: "note" }, W.proposal)
        : null,
      panels[tab](),
    ]
      .flat()
      .filter(Boolean)
  )
  fields.scrollTop = scroll

  const state = data.products[product]
  const total = pending(product).count + (applyAll ? 0 : 0)
  const facts = [
    `${W.themeFrom}: ${W.from[state.themeFrom] ?? state.themeFrom ?? W.from.default}`,
    state.unpublished ? W.unpublished : W.published,
    state.overridden ? W.overridden : null,
    total ? W.changes(total) : null,
  ].filter(Boolean)
  $("status").className = `status${status.error ? " error" : ""}`
  $("status").textContent = status.text || facts.join(" · ")
  $("apply-all").checked = applyAll
  $("apply-all-label").textContent = W.applyAll
  $("discard").textContent = W.discard
  $("save").textContent = W.save
  const any = PRODUCTS.some((name) => pending(name).count > 0)
  $("discard").disabled = !any
  $("save").disabled = !any || version === "live"
}

// ── Preview ──────────────────────────────────────────────────────────────────
const loadedFonts = new Set()
/** The font of the settings shown: a Google stylesheet, or the custom files the result embedded. */
const fontFamily = (typography) => {
  const custom = typography.customFont
  if (custom && typography.font === custom.family) {
    const family = `MVX ${custom.family}`
    for (const file of custom.files ?? []) {
      const key = `${family}/${file.weight}/${file.src}`
      const dataUrl = assetUrl(file.src)
      if (loadedFonts.has(key) || !dataUrl) continue
      loadedFonts.add(key)
      try {
        const face = new FontFace(family, fromBase64(dataUrl.split(",")[1]).buffer, {
          weight: String(file.weight ?? 400),
        })
        document.fonts.add(face)
        face.load().catch(() => undefined)
      } catch {
        // A file the browser cannot read leaves the fallback font.
      }
    }
    return `'${family}', 'Open Sans', sans-serif`
  }
  const url = googleFontStylesheet(typography.font)
  if (url && !loadedFonts.has(url)) {
    loadedFonts.add(url)
    document.head.append(el("link", { rel: "stylesheet", href: url }))
  }
  return `'${typography.font}', sans-serif`
}

const screenVars = (settings) => {
  const { colors, layout, icons, typography } = settings
  const unit = (value) => `calc(${value} * var(--u))`
  const vars = {
    "--k-primary": colors.primary,
    "--k-secondary": colors.secondary,
    "--k-icons": colors.icons,
    "--k-columns": layout.columns,
    "--k-rows": layout.rows,
    "--k-gap-x": unit(layout.horizontalGap),
    "--k-gap-y": unit(layout.verticalGap),
    "--k-radius": unit(layout.cornerRadius),
    "--k-border": unit(layout.borderWidth),
    "--k-padding": unit(layout.innerSpacing),
    "--k-category-size": icons.familyStyles.categories.size,
    "--k-category-color": icons.familyStyles.categories.color ?? colors.icons,
    "--type-font": fontFamily(typography),
  }
  for (const [role, value] of Object.entries(typography.roles)) {
    vars[`--type-${role}-size`] = value.size
    vars[`--type-${role}-weight`] = value.weight
    vars[`--type-${role}-line-height`] = value.lineHeight
    vars[`--type-${role}-tracking`] = `${value.tracking / 100}em`
    vars[`--type-${role}-case`] = value.textCase
  }
  return vars
}

/** One pin, as the portal's appearance-pin draws it (viewBox 0 0 24 28). */
const pinElement = (store, settings, selected) => {
  const { icons, colors } = settings
  const unit = (value) => `calc(${value} * var(--u))`
  const shape = pinShape(icons.pinShape)
  const element = el("div", { class: "kpin", "data-label": icons.labelPlacement })
  const body = el("div", { class: "pin-body" })
  body.style.width = unit(icons.pinSize)
  body.style.height = unit((icons.pinSize * 28) / 24)
  const fill = selected ? colors.secondary : colors.icons
  if (icons.filter.outline) {
    if (icons.pinShape === "custom" && icons.customPin) {
      const src = assetUrl(icons.customPin.src)
      if (src) body.append(el("img", { src, alt: "", style: "width:100%;height:100%" }))
    } else {
      const shapeSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
      shapeSvg.setAttribute("class", "shape")
      shapeSvg.setAttribute("viewBox", shape.viewBox ?? "0 0 24 28")
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path")
      path.setAttribute("d", shape.path)
      path.setAttribute("fill", fill)
      shapeSvg.append(path)
      body.append(shapeSvg)
    }
  }
  if (icons.filter.icons) {
    const image = pinImageOf(store, settings)
    const src = image ? assetUrl(image.src) : null
    const glyph = el("div", { class: "glyph" })
    glyph.style.left = "50%"
    glyph.style.top = `calc(${((shape.bodyY ?? 12) / 28) * 100}% - ${unit(icons.pinOffset - 3)})`
    if (src && image.kind === "logo") {
      // A store's logo fills the pin's body.
      const side = Math.max(icons.pinSize - 2 * icons.pinPadding, 2)
      glyph.style.width = unit(side)
      glyph.style.height = unit(side)
      glyph.append(el("img", { src, alt: "" }))
    } else {
      const side = Math.max(icons.pinSize - 2 * icons.pinPadding, 2) * 0.7
      glyph.style.width = unit(side)
      glyph.style.height = unit(side)
      if (src) glyph.append(el("img", { src, alt: "" }))
      else {
        const svgNode = icon(store.icon?.[1] ?? "store", store.icon?.[0])
        if (!icons.filter.outline) svgNode.style.fill = fill
        glyph.append(svgNode)
      }
    }
    body.append(glyph)
  }
  element.append(body)
  if (icons.filter.names) element.append(el("span", { class: "pin-label" }, store.name))
  return element
}

let map = null
let mapFor = null
let markers = []
let selectedStore = null

const drawMap = async (container) => {
  const snapshot = data.inlineMap
  if (!snapshot?.style) {
    // The viewer explains why in English: keep that as a tooltip so the message stays in the
    // widget's language.
    container.replaceChildren(el("div", { class: "no-map", title: data.mapProblem }, W.noMap))
    return
  }
  if (mapFor === snapshot && map) return
  mapFor = snapshot
  setInlineData({ glyphs: snapshot.glyphs, plan: null })
  const images = await decodeImages(snapshot.images ?? [])
  const { style } = buildStyle(snapshot)
  const mapNode = el("div", { class: "map" })
  container.replaceChildren(mapNode)
  map?.remove()
  const bounds = new LngLatBounds()
  for (const store of data.stores) bounds.extend([store.position.lng, store.position.lat])
  bounds.extend([data.center.lng, data.center.lat])
  map = new MapLibreMap({
    container: mapNode,
    style,
    bounds: bounds.isEmpty() ? undefined : bounds,
    fitBoundsOptions: { padding: 40, maxZoom: 19.5 },
    center: bounds.isEmpty() ? [data.center.lng, data.center.lat] : undefined,
    zoom: bounds.isEmpty() ? (snapshot.camera?.zoom ?? 18) : undefined,
    bearing: snapshot.camera?.bearing ?? 0,
    maxPitch: 0,
    attributionControl: false,
    dragRotate: false,
  })
  map.on("styleimagemissing", (event) => {
    const image = images.get(event.id)
    if (image && !map.hasImage(event.id)) map.addImage(event.id, image.bitmap, image.options)
  })
  new ResizeObserver(() => map?.resize()).observe(mapNode)
}

const drawPins = (settings) => {
  for (const marker of markers) marker.remove()
  markers = []
  const area = $("device").querySelector(".map-area")
  area?.querySelectorAll(".sample-pin").forEach((node) => node.remove())
  if (!map || data.stores.length === 0) {
    // No store to pin: the portal's sample pins, at a share of the map area.
    for (const sample of SAMPLE_PIN_STORES) {
      const element = pinElement({ ...sample, icon: ["fas", "store"] }, settings, false)
      element.classList.add("sample-pin")
      element.style.position = "absolute"
      element.style.left = `${sample.x}%`
      element.style.top = `${sample.y}%`
      element.style.transform = "translate(-50%, -100%)"
      element.style.zIndex = "1"
      area?.append(element)
    }
    return
  }
  for (const store of data.stores) {
    const element = pinElement(store, settings, store.id === selectedStore)
    element.addEventListener("click", (event) => {
      event.stopPropagation()
      selectedStore = selectedStore === store.id ? null : store.id
      drawPins(shownSettings())
    })
    markers.push(
      new Marker({ element, anchor: "bottom" })
        .setLngLat([store.position.lng, store.position.lat])
        .addTo(map)
    )
  }
}

const floorsControl = (settings) => {
  const floors = data.inlineMap?.floors ?? [{ key: data.floor.key, name: data.floor.name }]
  const orientation = settings.layout.mapControls.floorSelector.orientation
  return el(
    "div",
    { class: `floors${orientation === "horizontal" ? " horizontal" : ""}` },
    floors
      .slice(0, 7)
      .map((floor) =>
        el("span", { class: floor.key === data.floor.key ? "active" : "" }, shortFloor(floor.name))
      )
  )
}
const shortFloor = (name) => {
  const text = String(name ?? "")
  const number = /-?\d+/.exec(text)?.[0]
  if (number) return number
  return text.length <= 3 ? text : text.slice(0, 2).toUpperCase()
}

const controls = (settings) => {
  const { floorSelector, mapButtons } = settings.layout.mapControls
  const buttons = el(
    "div",
    { class: "buttons" },
    el("span", { class: "north" }, "N"),
    el("span", {}, icon("location-crosshairs")),
    el("span", {}, icon("plus")),
    el("span", {}, icon("minus"))
  )
  // Both in one spot: side by side, as the portal draws them.
  if (floorSelector.spot === mapButtons.spot)
    return [
      el(
        "div",
        { class: "spot", "data-spot": floorSelector.spot },
        floorsControl(settings),
        buttons
      ),
    ]
  return [
    el("div", { class: "spot", "data-spot": floorSelector.spot }, floorsControl(settings)),
    el("div", { class: "spot", "data-spot": mapButtons.spot }, buttons),
  ]
}

const tileNode = (tile) => {
  const kind = tile.kind ?? "glyph"
  const name = el("span", { class: "name" }, tile.name ?? tile.label ?? "")
  const src = tile.src ? assetUrl(tile.src) : null
  if (kind === "photo" && src)
    return el("div", { class: "tile photo" }, el("img", { src, alt: "" }), name)
  if ((kind === "svg" || kind === "image" || kind === "photo") && src)
    return el("div", { class: "tile" }, el("img", { src, alt: "" }), name)
  if (kind === "text")
    return el("div", { class: "tile" }, el("span", { class: "text-icon" }, tile.text ?? ""), name)
  if (kind === "name") return el("div", { class: "tile" }, name)
  if (kind === "more")
    return el(
      "div",
      { class: "tile" },
      icon(tile.icon?.[1] ?? "ellipsis", tile.icon?.[0]),
      el("span", { class: "name" }, tile.name || W.more)
    )
  return el("div", { class: "tile" }, icon(tile.icon?.[1] ?? "store", tile.icon?.[0]), name)
}

const tilesOf = (settings) => {
  const state = data.products[product]
  const items = version === "live" ? state.menu.items : work[product].menu
  const lang = W === WORDS.es ? "es" : "en"
  return items.length
    ? directoryTiles(items, settings, state.defaultLanguage, {
        defaultLanguage: state.defaultLanguage,
        hasIcon,
      })
    : sampleTiles(settings, lang)
}

const renderPreview = () => {
  const settings = shownSettings()
  const device = $("device")
  device.dataset.variant = variant
  let screen = device.querySelector(".screen")
  if (!screen) {
    screen = el(
      "div",
      { class: "screen" },
      el(
        "div",
        { class: "map-area" },
        el("div", { class: "map-holder", style: "position:absolute;inset:0" }),
        el("div", { class: "here" }),
        el("div", { class: "controls" })
      ),
      el("div", { class: "home" }, el("div", { class: "rail" }), el("div", { class: "content" }))
    )
    device.replaceChildren(screen)
  }
  for (const [name, value] of Object.entries(screenVars(settings)))
    screen.style.setProperty(name, String(value))

  const holder = screen.querySelector(".map-holder")
  drawMap(holder).then(() => drawPins(settings))
  screen
    .querySelector(".here")
    .replaceChildren(
      el("div", { class: "mark" }, icon("person-walking")),
      el("div", { class: "tip" }),
      el("div", { class: "label" }, W.here)
    )
  screen.querySelector(".controls").replaceChildren(...controls(settings))

  screen
    .querySelector(".rail")
    .replaceChildren(
      el("button", { type: "button" }, icon("magnifying-glass"), W.searchShort),
      el("button", { type: "button" }, icon("language")),
      el("button", { type: "button" }, icon("universal-access")),
      el("div", { class: "spacer" }),
      el("button", { type: "button", class: "active" }, icon("house"), W.homeShort)
    )
  const state = data.products[product]
  const lang = state.defaultLanguage
  const welcomeText =
    (version === "live" ? null : work[product].welcome[lang]) ??
    welcomeOf(version === "live" ? state.liveWelcome : state.welcome, lang, lang) ??
    W.welcomeFallback
  const grid = el(
    "div",
    { class: "grid" },
    tilesOf(settings).map((tile) => tileNode(tile))
  )
  screen
    .querySelector(".content")
    .replaceChildren(
      el("div", { class: "welcome" }, el("div", { class: "logo" }), el("h2", {}, welcomeText)),
      el("div", { class: "search" }, icon("magnifying-glass"), W.search),
      grid
    )
  $("legend").textContent = W.legend(size ?? "")
}

/** The pin shapes as buttons draw them: the shape in the icons color. */
const shapePreview = (shape, settings) => {
  if (shape === "custom") return settings.icons.customPin?.name ?? "custom"
  const { path, viewBox } = pinShape(shape)
  const svgNode = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  svgNode.setAttribute("viewBox", viewBox ?? "0 0 24 28")
  const node = document.createElementNS("http://www.w3.org/2000/svg", "path")
  node.setAttribute("d", path)
  node.setAttribute("fill", settings.colors.icons)
  svgNode.append(node)
  return svgNode
}

// ── Header ───────────────────────────────────────────────────────────────────
const segment = (id, options, current, onPick) =>
  $(id).replaceChildren(
    ...options.map(([value, text]) =>
      el(
        "button",
        { type: "button", "aria-pressed": String(value === current), onclick: () => onPick(value) },
        text
      )
    )
  )

const variantsOf = (name) => (PREVIEW_VARIANTS[name]?.options ?? []).map((option) => option.id)
const sizesOf = (name) => PREVIEW_SIZES[name]?.options ?? []

const renderHeader = () => {
  $("title").textContent = data.map.title
  $("subtitle").textContent = data.floor.name
  segment(
    "product",
    PRODUCTS.map((name) => [name, W[name]]),
    product,
    (name) => {
      product = name
      variant = PREVIEW_VARIANTS[name]?.default ?? variantsOf(name)[0]
      size = PREVIEW_SIZES[variant]?.default ?? null
      version = "draft"
      status = { text: "", error: false }
      render()
    }
  )
  segment(
    "variant",
    variantsOf(product).map((value) => [value, W[value] ?? value]),
    variant,
    (value) => {
      variant = value
      size = PREVIEW_SIZES[value]?.default ?? sizesOf(value)[0] ?? null
      render()
    }
  )
  const sizes = sizesOf(variant)
  $("size").replaceChildren(
    ...sizes.map((value) => el("option", { value, selected: value === size }, value))
  )
  $("size").hidden = sizes.length === 0
  const state = data.products[product]
  $("version").hidden = !state.unpublished
  segment(
    "version",
    [
      ["draft", W.draft],
      ["live", W.live],
    ],
    version,
    (value) => {
      version = value
      render()
    }
  )
}

const render = () => {
  renderHeader()
  renderPanel()
  renderPreview()
}

// ── Wiring ───────────────────────────────────────────────────────────────────
$("size").addEventListener("change", (event) => {
  size = event.target.value
  render()
})
$("apply-all").addEventListener("change", (event) => {
  applyAll = event.target.checked
  render()
})
$("discard").addEventListener("click", () => {
  for (const name of PRODUCTS) resetWork(name, { keepProposal: false })
  status = { text: "", error: false }
  render()
})
$("save").addEventListener("click", async () => {
  // One viewer_appearance input per product with changes; with applyAll, the product shown carries them for both.
  const inputs = []
  const settingsPatch = (name) => {
    const patch = {}
    const after = work[name].settings
    for (const path of changedPaths(baselineOf(name), after)) {
      const value = getPath(after, path)
      let target = patch
      const keys = path.split(".")
      keys.slice(0, -1).forEach((key) => {
        target[key] ??= {}
        target = target[key]
      })
      target[keys.at(-1)] = clone(value)
    }
    return patch
  }
  const order = [product, ...PRODUCTS.filter((name) => name !== product)]
  for (const name of order) {
    const changes = pending(name)
    if (!changes.count) continue
    if (
      applyAll &&
      name !== product &&
      inputs.length &&
      !Object.keys(changes.welcome).length &&
      !changes.ops.length
    ) {
      // The other product took the same settings through applyToAll.
      const otherOnly = changedPaths(
        applyChangesToOther(baselineOf(name), work[product].settings, changes.paths),
        work[name].settings
      )
      if (otherOnly.length === 0) continue
    }
    inputs.push({
      product: name,
      place: data.place,
      ...(changes.paths.length
        ? { settings: settingsPatch(name), applyToAll: applyAll && name === product }
        : { applyToAll: false }),
      ...(Object.keys(changes.welcome).length ? { welcome: changes.welcome } : {}),
      ...(changes.ops.length ? { menuOps: changes.ops } : {}),
    })
  }
  if (!inputs.length) {
    status = { text: W.noChanges, error: false }
    render()
    return
  }
  let ready
  try {
    status = { text: W.handing, error: false }
    render()
    ready = []
    for (const input of inputs) ready.push(await handOverFiles(input))
  } catch (error) {
    status = { text: W.handFailed(String(error?.message ?? error)), error: true }
    render()
    return
  }
  try {
    const result = await app.sendMessage({
      role: "user",
      content: [{ type: "text", text: W.message(ready.length === 1 ? ready[0] : ready) }],
    })
    status = result?.isError
      ? { text: "The host refused the message.", error: true }
      : { text: W.sent, error: false }
  } catch (error) {
    status = { text: String(error?.message ?? error), error: true }
  }
  render()
})

const start = (snapshot) => {
  data = snapshot
  product = snapshot.product ?? "totem"
  variant =
    snapshot.variant ?? PREVIEW_VARIANTS[product]?.default ?? variantsOf(product)[0] ?? "vertical"
  if (!variantsOf(product).includes(variant))
    variant = PREVIEW_VARIANTS[product]?.default ?? variantsOf(product)[0]
  size = PREVIEW_SIZES[variant]?.default ?? sizesOf(variant)[0] ?? null
  applyAll = snapshot.applyToAll ?? true
  version = "draft"
  const problems = [...(snapshot.proposal?.errors ?? []), ...(snapshot.proposal?.adjusted ?? [])]
  status = problems.length
    ? { text: problems.join(" · "), error: true }
    : { text: "", error: false }
  for (const name of PRODUCTS) resetWork(name)
  mapFor = null
  $("message").hidden = true
  $("body").hidden = false
  render()
}

app = new App({ name: "mapvx-appearance", version: "0.1.0" }, {}, { autoResize: true })
app.ontoolresult = (result) => {
  if (result.isError) {
    showMessage(
      result.content?.find((item) => item.type === "text")?.text ??
        "The personalization could not be read."
    )
    return
  }
  const snapshot = result._meta?.[SNAPSHOT_KEY]
  if (!snapshot?.products) {
    showMessage("This result carries no personalization to draw.")
    return
  }
  try {
    start(snapshot)
  } catch (error) {
    showMessage(`The preview could not be drawn: ${error?.message ?? error}`)
  }
}
app.onhostcontextchanged = (context) => {
  applyTheme(context)
  if (data) render()
}

applyTheme()
try {
  await app.connect()
  applyTheme(app.getHostContext())
  if (data) render()
} catch (error) {
  showMessage(`Not connected to Claude: ${error?.message ?? error}`)
}
