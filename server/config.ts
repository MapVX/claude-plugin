export type Environment = "production" | "staging"

export interface ViewerConfig {
  readonly environment: Environment
  readonly lang: string
  /** Preferred local port; `0` asks the system for a free one (tests). */
  readonly port: number
}

export const DEFAULT_PORT = 47821
export const DEFAULT_LANG = "es"

/**
 * API host per environment. Production is the SDK's own default, so nothing is
 * overridden there.
 */
export const API_URLS: Readonly<Record<Environment, string | undefined>> = {
  production: undefined,
  staging: "https://api.mapvx.dev",
}

/**
 * The `MAPVX_*` variables are optional and the plugin's manifest does not declare them: the Claude
 * desktop app refuses to start a server whose manifest needs plugin settings. Empty, or an
 * unsubstituted `${...}` template, means "not set".
 */
const optionValue = (value: string | undefined): string => {
  const trimmed = (value ?? "").trim()
  return trimmed.startsWith("${") ? "" : trimmed
}

const portOf = (value: string): number => {
  const port = Number(value)
  return Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : DEFAULT_PORT
}

export const readConfig = (env: NodeJS.ProcessEnv = process.env): ViewerConfig => ({
  environment: optionValue(env.MAPVX_ENVIRONMENT) === "staging" ? "staging" : "production",
  lang: optionValue(env.MAPVX_LANG) || DEFAULT_LANG,
  port: portOf(optionValue(env.MAPVX_VIEWER_PORT)),
})

/** The public Firebase web config of a portal project: identifies the project, grants nothing. */
export interface FirebaseWebConfig {
  readonly apiKey: string
  readonly authDomain: string
  readonly projectId: string
  readonly appId: string
}

/** What the viewer needs to sign a person in and list their clients. */
export interface SignInConfig {
  readonly firebase: FirebaseWebConfig
  /** Clients portal API, ending in `/api`; `GET /users/me` lists the person's clients. */
  readonly portalApiUrl: string
}

/**
 * Same projects and hosts as the clients portal (`clients-portal/src/environments`),
 * so a person signs in with the account they already use there.
 */
export const SIGN_IN: Readonly<Record<Environment, SignInConfig>> = {
  production: {
    firebase: {
      apiKey: "AIzaSyBihiog44tEqhXm1cWbP58UYRcgGDIxX7Q",
      authDomain: "mapvx-16d19.firebaseapp.com",
      projectId: "mapvx-16d19",
      appId: "1:258427268988:web:6e6fdccbe9f077e9bf3ef9",
    },
    // The portal backend (backend-mono), as the MapVX portal web app uses it.
    portalApiUrl: "https://api-portal.mapvx.app/api",
  },
  staging: {
    firebase: {
      apiKey: "AIzaSyCn6lUAU9Q7cYRAgdXM_uTQR6xUoanYxa0",
      authDomain: "stage-portal-49845.firebaseapp.com",
      projectId: "stage-portal-49845",
      appId: "1:371733201759:web:fcd93836c93e4e552a2cea",
    },
    portalApiUrl: "https://portal.mapvx.dev/api",
  },
}
