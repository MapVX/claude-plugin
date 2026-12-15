// Personalization (the portal's "Personalización — Kioscos y pantallas"): reads what a map's
// kiosks (product `totem`) and QR directory (product `directory`) look like, from the portal's
// configuration layers, as the signed-in person (MapVX staff: the portal keeps these routes to
// staff). It reads only; drafts are written by the MapVX agent connector.
//
// Where it lives (backend-mono, configurationAdmin): each map has one layer per product. The theme
// is that layer's `css_customization` (theme name → object), replaced whole by the most specific
// layer that sets it; the Directory welcome text is `welcome_message`; the Directory categories
// are the layer's menu (the base layer's when the product has no layer).
;(() => {
  const PRODUCTS = ["totem", "directory"]

  const listOf = (value) => (Array.isArray(value) ? value : [])
  const objectOr = (value, fallback = null) =>
    value && typeof value === "object" && !Array.isArray(value) ? value : fallback

  /** The fields of a menu item a tile draws (the item's places and children stay out). */
  const tileItem = (item) => ({
    id: item.id,
    type: typeof item.type === "string" ? item.type : null,
    key: item.key ?? null,
    text: item.text ?? null,
    icon: typeof item.icon === "string" ? item.icon : null,
    iconPrefix: typeof item.iconPrefix === "string" ? item.iconPrefix : null,
    iconMode: typeof item.iconMode === "string" ? item.iconMode : null,
    iconText: typeof item.iconText === "string" ? item.iconText : null,
    logo: typeof item.logo === "string" ? item.logo : null,
    children: listOf(item.child_properties).length + listOf(item.child_places).length,
  })

  const menuOf = (detail) => {
    const menu = detail?.menu
    const items = Array.isArray(menu) ? menu : listOf(menu?.items)
    return { items: items.filter((item) => item && typeof item.id === "string").map(tileItem) }
  }

  const layerSummary = (layer) =>
    layer
      ? {
          id: layer.id,
          kind: layer.kind,
          name: layer.name ?? null,
          draftVersion: layer.draftVersion ?? null,
          liveVersion: layer.liveVersion ?? null,
        }
      : null

  /**
   * Reads both products of the map `placeFb` (the map's firebase id, as the connector's map_list
   * gives it): the theme with drafts and live, where it comes from, whether a draft changes it,
   * the welcome text, the languages and the Directory categories.
   */
  const read = async (portal, placeFb) => {
    if (!portal) throw new Error("Personalization needs the viewer signed in with a MapVX account.")
    const id = encodeURIComponent(placeFb)
    const effective = (product, includeDrafts) =>
      portal(`/config-layers/places/${id}/effective`, { body: { product, includeDrafts } })
    const [layers, ...resolved] = await Promise.all([
      portal(`/config-layers/places/${id}/layers`),
      ...PRODUCTS.flatMap((product) => [effective(product, true), effective(product, false)]),
    ])
    if (layers === null) {
      throw new Error(
        `The portal has no configuration for the map ${placeFb}. Pass the map's firebaseId from the connector's map_list.`
      )
    }
    const all = listOf(layers)
    const base = all.find((layer) => layer.kind === "base") ?? null
    const products = {}
    for (const [index, product] of PRODUCTS.entries()) {
      const withDrafts = objectOr(resolved[index * 2], {})
      const live = objectOr(resolved[index * 2 + 1], {})
      const layer =
        all.find((candidate) => candidate.kind === "product" && candidate.platform === product) ??
        null
      // The layer's draft and menu, or the base layer's menu when the product has none.
      const detail = await portal(
        `/config-layers/layers/${encodeURIComponent((layer ?? base)?.id ?? "")}`
      ).catch(() => null)
      const draft = layer ? (detail?.draft ?? null) : null
      const source = withDrafts.sources?.css_customization ?? null
      const sourceLayer = all.find((candidate) => candidate.id === source) ?? null
      const values = objectOr(withDrafts.values, {})
      products[product] = {
        layer: layerSummary(layer),
        theme: objectOr(values.css_customization),
        liveTheme: objectOr(live.values?.css_customization),
        themeSource: source === "default" || !sourceLayer ? (source ?? null) : sourceLayer.kind,
        // A variant (selected by api key, element or tag) sets the theme of some devices instead.
        overridden: sourceLayer?.kind === "variant",
        unpublished: Boolean(draft?.diff && "values.css_customization" in draft.diff),
        welcomeUnpublished: Boolean(draft?.diff && "values.welcome_message" in draft.diff),
        draftHash: draft?.hash ?? null,
        welcome: values.welcome_message ?? null,
        liveWelcome: live.values?.welcome_message ?? null,
        defaultLanguage:
          typeof values.default_language === "string" ? values.default_language : "es",
        languages: listOf(values.enabled_languages).filter((lang) => typeof lang === "string"),
        menu: { ...menuOf(detail), from: layer ? "product" : "base" },
      }
    }
    return { place: placeFb, products }
  }

  window.MapVXAppearance = { PRODUCTS, read }
})()
