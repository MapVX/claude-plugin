// Starlight route middleware: adds the site's base to the hero's buttons. Their links live in the
// frontmatter, which rehypeBase does not see, and Starlight renders them as written.
import { defineRouteMiddleware } from "@astrojs/starlight/route-data"
import { withBase } from "./lib/rehypeBase.mjs"

export const onRequest = defineRouteMiddleware(({ locals }) => {
  for (const action of locals.starlightRoute.entry.data.hero?.actions ?? []) {
    action.link = withBase(import.meta.env.BASE_URL, action.link)
  }
})
