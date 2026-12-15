// @ts-check
// Documentation site of the MapVX Claude Code plugin, served from docs.mapvx.app.
//
// DOCS_BASE picks where it lives: /claude-plugin/ (default, what main publishes) or
// /develop/claude-plugin/ (a preview). Every internal link is written root-relative to the site
// (`/guides/security/`) and gets the base here, in the sidebar, in the content (rehypeBase) and in
// the home page's buttons (src/routeData.ts), so the same sources serve both places.
import starlight from "@astrojs/starlight"
import { defineConfig } from "astro/config"
import { readFileSync } from "node:fs"
import { rehypeBase } from "./src/lib/rehypeBase.mjs"

const base = process.env.DOCS_BASE ?? "/claude-plugin/"
const reference = JSON.parse(
  readFileSync(new URL("./src/generated/reference.json", import.meta.url), "utf8")
)
// The pages had Spanish paths (/casos/rutas/) until December 2026: each old path, in both
// languages, sends to its English one, so links already shared keep working.
const oldPaths = JSON.parse(
  readFileSync(new URL("./src/data/redirects.json", import.meta.url), "utf8")
)
/** @type {(tool: { name: string }) => string} */
const nameOf = ({ name }) => name
const redirects = Object.fromEntries(
  [
    ...Object.entries(oldPaths),
    ...["", "/en"].flatMap((lang) => [
      ...reference.tools
        .map(nameOf)
        .map((/** @type {string} */ name) => [
          `${lang}/referencia/herramientas/${name}`,
          `${lang}/reference/tools/${name}`,
        ]),
      ...reference.skills
        .map(nameOf)
        .map((/** @type {string} */ name) => [
          `${lang}/referencia/skills/${name}`,
          `${lang}/reference/skills/${name}`,
        ]),
    ]),
  ].map(([from, to]) => [`${from}/`, `${base.replace(/\/$/, "")}${to}/`])
)

export default defineConfig({
  site: "https://docs.mapvx.app",
  base,
  trailingSlash: "always",
  redirects,
  build: { format: "directory" },
  markdown: { rehypePlugins: [[rehypeBase, { base }]] },
  integrations: [
    starlight({
      title: { es: "Plugin de Claude Code", en: "Claude Code plugin" },
      description:
        "El plugin de MapVX para Claude Code: el mapa junto a la conversación, rutas, métricas y personalización en el chat, auditorías y mapeo de pisos con IA.",
      favicon: "/favicon.svg",
      defaultLocale: "root",
      // Spanish at the root (/claude-plugin/…), English under /en/. Every page has its pair: the
      // English pages mirror the Spanish paths (src/content/docs/en/, src/pages/en/).
      locales: {
        root: { label: "Español", lang: "es" },
        en: { label: "English", lang: "en" },
      },
      customCss: ["./src/styles/mapvx.css"],
      components: { SiteTitle: "./src/components/SiteTitle.astro" },
      routeMiddleware: "./src/routeData.ts",
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/MapVX/claude-plugin",
        },
      ],
      lastUpdated: false,
      pagination: true,
      sidebar: [
        { label: "Inicio", translations: { en: "Home" }, link: "/" },
        {
          label: "Primeros pasos",
          translations: { en: "Getting started" },
          items: [
            {
              label: "Instalar en la app de escritorio",
              translations: { en: "Install in the desktop app" },
              link: "/get-started/app/",
            },
            {
              label: "Instalar en la consola",
              translations: { en: "Install in the terminal" },
              link: "/get-started/terminal/",
            },
            {
              label: "Iniciar sesión en el viewer",
              translations: { en: "Sign in to the viewer" },
              link: "/get-started/sign-in/",
            },
            {
              label: "Autorizar el conector",
              translations: { en: "Authorize the connector" },
              link: "/get-started/connector/",
            },
            {
              label: "App de escritorio y consola",
              translations: { en: "Desktop app and terminal" },
              link: "/get-started/app-and-terminal/",
            },
          ],
        },
        {
          label: "Casos de uso",
          translations: { en: "Use cases" },
          items: [
            {
              label: "Uso y analítica",
              translations: { en: "Usage and analytics" },
              items: [
                {
                  label: "Obtén los datos de uso",
                  translations: { en: "Get your usage data" },
                  link: "/use-cases/usage-data/",
                },
                {
                  label: "Descubre qué buscan",
                  translations: { en: "Find out what people search for" },
                  link: "/use-cases/searches/",
                },
                {
                  label: "Revisa qué caminos recorren",
                  translations: { en: "See which routes people take" },
                  link: "/use-cases/routes-taken/",
                },
                {
                  label: "Prepara el informe del trimestre",
                  translations: { en: "Prepare the quarterly report" },
                  link: "/use-cases/client-report/",
                },
              ],
            },
            {
              label: "Campañas y personalización",
              translations: { en: "Campaigns and personalization" },
              items: [
                {
                  label: "Crea campañas de publicidad",
                  translations: { en: "Create ad campaigns" },
                  link: "/use-cases/ad-campaigns/",
                },
                {
                  label: "Personaliza kioscos y QR",
                  translations: { en: "Personalize kiosks and QR" },
                  link: "/use-cases/personalize/",
                },
                {
                  label: "Crea y publica un evento",
                  translations: { en: "Create and publish an event" },
                  link: "/use-cases/events/",
                },
              ],
            },
            {
              label: "Contenido de tus lugares",
              translations: { en: "Your places' content" },
              items: [
                {
                  label: "Carga locales desde una planilla",
                  translations: { en: "Load stores from a spreadsheet" },
                  link: "/use-cases/load-stores/",
                },
                {
                  label: "Completa las fichas a medias",
                  translations: { en: "Complete half-filled records" },
                  link: "/use-cases/complete-records/",
                },
                {
                  label: "Traduce las fichas",
                  translations: { en: "Translate the records" },
                  link: "/use-cases/translate-records/",
                },
                {
                  label: "Muestra un local en borrador",
                  translations: { en: "Show a draft store" },
                  link: "/use-cases/show-draft/",
                },
              ],
            },
            {
              label: "Tu mapa",
              translations: { en: "Your map" },
              items: [
                {
                  label: "Encuentra y muestra lugares",
                  translations: { en: "Find and show places" },
                  link: "/use-cases/find-places/",
                },
                {
                  label: "Muestra rutas accesibles",
                  translations: { en: "Show accessible routes" },
                  link: "/use-cases/accessible-routes/",
                },
                {
                  label: "Audita tu mapa",
                  translations: { en: "Audit your map" },
                  link: "/use-cases/audit-map/",
                },
                {
                  label: "Mapea un piso con IA",
                  translations: { en: "Map a floor with AI" },
                  link: "/use-cases/map-a-floor/",
                },
                {
                  label: "Compara los pisos",
                  translations: { en: "Compare floors" },
                  link: "/use-cases/compare-floors/",
                },
                {
                  label: "Resuelve una ruta con escalera",
                  translations: { en: "Fix a route with stairs" },
                  link: "/use-cases/route-with-stairs/",
                },
                {
                  label: "Ajusta los pisos y los idiomas",
                  translations: { en: "Adjust floors and languages" },
                  link: "/use-cases/floors/",
                },
              ],
            },
            {
              label: "Operación (staff de MapVX)",
              translations: { en: "Operations (MapVX staff)" },
              items: [
                {
                  label: "Revisa el Sync Center",
                  translations: { en: "Review the Sync Center" },
                  link: "/use-cases/sync-center/",
                },
                {
                  label: "Investiga los errores de ruta",
                  translations: { en: "Investigate route errors" },
                  link: "/use-cases/route-errors/",
                },
                {
                  label: "Administra las API keys",
                  translations: { en: "Manage API keys" },
                  link: "/use-cases/api-keys/",
                },
              ],
            },
            {
              label: "Desarrollo",
              translations: { en: "Development" },
              items: [
                {
                  label: "Integra tu mapa en tu app",
                  translations: { en: "Put your map in your app" },
                  link: "/use-cases/integrate-sdk/",
                },
                {
                  label: "Depura un mapa que no carga",
                  translations: { en: "Debug a map that does not load" },
                  link: "/use-cases/debug-sdk/",
                },
              ],
            },
          ],
        },
        {
          label: "Guías",
          translations: { en: "Guides" },
          items: [
            {
              label: "Seguridad y reglas de uso",
              translations: { en: "Security and rules of use" },
              link: "/guides/security/",
            },
            {
              label: "Solución de problemas",
              translations: { en: "Troubleshooting" },
              link: "/guides/troubleshooting/",
            },
          ],
        },
        {
          label: "Referencia",
          translations: { en: "Reference" },
          items: [
            {
              label: "Herramientas",
              translations: { en: "Tools" },
              link: "/reference/tools/",
            },
            {
              label: "Una por una",
              translations: { en: "One by one" },
              collapsed: true,
              items: reference.tools.map((/** @type {{name: string}} */ tool) => ({
                label: tool.name,
                link: `/reference/tools/${tool.name}/`,
              })),
            },
            { label: "Skills", translations: { en: "Skills" }, link: "/reference/skills/" },
            ...reference.skills.map((/** @type {{name: string}} */ skill) => ({
              label: `· ${skill.name}`,
              link: `/reference/skills/${skill.name}/`,
            })),
            {
              label: "Agente map-expert",
              translations: { en: "map-expert agent" },
              link: "/reference/agent/",
            },
            {
              label: "Reglas de uso",
              translations: { en: "Rules of use" },
              link: "/reference/rules/",
            },
            {
              label: "Configuración",
              translations: { en: "Configuration" },
              link: "/reference/configuration/",
            },
          ],
        },
      ],
    }),
  ],
})
