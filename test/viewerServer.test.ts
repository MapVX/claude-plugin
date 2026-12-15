import assert from "node:assert/strict"
import http from "node:http"
import path from "node:path"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { readConfig, SIGN_IN } from "../server/config.ts"
import { isAllowedHost, isSameOrigin, keyMatches } from "../server/guards.ts"
import {
  contentSecurityPolicy,
  startViewerServer,
  type ViewerServer,
} from "../server/viewerServer.ts"

const viewerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../plugin/viewer")

interface Reply {
  status: number
  headers: http.IncomingHttpHeaders
  body: string
}

/** A raw request, so the test controls `Host` and `Origin` the way a browser or attacker would. */
const request = (
  port: number,
  route: string,
  headers: Record<string, string> = {}
): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: route,
        method: "GET",
        headers: { host: `localhost:${port}`, ...headers },
      },
      (res) => {
        let body = ""
        res.setEncoding("utf8")
        res.on("data", (chunk) => (body += chunk))
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }))
      }
    )
    req.on("error", reject)
    req.end()
  })

describe("guards", () => {
  describe("isAllowedHost", () => {
    it("should accept the loopback names on the bound port only", () => {
      assert.equal(isAllowedHost("localhost:4000", 4000), true)
      assert.equal(isAllowedHost("127.0.0.1:4000", 4000), true)
      assert.equal(isAllowedHost("localhost:4001", 4000), false)
      assert.equal(isAllowedHost("evil.example:4000", 4000), false)
      assert.equal(isAllowedHost(undefined, 4000), false)
    })
  })

  describe("isSameOrigin", () => {
    it("should accept a navigation and the viewer's own origin", () => {
      assert.equal(isSameOrigin({}, 4000), true)
      assert.equal(
        isSameOrigin({ origin: "http://localhost:4000", "sec-fetch-site": "same-origin" }, 4000),
        true
      )
    })

    it("should refuse another site", () => {
      assert.equal(isSameOrigin({ origin: "https://evil.example" }, 4000), false)
      assert.equal(isSameOrigin({ "sec-fetch-site": "cross-site" }, 4000), false)
      assert.equal(isSameOrigin({ origin: "http://localhost:4001" }, 4000), false)
    })
  })

  describe("keyMatches", () => {
    it("should accept the exact key only", () => {
      assert.equal(keyMatches("abc", "abc"), true)
      assert.equal(keyMatches("abd", "abc"), false)
      assert.equal(keyMatches("", "abc"), false)
      assert.equal(keyMatches(undefined, "abc"), false)
      assert.equal(keyMatches(["abc"], "abc"), false)
    })
  })
})

describe("readConfig", () => {
  it("should treat an unsubstituted plugin option as unset", () => {
    const config = readConfig({
      MAPVX_LANG: "${user_config.lang}",
      MAPVX_VIEWER_PORT: "${user_config.port}",
    })
    assert.equal(config.port, 47821)
    assert.equal(config.environment, "production")
    assert.equal(config.lang, "es")
  })

  it("should read the options the person set", () => {
    const config = readConfig({
      MAPVX_ENVIRONMENT: "staging",
      MAPVX_LANG: "en",
      MAPVX_VIEWER_PORT: "5000",
    })
    assert.deepEqual(config, { environment: "staging", lang: "en", port: 5000 })
  })

  it("should fall back to the default port when the value is out of range", () => {
    assert.equal(readConfig({ MAPVX_VIEWER_PORT: "80" }).port, 47821)
    assert.equal(readConfig({ MAPVX_VIEWER_PORT: "abc" }).port, 47821)
  })
})

describe("SIGN_IN", () => {
  it("should point each environment at its own Firebase project and portal API", () => {
    assert.equal(SIGN_IN.production.firebase.projectId, "mapvx-16d19")
    assert.equal(SIGN_IN.production.portalApiUrl, "https://api-portal.mapvx.app/api")
    assert.equal(SIGN_IN.staging.firebase.projectId, "stage-portal-49845")
    assert.equal(SIGN_IN.staging.portalApiUrl, "https://portal.mapvx.dev/api")
    for (const { firebase } of Object.values(SIGN_IN)) {
      assert.equal(firebase.authDomain, `${firebase.projectId}.firebaseapp.com`)
    }
  })
})

describe("contentSecurityPolicy", () => {
  const directives = (environment: "production" | "staging") =>
    new Map(
      contentSecurityPolicy(environment)
        .split("; ")
        .map((directive) => {
          const [name, ...sources] = directive.split(" ")
          return [name, sources] as const
        })
    )

  it("should allow Google's popup helper and nothing else outside the page for scripts", () => {
    assert.deepEqual(directives("production").get("script-src"), [
      "'self'",
      // WebAssembly for the 3D scene's decoders, not eval of scripts.
      "'wasm-unsafe-eval'",
      "https://apis.google.com",
    ])
  })

  it("should frame only the environment's own Firebase auth domain", () => {
    assert.deepEqual(directives("production").get("frame-src"), [
      "https://mapvx-16d19.firebaseapp.com",
    ])
    assert.deepEqual(directives("staging").get("frame-src"), [
      "https://stage-portal-49845.firebaseapp.com",
    ])
  })

  it("should keep forms, base and framing of the page closed", () => {
    const policy = directives("production")
    assert.deepEqual(policy.get("form-action"), ["'none'"])
    assert.deepEqual(policy.get("base-uri"), ["'none'"])
    assert.deepEqual(policy.get("frame-ancestors"), ["'none'"])
    assert.deepEqual(policy.get("default-src"), ["'none'"])
  })
})

describe("viewer server", () => {
  let viewer: ViewerServer
  let key: string

  before(async () => {
    viewer = await startViewerServer(
      { environment: "staging", lang: "en", port: 0 },
      { viewerDir, version: "test" }
    )
    key = new URL(viewer.url()).hash.replace("#k=", "")
  })

  after(async () => {
    await viewer.close()
  })

  describe("url", () => {
    it("should carry the launch key in the fragment and the map in the query", () => {
      const url = new URL(viewer.url("place:1"))
      assert.equal(url.origin, `http://localhost:${viewer.port}`)
      assert.equal(url.searchParams.get("map"), "place:1")
      assert.match(url.hash, /^#k=[\w-]{20,}$/)
      assert.equal(url.search.includes(key), false)
    })
  })

  describe("GET /", () => {
    it("should serve the page with a content security policy that allows the blob worker", async () => {
      const reply = await request(viewer.port, "/")
      assert.equal(reply.status, 200)
      assert.match(String(reply.headers["content-security-policy"]), /worker-src blob:/)
      assert.match(String(reply.headers["content-security-policy"]), /script-src 'self'/)
      assert.equal(reply.headers["content-security-policy"], contentSecurityPolicy("staging"))
    })

    it("should refuse a request under another host name", async () => {
      const reply = await request(viewer.port, "/", { host: `evil.example:${viewer.port}` })
      assert.equal(reply.status, 403)
    })
  })

  describe("GET /session", () => {
    it("should return the session to the page that holds the launch key", async () => {
      const reply = await request(viewer.port, "/session", {
        "x-viewer-key": key,
        origin: `http://localhost:${viewer.port}`,
        "sec-fetch-site": "same-origin",
      })
      assert.equal(reply.status, 200)
      assert.deepEqual(JSON.parse(reply.body), {
        environment: "staging",
        apiUrl: "https://api.mapvx.dev",
        lang: "en",
        version: "test",
        signIn: {
          firebase: {
            apiKey: SIGN_IN.staging.firebase.apiKey,
            authDomain: "stage-portal-49845.firebaseapp.com",
            projectId: "stage-portal-49845",
            appId: SIGN_IN.staging.firebase.appId,
          },
          portalApiUrl: "https://portal.mapvx.dev/api",
        },
      })
      assert.equal(reply.headers["cache-control"], "no-store")
    })

    it("should refuse a request without the launch key", async () => {
      assert.equal((await request(viewer.port, "/session")).status, 403)
      assert.equal(
        (await request(viewer.port, "/session", { "x-viewer-key": "wrong" })).status,
        403
      )
    })

    it("should refuse another site even when it presents the key", async () => {
      const crossOrigin = await request(viewer.port, "/session", {
        "x-viewer-key": key,
        origin: "https://evil.example",
      })
      const crossSite = await request(viewer.port, "/session", {
        "x-viewer-key": key,
        "sec-fetch-site": "cross-site",
      })
      const rebound = await request(viewer.port, "/session", {
        "x-viewer-key": key,
        host: `evil.example:${viewer.port}`,
      })
      assert.equal(crossOrigin.status, 403)
      assert.equal(crossSite.status, 403)
      assert.equal(rebound.status, 403)
      assert.equal(crossOrigin.body.includes("signIn"), false)
    })
  })

  describe("other routes", () => {
    it("should serve only the files of the viewer", async () => {
      assert.equal((await request(viewer.port, "/app.js")).status, 200)
      assert.equal((await request(viewer.port, "/auth.js")).status, 200)
      assert.equal((await request(viewer.port, "/vendor/firebase/auth.js")).status, 200)
      assert.equal((await request(viewer.port, "/layout.js")).status, 200)
      assert.equal((await request(viewer.port, "/vendor/layout-geometry.js")).status, 200)
      assert.equal((await request(viewer.port, "/vendor/inline-geometry.js")).status, 200)
      assert.equal((await request(viewer.port, "/vendor/mapvx-3d/index.js")).status, 200)
      assert.equal((await request(viewer.port, "/vendor/mapvx-3d/VERSION")).status, 404)
      assert.equal((await request(viewer.port, "/vendor/firebase/VERSION")).status, 404)
      assert.equal((await request(viewer.port, "/vendor/fonts/LICENSE-open-sans")).status, 404)
      assert.equal((await request(viewer.port, "/../package.json")).status, 404)
      assert.equal((await request(viewer.port, "/vendor/mapvx/../../../package.json")).status, 404)
      assert.equal((await request(viewer.port, "/unknown")).status, 404)
    })
  })

  describe("in production", () => {
    let keyless: ViewerServer

    before(async () => {
      keyless = await startViewerServer(
        { environment: "production", lang: "es", port: 0 },
        { viewerDir, version: "test" }
      )
    })

    after(async () => {
      await keyless.close()
    })

    it("should hand the page the production sign-in config and no api key", async () => {
      const launchKey = new URL(keyless.url()).hash.replace("#k=", "")
      const reply = await request(keyless.port, "/session", { "x-viewer-key": launchKey })
      assert.equal(reply.status, 200)
      const session = JSON.parse(reply.body)
      assert.equal("apiKey" in session, false)
      assert.deepEqual(session.signIn, SIGN_IN.production)
      const page = await request(keyless.port, "/")
      assert.equal(page.headers["content-security-policy"], contentSecurityPolicy("production"))
    })
  })
})
