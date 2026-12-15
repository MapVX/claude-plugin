// The site's two languages: Spanish at the root (/claude-plugin/…) and English under /en/
// (/claude-plugin/en/…). Pages in src/content/docs/en/ and src/pages/en/ mirror the Spanish ones
// path for path, so Starlight's language picker can switch between them.

export type Lang = "es" | "en"

export const LANGS: readonly Lang[] = ["es", "en"]

/** The language of the page being rendered, from Starlight's route or, failing that, the URL. */
export const langOf = (astro: { locals: unknown; url: URL }): Lang => {
  const route = (astro.locals as { starlightRoute?: { lang?: string } }).starlightRoute
  if (route?.lang) return route.lang.startsWith("en") ? "en" : "es"
  const base = import.meta.env.BASE_URL.replace(/\/$/, "")
  return astro.url.pathname.startsWith(`${base}/en/`) ? "en" : "es"
}

/** A path inside the site (`reference/tools/`), with the base and the language prefix. */
export const pathOf = (lang: Lang, path: string): string =>
  `${import.meta.env.BASE_URL}${lang === "en" ? "en/" : ""}${path.replace(/^\//, "")}`

/** Picks the text for a language from a pair. */
export const pick = <T>(lang: Lang, pair: { readonly es: T; readonly en: T }): T => pair[lang]
