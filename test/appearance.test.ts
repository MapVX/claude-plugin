import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  APPEARANCE_DEFAULTS,
  APPEARANCE_LIMITS,
  APPEARANCE_THEME_BLOCK,
  type AppearanceCustomFont,
  type AppearanceFontWeight,
  type AppearanceIconFile,
  type AppearanceSettings,
  DIRECTORY_FALLBACK_ICON,
  DIRECTORY_MORE_TILE_ID,
  type DirectoryMenuItem,
  GOOGLE_FONTS,
  ICON_FAMILIES,
  PIN_SHAPES,
  PREVIEW_SIZES,
  PREVIEW_STORE_ICON,
  PREVIEW_VARIANTS,
  type PinStoreInput,
  SAMPLE_PREVIEW_TILES,
  applyChangesToOther,
  applySettingsPatch,
  buildAppearanceTheme,
  categoryFamilyIconOf,
  changedPaths,
  cloneSettings,
  directoryTiles,
  googleFontStylesheet,
  normalizeHex,
  normalizeSettings,
  pickPinStores,
  pinImageOf,
  pinShape,
  readAppearanceSettings,
  sampleTiles,
  sdkMenuTiles,
  settingsFromTheme,
  suggestCategoryIcon,
  textFontRole,
  readWelcome,
  writeWelcome,
} from "../server/appearance.ts"

/** The value at `path` inside a theme. */
const at = (source: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>(
    (node, key) =>
      node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined,
    source
  )

const defaults = (): AppearanceSettings => cloneSettings(APPEARANCE_DEFAULTS)

/** A client theme as the totem reads it today. */
const clientTheme = (): Record<string, Record<string, unknown>> => ({
  light: {
    definitions: {
      colors: {
        primary: { "900": "#112233", "200": "#DDDDDD" },
        secondary: { "700": "#ec199c" },
      },
      textFonts: {
        "title-1": "800 2rem 'Nunito Sans', sans-serif",
        "body-1": "400 1rem/1.5 'Nunito Sans', sans-serif",
        "button-1": "700 16px 'Nunito Sans', sans-serif",
        odd: "not a font",
      },
    },
    screens: {
      homeScreen: {
        categoryGrid: {
          gridContainer: { columns: "4", gap: "10px 12px" },
          gridItem: { padding: "6px", shadow: "none" },
          categoryIcon: { "font-size": "40px" },
        },
      },
      sharedComponents: {
        itemsList: { categoryIcon: { color: "#445566" } },
      },
    },
  },
  "3DConfig": { enabled: true },
})

const iconFile = (id: string, src: string, name = `${id}.svg`): AppearanceIconFile => ({
  id,
  name,
  size: 6,
  format: "SVG",
  src,
})

const fontFile = (weight: AppearanceFontWeight) => ({
  name: `BrandSans-${weight}.woff2`,
  size: weight,
  weight,
  format: "WOFF2" as const,
  src: `data:font/woff2;base64,${weight}`,
})

const brandSans = (...weights: AppearanceFontWeight[]): AppearanceCustomFont => ({
  family: "Brand Sans",
  files: weights.map(fontFile),
})

/** `settings` with `patch` applied, failing the test on any error. */
const patched = (settings: AppearanceSettings, patch: unknown): AppearanceSettings => {
  const result = applySettingsPatch(settings, patch)
  assert.deepEqual(result.errors, [])
  return result.settings
}

describe("constants", () => {
  it("lists every range and choice the portal offers", () => {
    assert.deepEqual(APPEARANCE_LIMITS.ranges["layout.columns"], {
      min: 1,
      max: 5,
      step: 1,
      decimals: 0,
    })
    assert.deepEqual(APPEARANCE_LIMITS.ranges["icons.pinSize"], {
      min: 12,
      max: 40,
      step: 2,
      decimals: 0,
    })
    assert.deepEqual(APPEARANCE_LIMITS.ranges["typography.roles.*.lineHeight"], {
      min: 0.8,
      max: 2.2,
      step: 0.05,
      decimals: 2,
    })
    assert.equal(APPEARANCE_LIMITS.choices.mapSpot.length, 8)
    assert.deepEqual(APPEARANCE_LIMITS.choices.pinShape, [
      "pin",
      "drop",
      "circle",
      "rounded",
      "square",
      "hexagon",
      "tag",
      "custom",
    ])
    assert.deepEqual(APPEARANCE_LIMITS.choices.fontWeight, [400, 600, 700, 800])
  })

  it("names the icon families as the portal shows them", () => {
    assert.deepEqual(
      ICON_FAMILIES.map((family) => [family.id, family.label, family.icons.length]),
      [
        ["menu", "Menú principal", 4],
        ["categories", "Categorías internas", 6],
        ["place", "Perfil del lugar", 3],
      ]
    )
    const food = ICON_FAMILIES[1].icons.find((icon) => icon.id === "food")
    assert.deepEqual(food, {
      id: "food",
      label: "Patio de comidas",
      glyph: "utensils",
      keywords: ["food", "court", "restaurant", "dining", "comida"],
    })
  })

  it("offers each product's variants and screen sizes", () => {
    assert.equal(PREVIEW_VARIANTS.totem.default, "vertical")
    assert.equal(PREVIEW_VARIANTS.directory.default, "desktop")
    assert.deepEqual(PREVIEW_SIZES.vertical, PREVIEW_SIZES.horizontal)
    assert.equal(PREVIEW_SIZES.vertical.default, '55"')
    assert.equal(PREVIEW_SIZES.mobile.default, '6.1"')
  })

  it("has an outline for every preset pin shape, and the pin's for an uploaded one", () => {
    for (const shape of Object.values(PIN_SHAPES)) {
      assert.match(shape.path, /^M.+z$/)
      assert.equal(shape.viewBox, "0 0 24 28")
    }
    assert.equal(pinShape("tag").bodyY, 10.5)
    assert.deepEqual(pinShape("custom"), PIN_SHAPES.pin)
    assert.deepEqual(pinShape("triangle"), PIN_SHAPES.pin)
  })
})

describe("normalizeHex", () => {
  it("normalizes a hex color, with or without #, three or six digits", () => {
    assert.equal(normalizeHex("#0c0c0c"), "#0C0C0C")
    assert.equal(normalizeHex(" abc "), "#AABBCC")
    assert.equal(normalizeHex("#0c6b"), null)
    assert.equal(normalizeHex("red"), null)
  })
})

describe("googleFontStylesheet", () => {
  it("builds the Google Fonts URL of a listed font in its weights", () => {
    assert.equal(
      googleFontStylesheet("Nata Sans"),
      "https://fonts.googleapis.com/css2?family=Nata+Sans:wght@400;600;700;800&display=swap"
    )
    assert.equal(
      googleFontStylesheet("Lato"),
      "https://fonts.googleapis.com/css2?family=Lato:wght@400;700;900&display=swap"
    )
    assert.equal(googleFontStylesheet("Brand Sans"), null)
  })
})

describe("reading settings from a theme", () => {
  it("answers the defaults without a theme", () => {
    assert.equal(readAppearanceSettings(null), null)
    assert.equal(readAppearanceSettings({}), null)
    assert.deepEqual(settingsFromTheme(null), APPEARANCE_DEFAULTS)
    assert.deepEqual(settingsFromTheme({}), APPEARANCE_DEFAULTS)
  })

  it("rebuilds the settings from the products' tokens, the rest at its default", () => {
    const settings = settingsFromTheme(clientTheme())

    assert.deepEqual(settings.colors, {
      primary: "#112233",
      secondary: "#EC199C",
      icons: "#445566",
    })
    assert.equal(settings.layout.columns, 4)
    assert.equal(settings.layout.verticalGap, 10)
    assert.equal(settings.layout.horizontalGap, 12)
    assert.equal(settings.layout.innerSpacing, 6)
    assert.equal(settings.layout.rows, APPEARANCE_DEFAULTS.layout.rows)
    assert.equal(settings.icons.familyStyles.categories.size, 40)
    assert.deepEqual(settings.typography, APPEARANCE_DEFAULTS.typography)
  })

  for (const [padding, expected] of [
    ["6px", 6],
    [" 6 px ", 6],
    ["6PX", 6],
    ["\t4.5\n", 5],
    ["-2px", 4],
    [3, 4],
    [30, 24],
    ["6 em", null],
    ["px", null],
    ["6px 2px", null],
  ] as const) {
    it(`reads the card padding ${JSON.stringify(padding)} as ${expected}`, () => {
      const theme = clientTheme()
      const categoryGrid = at(theme, "light", "screens", "homeScreen", "categoryGrid") as Record<
        string,
        Record<string, unknown>
      >
      categoryGrid["gridItem"]["padding"] = padding

      assert.equal(
        settingsFromTheme(theme).layout.innerSpacing,
        expected ?? APPEARANCE_DEFAULTS.layout.innerSpacing
      )
    })
  }

  it("reads the theme object, not a plain entry stored before it", () => {
    const theme = { legacy: { enabled: true }, ...clientTheme() }
    assert.equal(settingsFromTheme(theme).colors.primary, "#112233")

    // A theme the editor saved with every setting at its default holds only its block, and it
    // still counts as the theme.
    const editorOnly = buildAppearanceTheme(null, defaults())
    assert.deepEqual(
      settingsFromTheme({ legacy: { enabled: true }, ...editorOnly }),
      APPEARANCE_DEFAULTS
    )
    const custom = defaults()
    custom.colors.primary = "#ABCDEF"
    const saved = buildAppearanceTheme(null, custom)
    assert.equal(
      settingsFromTheme({ legacy: { enabled: true }, ...saved }).colors.primary,
      "#ABCDEF"
    )
  })

  it("prefers the editor block, completed and kept in range", () => {
    const theme = clientTheme()
    theme["light"][APPEARANCE_THEME_BLOCK] = {
      version: 1,
      settings: {
        colors: { primary: "#abcdef", secondary: "nope" },
        layout: { columns: 9, cornerRadius: 300 },
        icons: { labelPlacement: "left", unknown: true },
      },
    }

    const settings = settingsFromTheme(theme)

    assert.equal(settings.colors.primary, "#ABCDEF")
    assert.equal(settings.colors.secondary, APPEARANCE_DEFAULTS.colors.secondary)
    assert.equal(settings.layout.columns, 5)
    assert.equal(settings.layout.cornerRadius, 24)
    assert.equal(settings.icons.labelPlacement, "left")
    assert.equal("unknown" in settings.icons, false)
    assert.deepEqual(settings.typography, APPEARANCE_DEFAULTS.typography)
  })

  it("puts a pin shape, label side, weight or case it does not know back to its default", () => {
    const theme = clientTheme()
    theme["light"][APPEARANCE_THEME_BLOCK] = {
      version: 1,
      settings: {
        icons: { pinShape: "triangle", labelPlacement: "above" },
        typography: {
          roles: {
            headings: { weight: 950, textCase: "shout" },
            body: { weight: 600, textCase: "uppercase" },
          },
        },
      },
    }

    const settings = settingsFromTheme(theme)

    assert.equal(settings.icons.pinShape, APPEARANCE_DEFAULTS.icons.pinShape)
    assert.equal(settings.icons.labelPlacement, APPEARANCE_DEFAULTS.icons.labelPlacement)
    assert.equal(
      settings.typography.roles.headings.weight,
      APPEARANCE_DEFAULTS.typography.roles.headings.weight
    )
    assert.equal(settings.typography.roles.headings.textCase, "none")
    // Known values are kept.
    assert.equal(settings.typography.roles.body.weight, 600)
    assert.equal(settings.typography.roles.body.textCase, "uppercase")
  })

  it("normalizes a stored block without throwing", () => {
    assert.deepEqual(normalizeSettings("nope"), APPEARANCE_DEFAULTS)
    assert.deepEqual(normalizeSettings(null), APPEARANCE_DEFAULTS)
    assert.deepEqual(
      normalizeSettings({ layout: { columns: "4", rows: 0.4 } }).layout,
      // A text is not a number: it keeps the default; 0.4 rounds into the range.
      { ...APPEARANCE_DEFAULTS.layout, rows: 1 }
    )
  })
})

describe("buildAppearanceTheme", () => {
  it("writes light and dark from nothing, with the editor block only", () => {
    const theme = buildAppearanceTheme(null, defaults())

    assert.deepEqual(Object.keys(theme), ["light", "dark"])
    assert.deepEqual(at(theme, "light", APPEARANCE_THEME_BLOCK), {
      version: 1,
      settings: APPEARANCE_DEFAULTS,
    })
    // Nothing changed from the defaults: no product key is forced.
    assert.equal(at(theme, "light", "definitions"), undefined)
    assert.equal(at(theme, "light", "screens"), undefined)
  })

  it("round-trips through the editor block", () => {
    const settings = defaults()
    settings.icons.labelPlacement = "right"
    settings.layout.rows = 4
    settings.typography.font = "Inter"
    settings.icons.customPin = { name: "brand", src: "data:image/svg+xml,%3Csvg%2F%3E" }
    settings.icons.pinShape = "custom"

    assert.deepEqual(settingsFromTheme(buildAppearanceTheme(null, settings)), settings)
    assert.deepEqual(settingsFromTheme(buildAppearanceTheme(null, defaults())), defaults())
  })

  it("keeps the whole client theme, ensures light and dark, and writes the changed groups", () => {
    const base = clientTheme()
    const settings = settingsFromTheme(base)
    settings.colors.primary = "#000000"
    settings.layout.columns = 2

    const theme = buildAppearanceTheme(base, settings)

    assert.deepEqual(Object.keys(theme), ["light", "3DConfig", "dark"])
    // Not a theme object: kept as it is, no editor block.
    assert.deepEqual(theme["3DConfig"], { enabled: true })
    assert.deepEqual(at(theme, "light", "definitions", "colors", "primary"), {
      "900": "#000000",
      "200": "#DDDDDD",
    })
    assert.deepEqual(at(theme, "light", "screens", "homeScreen", "categoryGrid"), {
      gridContainer: {
        columns: "2",
        gap: "10px 12px",
        "portrait-columns": "2",
        "portrait-gap": "10px 12px",
      },
      gridItem: { padding: "6px", shadow: "none", "portrait-padding": "6px" },
      categoryIcon: { "font-size": "40px", "portrait-font-size": "40px" },
    })
    // dark starts as a copy of the applied theme and gets the same values.
    assert.deepEqual(at(theme, "dark", "definitions"), at(theme, "light", "definitions"))
    assert.deepEqual(at(theme, "dark", "screens"), at(theme, "light", "screens"))
    // The base theme is not modified.
    assert.equal(at(base, "light", "definitions", "colors", "primary", "900"), "#112233")
    assert.equal(at(base, "dark"), undefined)
  })

  it("writes the settings into every theme object of the base, extra keys kept", () => {
    const base = {
      brand: {
        definitions: { colors: { primary: { "900": "#111111" } } },
        extra: { keep: "me" },
      },
      dark: { screens: { other: { key: 1 } } },
      notes: "a text entry",
    }
    const settings = defaults()
    settings.colors.secondary = "#00FF00"

    const theme = buildAppearanceTheme(base, settings)

    assert.deepEqual(Object.keys(theme), ["brand", "dark", "light"])
    for (const name of ["brand", "dark", "light"]) {
      assert.equal(at(theme, name, "definitions", "colors", "secondary", "700"), "#00FF00")
      assert.equal(at(theme, name, APPEARANCE_THEME_BLOCK, "version"), 1)
    }
    assert.deepEqual(at(theme, "brand", "extra"), { keep: "me" })
    assert.deepEqual(at(theme, "dark", "screens", "other"), { key: 1 })
    // light did not exist: a copy of the applied theme (brand).
    assert.deepEqual(at(theme, "light", "extra"), { keep: "me" })
  })

  it("writes the colors, grid and icon size with the portal's formulas", () => {
    const settings = defaults()
    settings.colors.icons = "#1D2939"
    settings.layout.columns = 4
    settings.layout.verticalGap = 9
    settings.layout.horizontalGap = 11
    settings.layout.innerSpacing = 6
    settings.icons.familyStyles.categories.size = 38

    const theme = buildAppearanceTheme(null, settings)

    assert.deepEqual(at(theme, "light", "definitions", "colors"), {
      primary: { "900": "#0C0C0C" },
      secondary: { "700": "#276EF1" },
    })
    assert.equal(
      at(theme, "light", "screens", "sharedComponents", "itemsList", "categoryIcon", "color"),
      "#1D2939"
    )
    assert.deepEqual(at(theme, "light", "screens", "homeScreen", "categoryGrid"), {
      gridContainer: {
        columns: "4",
        gap: "9px 11px",
        "portrait-columns": "4",
        "portrait-gap": "9px 11px",
      },
      gridItem: { padding: "6px", "portrait-padding": "6px" },
      categoryIcon: { "font-size": "38px", "portrait-font-size": "38px" },
    })
    // The place profile's icon follows the Icons color when its family has none.
    assert.equal(
      at(
        theme,
        "light",
        "screens",
        "sharedComponents",
        "profileDetail",
        "businessLogo",
        "icon-color"
      ),
      "#1D2939"
    )
  })

  it("writes the place profile icon color: its own, or the Icons color", () => {
    const path = [
      "light",
      "screens",
      "sharedComponents",
      "profileDetail",
      "businessLogo",
      "icon-color",
    ]
    assert.equal(at(buildAppearanceTheme(null, defaults()), ...path), undefined)
    const own = defaults()
    own.icons.familyStyles.place.color = "#003DA5"
    assert.equal(at(buildAppearanceTheme(null, own), ...path), "#003DA5")
  })

  it("writes the map controls, icon source and tile style only once changed (Figma v0.2)", () => {
    const settings = defaults()
    settings.layout.mapControls = {
      floorSelector: { spot: "bottom-left", orientation: "horizontal" },
      mapButtons: { spot: "top-right" },
    }
    settings.icons.mapIconSource = "storeLogos"
    const theme = buildAppearanceTheme(null, settings)

    assert.deepEqual(at(theme, "light", "screens", "sharedComponents", "map"), {
      floorSelector: { position: "bottom-left", orientation: "horizontal" },
      mapButtons: { position: "top-right" },
      iconSource: "storeLogos",
    })
    // The grid keys stay untouched: only the map controls changed.
    assert.equal(at(theme, "light", "screens", "homeScreen"), undefined)

    const tiles = defaults()
    tiles.directory.tileStyle = "image"
    assert.deepEqual(
      at(buildAppearanceTheme(null, tiles), "light", "screens", "homeScreen", "categoryGrid"),
      { gridItem: { tileStyle: "image" } }
    )
  })

  it("writes the cards corner radius and border only once each one changed", () => {
    const base = clientTheme()
    const columnsOnly = settingsFromTheme(base)
    columnsOnly.layout.columns = 2
    const theme = buildAppearanceTheme(base, columnsOnly)
    const item = (source: unknown) =>
      at(source, "light", "screens", "homeScreen", "categoryGrid", "gridItem") as Record<
        string,
        unknown
      >

    // Another grid setting changed: the kiosk keeps its own corners and no border.
    assert.equal("border-radius" in item(theme), false)
    assert.equal("border-width" in item(theme), false)

    const radius = settingsFromTheme(theme)
    radius.layout.cornerRadius = 12
    const withRadius = buildAppearanceTheme(theme, radius)
    assert.equal(item(withRadius)["border-radius"], "12px")
    assert.equal("border-width" in item(withRadius), false)

    const border = settingsFromTheme(withRadius)
    border.layout.borderWidth = 3
    const withBorder = buildAppearanceTheme(withRadius, border)
    assert.equal(item(withBorder)["border-radius"], "12px")
    assert.equal(item(withBorder)["border-width"], "3px")

    // Back to its default once written: the key follows the editor.
    const back = settingsFromTheme(withBorder)
    back.layout.borderWidth = APPEARANCE_DEFAULTS.layout.borderWidth
    assert.equal(item(buildAppearanceTheme(withBorder, back))["border-width"], "1px")
  })

  it("rewrites the text tokens only when the typography changed", () => {
    const base = clientTheme()
    const untouched = buildAppearanceTheme(base, settingsFromTheme(base))
    assert.deepEqual(
      at(untouched, "light", "definitions", "textFonts"),
      at(base, "light", "definitions", "textFonts")
    )

    const settings = settingsFromTheme(base)
    settings.typography.font = "Inter"
    settings.typography.roles.headings.size = 68
    settings.typography.roles.headings.weight = 700
    const fonts = at(buildAppearanceTheme(base, settings), "light", "definitions", "textFonts")

    assert.deepEqual(fonts, {
      // 2rem × 68 / 34 (the headings default) = 4rem, with the role's weight and line height.
      "title-1": "700 4rem/1.1 'Inter', sans-serif",
      // The line height glued to the size is replaced by the role's.
      "body-1": "400 1rem/1.5 'Inter', sans-serif",
      "button-1": "700 16px/1.2 'Inter', sans-serif",
      odd: "not a font",
    })
  })

  it("scales the kiosk tokens with four decimals and writes spacing and case per token", () => {
    const settings = defaults()
    settings.typography.font = "Montserrat"
    settings.typography.roles.headings.size = 68 // × 2
    settings.typography.roles.body.size = 20 // × 1.25
    settings.typography.roles.body.lineHeight = 1.35
    settings.typography.roles.labels.size = 26 // × 2
    settings.typography.roles.labels.tracking = 15
    settings.typography.roles.labels.textCase = "uppercase"

    const theme = buildAppearanceTheme(null, settings)
    const fonts = at(theme, "light", "definitions", "textFonts") as Record<string, string>
    const spacing = at(theme, "light", "definitions", "textLetterSpacing") as Record<string, string>
    const transform = at(theme, "light", "definitions", "textTransform") as Record<string, string>

    assert.equal(Object.keys(fonts).length, 25)
    // Kiosk "700 5rem" → 10rem in the headings weight 800.
    assert.equal(fonts["title-1"], "800 10rem/1.1 'Montserrat', sans-serif")
    // Kiosk "400 1.5625rem" × 1.25 = 1.953125 → 1.9531 (four decimals).
    assert.equal(fonts["body-3"], "400 1.9531rem/1.35 'Montserrat', sans-serif")
    // Kiosk "600 2.1875rem" (input is a body token) × 1.25 = 2.734375 → 2.7344.
    assert.equal(fonts["input"], "400 2.7344rem/1.35 'Montserrat', sans-serif")
    // Kiosk "700 1.75rem" × 2 = 3.5rem in the labels weight 700.
    assert.equal(fonts["button-3"], "700 3.5rem/1.2 'Montserrat', sans-serif")
    // Tracking is a percentage of the size: -1 → -0.01em, 0 → 0em, 15 → 0.15em.
    assert.equal(spacing["title-1"], "-0.01em")
    assert.equal(spacing["body-1"], "0em")
    assert.equal(spacing["button-5"], "0.15em")
    assert.equal(transform["button-1"], "uppercase")
    assert.equal(transform["title-1"], "none")
    assert.equal(
      at(theme, "light", "definitions", "fontStylesheet"),
      "https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700;800&display=swap"
    )
    // The theme had no tokens of its own, so the block keeps no base: the next save scales from
    // the kiosk's tokens again, as the portal does.
    assert.equal(at(theme, "light", APPEARANCE_THEME_BLOCK, "textFontsBase"), undefined)
    assert.deepEqual(
      at(buildAppearanceTheme(theme, settings), "light", "definitions", "textFonts"),
      fonts
    )
  })

  it("writes the letter spacing, case and uploaded family with the typography", () => {
    const settings = defaults()
    settings.typography.roles.headings.tracking = 15
    settings.typography.roles.labels.textCase = "uppercase"
    settings.typography.font = "Brand Sans"
    settings.typography.customFont = {
      family: "Brand Sans",
      files: [
        {
          name: "BrandSans-Bold.woff2",
          size: 1,
          weight: 700,
          format: "WOFF2",
          src: "https://cdn.example/brand-700.woff2",
        },
      ],
    }
    const theme = buildAppearanceTheme(null, settings)

    assert.equal(at(theme, "light", "definitions", "textLetterSpacing", "title-1"), "0.15em")
    assert.equal(at(theme, "light", "definitions", "textLetterSpacing", "body-1"), "0em")
    assert.equal(at(theme, "light", "definitions", "textTransform", "button-1"), "uppercase")
    assert.deepEqual(at(theme, "light", "definitions", "customFont"), {
      family: "Brand Sans",
      files: { "700": "https://cdn.example/brand-700.woff2" },
    })
    // An uploaded family brings its own files: no Google stylesheet.
    assert.equal(at(theme, "light", "definitions", "fontStylesheet"), undefined)

    // Back to the default typography: the editor's extra keys go away.
    const reset = buildAppearanceTheme(theme, defaults())
    assert.equal(at(reset, "light", "definitions", "textLetterSpacing"), undefined)
    assert.equal(at(reset, "light", "definitions", "customFont"), undefined)
  })

  it("writes the Google Fonts stylesheet of a listed font, and drops it with the typography", () => {
    const settings = defaults()
    settings.typography.font = "Nunito Sans"
    const theme = buildAppearanceTheme(null, settings)
    assert.equal(
      at(theme, "light", "definitions", "fontStylesheet"),
      "https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;600;700;800&display=swap"
    )
    assert.equal(
      at(theme, "dark", "definitions", "fontStylesheet"),
      at(theme, "light", "definitions", "fontStylesheet")
    )

    settings.typography.font = "Lato"
    const lato = buildAppearanceTheme(theme, settings)
    assert.equal(
      at(lato, "light", "definitions", "fontStylesheet"),
      "https://fonts.googleapis.com/css2?family=Lato:wght@400;700;900&display=swap"
    )

    settings.typography.font = "Brand Sans"
    settings.typography.customFont = brandSans(400)
    const uploaded = buildAppearanceTheme(lato, settings)
    assert.equal(at(uploaded, "light", "definitions", "fontStylesheet"), undefined)
    assert.notEqual(at(uploaded, "light", "definitions", "customFont"), undefined)

    const reset = buildAppearanceTheme(lato, defaults())
    assert.equal(at(reset, "light", "definitions", "fontStylesheet"), undefined)
  })

  it("scales the text sizes from the same tokens on every save", () => {
    const base = clientTheme()
    const settings = settingsFromTheme(base)
    settings.typography.roles.headings.size = 68
    settings.typography.roles.body.size = 18

    const first = buildAppearanceTheme(base, settings)
    const second = buildAppearanceTheme(first, settings)
    const third = buildAppearanceTheme(second, settings)
    const fonts = (theme: unknown) => at(theme, "light", "definitions", "textFonts")

    assert.deepEqual(fonts(third), fonts(first))
    assert.equal(
      at(third, "light", "definitions", "textFonts", "title-1"),
      "800 4rem/1.1 'Open Sans', sans-serif"
    )
    assert.equal(
      at(third, "light", APPEARANCE_THEME_BLOCK, "textFontsBase", "title-1"),
      "800 2rem 'Nunito Sans', sans-serif"
    )

    // Back to the default typography: the tokens it started from return.
    const reset = buildAppearanceTheme(third, defaults())
    assert.equal(
      at(reset, "light", "definitions", "textFonts", "title-1"),
      "800 2rem 'Nunito Sans', sans-serif"
    )
    assert.equal(at(reset, "light", APPEARANCE_THEME_BLOCK, "textFontsBase"), undefined)
  })

  it("scales back the tokens of a block saved before the base was kept", () => {
    const base = clientTheme()
    const settings = settingsFromTheme(base)
    settings.typography.roles.headings.size = 68
    const saved = buildAppearanceTheme(base, settings)
    delete (at(saved, "light", APPEARANCE_THEME_BLOCK) as Record<string, unknown>)["textFontsBase"]

    const again = buildAppearanceTheme(saved, settings)

    assert.equal(
      at(again, "light", "definitions", "textFonts", "title-1"),
      "800 4rem/1.1 'Open Sans', sans-serif"
    )
  })

  it("puts the kiosk text tokens back when the typography returns to the defaults", () => {
    const changed = defaults()
    changed.typography.font = "Montserrat"
    const published = buildAppearanceTheme(null, changed)

    const fonts = at(
      buildAppearanceTheme(published, defaults()),
      "light",
      "definitions",
      "textFonts"
    ) as Record<string, string>

    assert.equal(fonts["title-1"], "700 5rem 'Open Sans', sans-serif")
    assert.equal(fonts["button-5"], "600 1.25rem 'Open Sans', sans-serif")
  })

  it("maps text tokens to editor roles", () => {
    assert.equal(textFontRole("title-3"), "headings")
    assert.equal(textFontRole("subtitle-5"), "headings")
    assert.equal(textFontRole("body-2"), "body")
    assert.equal(textFontRole("input"), "body")
    assert.equal(textFontRole("link-1"), "body")
    assert.equal(textFontRole("button-5"), "labels")
    assert.equal(textFontRole("caption"), null)
  })
})

describe("applySettingsPatch", () => {
  it("applies valid fields and lists what changed, leaving the input as it is", () => {
    const current = defaults()
    const result = applySettingsPatch(current, {
      colors: { primary: "#ea1717" },
      layout: { columns: 4 },
      typography: { roles: { body: { weight: 700 } } },
    })

    assert.deepEqual(result.errors, [])
    assert.equal(result.settings.colors.primary, "#EA1717")
    assert.deepEqual(result.changed, [
      "colors.primary",
      "layout.columns",
      "typography.roles.body.weight",
    ])
    assert.deepEqual(current, APPEARANCE_DEFAULTS)
  })

  it("reports invalid fields with their path and what they accept, leaving them unchanged", () => {
    const result = applySettingsPatch(defaults(), {
      colors: { primary: "#000000", secondary: "nope" },
      layout: {
        columns: "4",
        mapControls: {
          floorSelector: { spot: "center", orientation: "horizontal" },
          mapButtons: { spot: "bottom-right" },
        },
      },
      icons: { mapIconSource: "emoji", pinSize: Number.NaN },
      directory: { tileStyle: "photo" },
      widgets: true,
    })

    assert.deepEqual(result.changed, [
      "colors.primary",
      "layout.mapControls.floorSelector.orientation",
      "layout.mapControls.mapButtons.spot",
    ])
    const errorAt = (path: string) => result.errors.find((error) => error.startsWith(`${path}:`))
    assert.match(errorAt("colors.secondary") ?? "", /hex color/)
    assert.match(errorAt("layout.columns") ?? "", /number from 1 to 5/)
    assert.match(errorAt("layout.mapControls.floorSelector.spot") ?? "", /"top-left"/)
    assert.match(errorAt("icons.mapIconSource") ?? "", /"fontAwesome", "custom", "storeLogos"/)
    assert.match(errorAt("icons.pinSize") ?? "", /number from 12 to 40/)
    assert.match(errorAt("directory.tileStyle") ?? "", /"icon", "image", "name"/)
    assert.match(errorAt("widgets") ?? "", /unknown setting/)
    assert.equal(result.errors.length, 7)
  })

  it("refuses a patch that is not an object", () => {
    const result = applySettingsPatch(defaults(), "make it blue")
    assert.equal(result.errors.length, 1)
    assert.match(result.errors[0], /^patch: expected an object/)
    assert.deepEqual(result.changed, [])
  })

  it("keeps each grid and card value as whole pixels within its range", () => {
    const result = applySettingsPatch(defaults(), {
      layout: {
        columns: 0,
        rows: 9,
        cornerRadius: 400,
        borderWidth: -3,
        innerSpacing: 1,
        verticalGap: 16.4,
        horizontalGap: 16,
      },
    })

    assert.deepEqual(result.errors, [])
    const { mapControls: _mapControls, ...layout } = result.settings.layout
    assert.deepEqual(layout, {
      columns: 1,
      rows: 5,
      horizontalGap: 16,
      verticalGap: 16,
      cornerRadius: 24,
      borderWidth: 0,
      innerSpacing: 4,
    })
    assert.equal(result.adjusted.length, 6)
    assert.ok(
      result.adjusted.includes("layout.cornerRadius: 400 set to 24 (range 0 to 24, step 1)")
    )
  })

  it("keeps the pin measures, family sizes and text values within their ranges", () => {
    const settings = patched(defaults(), {
      icons: {
        pinPadding: 30,
        pinOffset: -2,
        pinSize: 7,
        familyStyles: { categories: { size: 40.4 }, place: { size: 80 } },
      },
      typography: {
        roles: {
          headings: { size: 90 },
          body: { lineHeight: 1.234 },
          labels: { tracking: -30, textCase: "uppercase" },
        },
      },
    })

    assert.equal(settings.icons.pinPadding, 10)
    assert.equal(settings.icons.pinOffset, 0)
    assert.equal(settings.icons.pinSize, 12)
    assert.deepEqual(settings.icons.familyStyles, {
      menu: { size: 34, color: null },
      categories: { size: 40, color: null },
      place: { size: 56, color: null },
    })
    assert.equal(settings.typography.roles.headings.size, 72)
    assert.equal(settings.typography.roles.body.lineHeight, 1.23)
    assert.equal(settings.typography.roles.labels.tracking, -10)
    assert.equal(settings.typography.roles.labels.textCase, "uppercase")
  })

  it("sets a family's color, or null to follow the Icons color", () => {
    const result = applySettingsPatch(defaults(), {
      icons: { familyStyles: { categories: { color: "#ea1717" }, menu: { color: "not a color" } } },
    })
    assert.equal(result.settings.icons.familyStyles.categories.color, "#EA1717")
    assert.equal(result.settings.icons.familyStyles.menu.color, null)
    assert.equal(result.errors.length, 1)
    assert.match(result.errors[0], /^icons\.familyStyles\.menu\.color:/)

    const back = patched(result.settings, {
      icons: { familyStyles: { categories: { color: null } } },
    })
    assert.equal(back.icons.familyStyles.categories.color, null)
  })

  it("keeps at least one filter option on", () => {
    const settings = patched(defaults(), {
      icons: { filter: { outline: true, icons: false, names: false } },
    })
    assert.deepEqual(settings.icons.filter, { icons: false, names: false, outline: true })

    const result = applySettingsPatch(settings, { icons: { filter: { outline: false } } })
    assert.equal(result.settings.icons.filter.outline, true)
    assert.match(result.errors[0], /^icons\.filter: at least one/)
    assert.deepEqual(result.changed, [])
  })

  it("uses an uploaded pin shape, and goes back to the default one when it is removed", () => {
    const customPin = { name: "brand", src: "data:image/svg+xml,%3Csvg%3E" }
    const refused = applySettingsPatch(defaults(), { icons: { pinShape: "custom" } })
    assert.equal(refused.settings.icons.pinShape, "pin")
    assert.match(refused.errors[0], /^icons\.pinShape: "custom" needs icons\.customPin/)

    let settings = patched(defaults(), { icons: { customPin } })
    assert.equal(settings.icons.pinShape, "custom")
    assert.deepEqual(settings.icons.customPin, customPin)

    settings = patched(settings, { icons: { pinShape: "hexagon" } })
    settings = patched(settings, { icons: { pinShape: "custom" } })
    assert.equal(settings.icons.pinShape, "custom")

    const removed = applySettingsPatch(settings, { icons: { customPin: null } })
    assert.equal(removed.settings.icons.pinShape, "pin")
    assert.equal(removed.settings.icons.customPin, null)
    assert.deepEqual(removed.changed, ["icons.pinShape", "icons.customPin"])
  })

  it("keeps a preset shape when the uploaded one is removed, and checks the upload", () => {
    const customPin = { name: "brand", src: "https://tiles.mapvx.com/appearance/pin.svg" }
    let settings = patched(defaults(), { icons: { customPin, pinShape: "tag" } })
    assert.equal(settings.icons.pinShape, "tag")
    settings = patched(settings, { icons: { customPin: null } })
    assert.equal(settings.icons.pinShape, "tag")

    const result = applySettingsPatch(defaults(), {
      icons: { customPin: { name: "brand", src: "javascript:alert(1)" } },
    })
    assert.equal(result.settings.icons.customPin, null)
    assert.match(result.errors[0], /^icons\.customPin\.src:/)
  })

  it("keeps only the icon files in use, and gives a family back when none is replaced", () => {
    const map = iconFile("f1", "data:image/svg+xml,a", "map.svg")
    const spare = iconFile("f2", "data:image/svg+xml,b", "spare.svg")

    const result = applySettingsPatch(defaults(), {
      icons: {
        customFamilies: {
          menu: { files: [map, spare], assignments: { map: "f1", events: "missing" } },
        },
      },
    })
    assert.deepEqual(result.errors, [])
    assert.deepEqual(result.settings.icons.customFamilies, {
      menu: { files: [map], assignments: { map: "f1" } },
    })
    assert.deepEqual(result.changed, ["icons.customFamilies.menu"])

    const none = patched(result.settings, {
      icons: { customFamilies: { menu: { files: [map], assignments: {} } } },
    })
    assert.deepEqual(none.icons.customFamilies, {})

    const cleared = patched(result.settings, { icons: { customFamilies: { menu: null } } })
    assert.deepEqual(cleared.icons.customFamilies, {})
  })

  it("infers an icon file's format and refuses icons the family does not have", () => {
    const settings = patched(defaults(), {
      icons: {
        customFamilies: {
          categories: {
            files: [{ id: "f1", name: "food.PNG", src: "https://cdn.example/food.png" }],
            assignments: { food: "f1" },
          },
        },
      },
    })
    assert.deepEqual(settings.icons.customFamilies.categories?.files, [
      { id: "f1", name: "food.PNG", size: 0, format: "PNG", src: "https://cdn.example/food.png" },
    ])

    const result = applySettingsPatch(defaults(), {
      icons: {
        customFamilies: {
          menu: { files: [iconFile("f1", "data:image/svg+xml,a")], assignments: { phone: "f1" } },
        },
      },
    })
    assert.deepEqual(result.settings.icons.customFamilies, {})
    assert.match(result.errors[0], /^icons\.customFamilies\.menu\.assignments\.phone: unknown/)
  })

  it("picks a Google font or the uploaded family, nothing else", () => {
    const settings = patched(defaults(), { typography: { font: "Raleway" } })
    assert.equal(settings.typography.font, "Raleway")

    const result = applySettingsPatch(settings, { typography: { font: "Comic Sans" } })
    assert.equal(result.settings.typography.font, "Raleway")
    assert.match(result.errors[0], /^typography\.font: expected one of "Open Sans"/)
    assert.equal(GOOGLE_FONTS.length, 9)
  })

  it("uses an uploaded family, moving the weights it lacks to the closest", () => {
    const result = applySettingsPatch(defaults(), {
      typography: { customFont: brandSans(400, 700) },
    })

    assert.deepEqual(result.errors, [])
    assert.equal(result.settings.typography.font, "Brand Sans")
    assert.equal(result.settings.typography.roles.headings.weight, 700)
    assert.deepEqual(result.adjusted, [
      "typography.roles.headings.weight: 800 moved to 700 (Brand Sans has 400, 700)",
    ])

    // A weight the family does not have is refused, one it has is taken.
    const refused = applySettingsPatch(result.settings, {
      typography: { roles: { body: { weight: 600 } } },
    })
    assert.equal(refused.settings.typography.roles.body.weight, 400)
    assert.match(refused.errors[0], /^typography\.roles\.body\.weight: Brand Sans has no 600/)
    const taken = patched(result.settings, { typography: { roles: { body: { weight: 700 } } } })
    assert.equal(taken.typography.roles.body.weight, 700)
  })

  it("switches between the family and a default font", () => {
    let settings = patched(defaults(), { typography: { customFont: brandSans(400) } })
    settings = patched(settings, { typography: { font: "Inter" } })
    settings = patched(settings, { typography: { roles: { headings: { weight: 800 } } } })
    assert.equal(settings.typography.roles.headings.weight, 800)

    const result = applySettingsPatch(settings, { typography: { font: "Brand Sans" } })
    assert.equal(result.settings.typography.font, "Brand Sans")
    assert.equal(result.settings.typography.roles.headings.weight, 400)
  })

  it("goes back to the default font when the family in use is removed", () => {
    const settings = patched(defaults(), { typography: { customFont: brandSans(400, 700) } })
    const removed = patched(settings, { typography: { customFont: null } })
    assert.equal(removed.typography.customFont, null)
    assert.equal(removed.typography.font, "Open Sans")
  })

  it("refuses an uploaded family without files or with a weight twice", () => {
    const empty = applySettingsPatch(defaults(), {
      typography: { customFont: { family: "Brand Sans", files: [] } },
    })
    assert.match(empty.errors[0], /^typography\.customFont\.files: expected at least one/)
    const twice = applySettingsPatch(defaults(), {
      typography: { customFont: { family: "Brand Sans", files: [fontFile(400), fontFile(400)] } },
    })
    assert.match(twice.errors[0], /^typography\.customFont\.files\.1\.weight: 400 is given twice/)
    assert.equal(twice.settings.typography.customFont, null)
    assert.equal(twice.settings.typography.font, "Open Sans")
  })
})

describe("changedPaths", () => {
  it("lists only the settings that differ, each by its own path", () => {
    const after = defaults()
    after.colors.primary = "#EA1717"
    after.layout.columns = 4
    after.icons.familyStyles.menu.color = "#003DA5"
    after.typography.roles.body.weight = 700

    assert.deepEqual(changedPaths(defaults(), after), [
      "colors.primary",
      "layout.columns",
      "icons.familyStyles.menu.color",
      "typography.roles.body.weight",
    ])
    assert.deepEqual(changedPaths(defaults(), defaults()), [])
  })

  it("takes the custom pin, a replaced family and the uploaded font whole", () => {
    const before = defaults()
    before.icons.customPin = { name: "old", src: "data:image/svg+xml,<a/>" }
    const after = defaults()
    after.icons.customPin = { name: "new", src: "data:image/svg+xml,<a/>" }
    after.icons.customFamilies = {
      menu: { files: [iconFile("f1", "data:a")], assignments: { map: "f1" } },
    }
    after.typography.customFont = brandSans(400)

    assert.deepEqual(changedPaths(before, after), [
      "icons.customPin",
      "icons.customFamilies.menu",
      "typography.customFont",
    ])
  })

  it("finds no change in a whole setting whose keys were set in another order", () => {
    const before = defaults()
    before.typography.customFont = brandSans(400)
    const after = defaults()
    const [file] = brandSans(400).files
    after.typography.customFont = {
      files: [
        {
          src: file.src,
          format: file.format,
          weight: file.weight,
          size: file.size,
          name: file.name,
        },
      ],
      family: "Brand Sans",
    }
    assert.deepEqual(changedPaths(before, after), [])
  })

  it("finds no change in a family holding the same images in another order", () => {
    const file = iconFile("f1", "data:a")
    const other = iconFile("f2", "data:b")
    const before = defaults()
    before.icons.customFamilies = {
      menu: { files: [file, other], assignments: { map: "f1", directory: "f2" } },
    }
    const after = defaults()
    after.icons.customFamilies = {
      menu: { files: [other, { ...file, id: "f3" }], assignments: { directory: "f2", map: "f3" } },
    }
    assert.deepEqual(changedPaths(before, after), [])
  })
})

describe("applyChangesToOther", () => {
  /** The other product, with an icons color of its own. */
  const ownDirectory = (): AppearanceSettings => {
    const settings = defaults()
    settings.colors.icons = "#12B76A"
    return settings
  }

  it("copies only the changed setting, keeping the rest of the other style", () => {
    const edited = defaults()
    edited.colors.primary = "#EA1717"

    const other = applyChangesToOther(ownDirectory(), edited, changedPaths(defaults(), edited))

    assert.deepEqual(other.colors, {
      ...APPEARANCE_DEFAULTS.colors,
      primary: "#EA1717",
      icons: "#12B76A",
    })
  })

  it("keeps adding each change on top of what the other product has", () => {
    let other = ownDirectory()
    let before = defaults()
    for (const patch of [
      { colors: { primary: "#EA1717" } },
      { layout: { columns: 4, rows: 2 } },
      { icons: { pinShape: "hexagon" } },
    ]) {
      const { settings: edited, changed } = applySettingsPatch(before, patch)
      other = applyChangesToOther(other, edited, changed)
      before = edited
    }
    assert.equal(other.colors.icons, "#12B76A")
    assert.equal(other.colors.primary, "#EA1717")
    assert.equal(other.layout.columns, 4)
    assert.equal(other.layout.rows, 2)
    assert.equal(other.icons.pinShape, "hexagon")
  })

  it("copies a reset only where it changes the edited product", () => {
    const before = defaults()
    before.colors.primary = "#EA1717"
    const other = ownDirectory()
    other.colors.primary = "#EA1717"

    const next = applyChangesToOther(other, defaults(), changedPaths(before, defaults()))

    assert.deepEqual(next.colors, { ...APPEARANCE_DEFAULTS.colors, icons: "#12B76A" })
  })

  it("copies a replaced or removed custom pin whole, and removes a family the edited one lost", () => {
    const pin = { name: "brand", src: "data:image/svg+xml,<svg/>" }
    const { settings: edited, changed } = applySettingsPatch(defaults(), {
      icons: { customPin: pin },
    })
    const withPin = applyChangesToOther(ownDirectory(), edited, changed)
    assert.deepEqual(withPin.icons.customPin, pin)
    assert.equal(withPin.icons.pinShape, "custom")

    const removed = applySettingsPatch(edited, { icons: { customPin: null } })
    assert.equal(
      applyChangesToOther(withPin, removed.settings, removed.changed).icons.customPin,
      null
    )

    const family = { files: [iconFile("f1", "data:a")], assignments: { map: "f1" } }
    const before = defaults()
    before.icons.customFamilies = { menu: family }
    const other = cloneSettings(before)
    const next = applyChangesToOther(other, defaults(), changedPaths(before, defaults()))
    assert.deepEqual(next.icons.customFamilies, {})
    assert.deepEqual(other.icons.customFamilies, { menu: family })
  })

  it("moves the weights the other product lacks in a font copied to it", () => {
    const other = ownDirectory()
    other.typography.roles.body.weight = 600
    const { settings: edited, changed } = applySettingsPatch(defaults(), {
      typography: { customFont: brandSans(400, 700) },
    })

    const next = applyChangesToOther(other, edited, changed)

    assert.equal(next.typography.font, "Brand Sans")
    assert.equal(next.typography.roles.headings.weight, 700)
    assert.equal(next.typography.roles.body.weight, 700)
    assert.equal(next.colors.icons, "#12B76A")
  })
})

describe("preview: store pins", () => {
  const CENTER = { lat: -33.4, lng: -70.6 }
  const place = (id: string, changes: Partial<PinStoreInput> = {}): PinStoreInput => ({
    id,
    name: `Store ${id}`,
    position: CENTER,
    floorId: "f1",
    ...changes,
  })

  it("keeps named places with a position, leaving the venues out", () => {
    const stores = pickPinStores(
      [
        place("a", { name: "Zara" }),
        place("venue", { isParentPlace: true }),
        place("nameless", { name: "  " }),
        place("nowhere", { position: null }),
      ],
      CENTER,
      "f1"
    )
    assert.deepEqual(stores, [
      {
        id: "a",
        name: "Zara",
        icon: PREVIEW_STORE_ICON,
        position: CENTER,
        floorId: "f1",
        logo: null,
        categoryIcon: null,
      },
    ])
  })

  it("keeps the logo, the category's icon and the family icon it stands for", () => {
    const [store] = pickPinStores(
      [place("a", { logo: " https://cdn.example/logo.png ", categoryGlyph: "utensils" })],
      CENTER,
      "f1"
    )
    assert.equal(store.logo, "https://cdn.example/logo.png")
    assert.deepEqual(store.icon, ["far", "utensils"])
    assert.equal(store.categoryIcon, "food")

    const [unknown] = pickPinStores(
      [place("b", { categoryGlyph: "unicorn" })],
      CENTER,
      "f1",
      4,
      (prefix, name) => prefix === "far" && name === "bath"
    )
    assert.deepEqual(unknown.icon, PREVIEW_STORE_ICON)
  })

  it("puts the stores nearest the position first, on the floor shown", () => {
    const stores = [
      place("far", { position: { lat: CENTER.lat + 0.01, lng: CENTER.lng } }),
      place("near", { position: { lat: CENTER.lat + 0.001, lng: CENTER.lng } }),
      place("nearest"),
      place("other floor", { floorId: "f2" }),
      place("duplicated floor key", {
        floorId: "f1__2",
        position: { lat: CENTER.lat + 0.005, lng: CENTER.lng },
      }),
    ]
    const ids = (floor: string, count?: number) =>
      pickPinStores(stores, CENTER, floor, count).map((store) => store.id)

    assert.deepEqual(ids("f1"), ["nearest", "near", "duplicated floor key", "far"])
    assert.deepEqual(ids("f1", 2), ["nearest", "near"])
    assert.deepEqual(ids("f2"), ["other floor"])
    // None on that floor: the nearest stores stand in.
    assert.deepEqual(ids("unknown", 3), ["nearest", "other floor", "near"])
  })

  for (const [glyph, iconId] of [
    ["utensils", "food"],
    ["plate-utensils", "food"],
    ["restroom-simple", "restrooms"],
    ["bath", "restrooms"],
    ["car", "parking"],
    ["square-parking", "parking"],
    ["building-columns", "bank"],
    ["paint-roller", "paint"],
    ["cards", null],
    ["bag-shopping", null],
    ["", null],
    [undefined, null],
  ] as const) {
    it(`ties the category glyph ${JSON.stringify(glyph)} to ${iconId}`, () => {
      assert.equal(categoryFamilyIconOf(glyph), iconId)
    })
  }

  it("shows the logo, the client's icon or the glyph per map icon source", () => {
    const food = { logo: "https://cdn.example/logo.png", categoryIcon: "food" }
    const withSource = (patch: unknown) => patched(defaults(), patch)

    assert.equal(pinImageOf(food, defaults()), null)

    const logos = withSource({ icons: { mapIconSource: "storeLogos" } })
    assert.deepEqual(pinImageOf(food, logos), { src: "https://cdn.example/logo.png", kind: "logo" })
    assert.equal(pinImageOf({ ...food, logo: null }, logos), null)

    const custom = withSource({
      icons: {
        mapIconSource: "custom",
        customFamilies: {
          categories: {
            files: [iconFile("f1", "data:image/svg+xml,food", "food.svg")],
            assignments: { food: "f1" },
          },
        },
      },
    })
    assert.deepEqual(pinImageOf(food, custom), { src: "data:image/svg+xml,food", kind: "icon" })
    assert.equal(pinImageOf({ ...food, categoryIcon: "bank" }, custom), null)
    assert.equal(pinImageOf({ ...food, categoryIcon: null }, custom), null)
    assert.equal(pinImageOf(food, withSource({ icons: { mapIconSource: "custom" } })), null)
  })
})

describe("preview: home tiles", () => {
  const grid = (columns: number, rows: number) => patched(defaults(), { layout: { columns, rows } })
  const knownIcons = new Set(["fas:store", "far:utensils", "fas:shirt"])
  const hasIcon = (prefix: string, name: string) => knownIcons.has(`${prefix}:${name}`)

  it("repeats the samples to fill a grid larger than them, with unique ids", () => {
    const tiles = sampleTiles(grid(5, 4))
    assert.equal(tiles.length, 20)
    assert.equal(new Set(tiles.map((tile) => tile.id)).size, 20)
    assert.equal(tiles[SAMPLE_PREVIEW_TILES.length].labelKey, SAMPLE_PREVIEW_TILES[0].labelKey)
    assert.equal(tiles[0].label, "Baños")
    assert.equal(sampleTiles(grid(1, 1), "en")[0].label, "Restrooms")
    assert.equal(sampleTiles(defaults()).length, 9)
  })

  it("keeps the SDK menu's categories in order with their own name and icon", () => {
    const tiles = sdkMenuTiles(
      [
        { id: "1", name: " Food ", type: "Place", icon: "utensils", iconPrefix: "far" },
        { id: "2", name: "Fashion", type: "Place", icon: "shirt" },
        { id: "3", name: "  ", type: "Place" },
        { id: "4", type: "Place" },
      ],
      hasIcon
    )
    assert.deepEqual(tiles, [
      { id: "1", label: "Food", icon: ["far", "utensils"] },
      { id: "2", label: "Fashion", icon: ["fas", "shirt"] },
    ])
  })

  for (const [type, extra, expected] of [
    ["Place", { icon: "logo-mall", iconPrefix: "fak" }, "store"],
    ["Place", { icon: "unicorn-x" }, "store"],
    ["Nested", {}, "folder"],
    ["Text", {}, "circle-info"],
    ["Url", {}, "link"],
    ["Phone", {}, "phone"],
    ["Something new", {}, "store"],
  ] as const) {
    it(`gives a ${type} category ${JSON.stringify(extra)} the ${expected} icon`, () => {
      const [tile] = sdkMenuTiles([{ id: "1", name: "Category", type, ...extra }], hasIcon)
      assert.deepEqual(tile.icon, ["fas", expected])
    })
  }

  it("suggests an icon from the category name, shopping when nothing matches", () => {
    assert.equal(suggestCategoryIcon("Calzado"), "shoe-prints")
    assert.equal(suggestCategoryIcon("Patio de comidas"), "utensils")
    assert.equal(suggestCategoryIcon("Baños"), "restroom")
    assert.equal(suggestCategoryIcon("Estacionamiento"), "square-parking")
    assert.equal(suggestCategoryIcon("Zzz"), "bag-shopping")
    assert.equal(suggestCategoryIcon(""), "bag-shopping")
  })

  const item = (id: string, extra: Partial<DirectoryMenuItem> = {}): DirectoryMenuItem => ({
    id,
    type: "section",
    key: { es: "Calzado", en: "Shoes", default: "Calzado" },
    child_properties: [],
    ...extra,
  })

  it("draws nothing without categories", () => {
    assert.deepEqual(directoryTiles([], defaults(), "es"), [])
  })

  it("resolves each tile: icon, photo, SVG, text or name", () => {
    const tiles = directoryTiles(
      [
        item("a", { iconMode: "system", icon: "shirt", iconPrefix: "far" }),
        item("b", { iconMode: "image", logo: "https://cdn.test/b.jpg" }),
        item("c", { iconMode: "svg", logo: "data:image/svg+xml,c" }),
        item("d", { iconMode: "svg" }),
        item("e", { iconMode: "text", iconText: "WC" }),
        item("f", { iconMode: "none" }),
        item("g"),
        item("h", { icon: "star", iconPrefix: "fas" }),
      ],
      defaults(),
      "es"
    )
    assert.deepEqual(
      tiles.map((tile) => tile.kind),
      // An SVG tile without its file draws the photo placeholder.
      ["glyph", "photo", "svg", "photo", "text", "name", "glyph", "glyph"]
    )
    assert.deepEqual(tiles[0].icon, ["far", "shirt"])
    assert.equal(tiles[1].src, "https://cdn.test/b.jpg")
    assert.equal(tiles[2].src, "data:image/svg+xml,c")
    assert.equal(tiles[3].src, null)
    assert.equal(tiles[4].text, "WC")
    // A Default tile without an icon gets the one its name suggests; one set in Channel setup stays.
    assert.deepEqual(tiles[6].icon, ["far", "shoe-prints"])
    assert.deepEqual(tiles[7].icon, ["fas", "star"])
    assert.equal(tiles[0].name, "Calzado")
  })

  it("draws Default tiles as the tile style says", () => {
    const items = [item("a"), item("b", { logo: "https://cdn.test/logo.png" })]
    const kinds = (tileStyle: string) =>
      directoryTiles(items, patched(defaults(), { directory: { tileStyle } }), "es").map((tile) => [
        tile.kind,
        tile.src,
      ])
    assert.deepEqual(kinds("image"), [
      ["photo", null],
      ["photo", "https://cdn.test/logo.png"],
    ])
    assert.deepEqual(kinds("name"), [
      ["name", null],
      ["name", null],
    ])
  })

  it("names each tile in the language shown, else in the default language", () => {
    const items = [
      item("a"),
      item("b", { key: { es: "Moda", default: "Moda" } }),
      item("c", { key: "Legacy" }),
    ]
    assert.deepEqual(
      directoryTiles(items, defaults(), "en", { defaultLanguage: "es" }).map((tile) => tile.name),
      ["Shoes", "Moda", "Legacy"]
    )
  })

  it("stands in for an icon the library cannot draw", () => {
    const [tile] = directoryTiles(
      [item("a", { iconMode: "system", icon: "brand", iconPrefix: "fak" })],
      defaults(),
      "es",
      { hasIcon: () => false }
    )
    assert.deepEqual(tile.icon, DIRECTORY_FALLBACK_ICON)
  })

  it('fills the last cell with "More" when the categories outnumber the cells', () => {
    const items = Array.from({ length: 5 }, (_, index) => item(`c${index}`, { iconMode: "none" }))
    assert.deepEqual(
      directoryTiles(items, grid(5, 1), "es").map((tile) => tile.id),
      ["c0", "c1", "c2", "c3", "c4"]
    )
    const tiles = directoryTiles(items, grid(2, 2), "es")
    assert.deepEqual(
      tiles.map((tile) => tile.id),
      ["c0", "c1", "c2", DIRECTORY_MORE_TILE_ID]
    )
    assert.equal(tiles[3].kind, "more")
  })
})

describe("welcome message", () => {
  it("reads a legacy text that is already a dict by language", () => {
    const read = readWelcome({ logo: "media-1", text: { es: "Hola", default: "" } }, "es")
    assert.deepEqual(read, { byLang: { es: "Hola", default: "" }, logo: "media-1" })
  })

  it("reads text and translations, the translations winning for their language", () => {
    const read = readWelcome({ text: "Bienvenido", translations: { en: "Welcome" } }, "es")
    assert.deepEqual(read.byLang, { en: "Welcome", es: "Bienvenido" })
  })

  it("reads a bare string as the default language's text", () => {
    assert.deepEqual(readWelcome("Hola", "es"), { byLang: { es: "Hola" } })
  })

  it("writes text in the default language, translations without empty ones, and the logo", () => {
    assert.deepEqual(
      writeWelcome({ byLang: { es: "Hola", en: "Hi", pt: " " }, logo: "media-1" }, "es"),
      { text: "Hola", translations: { es: "Hola", en: "Hi" }, logo: "media-1" }
    )
  })

  it("writes null when nothing is left", () => {
    assert.equal(writeWelcome({ byLang: { es: "" } }, "es"), null)
  })
})
