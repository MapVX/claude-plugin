import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import { API_URLS, SIGN_IN, type Environment } from "../server/config.ts"

const AUTH_JS = path.join(path.dirname(fileURLToPath(import.meta.url)), "../plugin/viewer/auth.js")

/** Stands for any part of the page: every property and call answers another one. */
const anything = (): unknown => {
  const target = () => undefined
  return new Proxy(target, {
    get: (_, property) => (property === Symbol.iterator ? [][Symbol.iterator] : anything()),
    set: () => true,
    apply: () => anything(),
    construct: () => anything() as object,
  })
}

/** Signs an invented person in and returns the options the viewer starts the SDK with. */
const sdkOptions = async (environment: Environment): Promise<Record<string, unknown>> => {
  const calls: Record<string, unknown>[] = []
  const auth = {
    app: { options: { projectId: "invented" } },
    config: {},
    authStateReady: async () => undefined,
    currentUser: {
      email: "person@example.com",
      getIdToken: async () => "id-token",
      getIdTokenResult: async () => ({ claims: {} }),
    },
  }
  const storage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }
  const window = {
    MapVXFirebase: new Proxy(
      {},
      {
        get: (_, name) => {
          if (name === "getRedirectResult") return async () => null
          if (name === "initializeAuth" || name === "getAuth") return () => auth
          return () => ({})
        },
      }
    ),
    MapVX: {
      initializeSDK: (_key: string, options: Record<string, unknown>) => {
        calls.push(options)
        return {}
      },
    },
  }
  const me = { userSpaces: [{ client: { id: "uuid", firebaseId: "client", name: "Invented" } }] }
  const context = vm.createContext({
    window,
    document: anything(),
    location: new URL("http://localhost:47821/"),
    localStorage: storage,
    sessionStorage: storage,
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ data: me }) }),
    AbortSignal,
    URL,
    URLSearchParams,
    console,
  })
  vm.runInContext(await readFile(AUTH_JS, "utf8"), context)
  await (
    window as unknown as { MapVXAccount: { connect(s: unknown): Promise<unknown> } }
  ).MapVXAccount.connect({
    environment,
    apiUrl: API_URLS[environment] ?? null,
    lang: "es",
    signIn: SIGN_IN[environment],
  })
  assert.equal(calls.length, 1)
  return calls[0]
}

describe("the viewer's SDK", () => {
  it("should read /api/portal from the production portal backend, not the SDK's default host", async () => {
    const options = await sdkOptions("production")
    assert.equal(options.portalApiUrl, "https://api-portal.mapvx.app")
    assert.equal(options.authToken, "id-token")
    assert.equal("apiUrl" in options, false)
  })

  it("should keep staging on its own hosts", async () => {
    const options = await sdkOptions("staging")
    assert.equal(options.portalApiUrl, "https://portal.mapvx.dev")
    assert.equal(options.apiUrl, "https://api.mapvx.dev")
  })
})
