import { randomBytes } from "node:crypto"
import { readFile } from "node:fs/promises"
import http from "node:http"
import type { AddressInfo } from "node:net"
import path from "node:path"
import { createCommandChannel } from "./commandChannel.ts"
import { API_URLS, type Environment, SIGN_IN, type ViewerConfig } from "./config.ts"
import { isAllowedHost, isSameOrigin, keyMatches } from "./guards.ts"

export interface ViewerServer {
  readonly port: number
  /** The address to open, carrying the launch key in the fragment (never sent to a server). */
  url(map?: string): string
  /**
   * Asks the open viewer page to do something and resolves with its answer.
   * Rejects with `ViewerNotConnectedError`, `CommandTimeoutError` or `CommandFailedError`.
   */
  command(
    type: string,
    args: Readonly<Record<string, unknown>>,
    timeoutMs: number
  ): Promise<unknown>
  /** Whether a viewer page is listening for commands. */
  isViewerConnected(): boolean
  close(): Promise<void>
}

/** An answer is a list of places, or a floor's shapes for the inline map; anything larger is refused. */
const MAX_ANSWER_BYTES = 4 * 1024 * 1024

const readJsonBody = (req: http.IncomingMessage, limit: number): Promise<unknown> =>
  new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on("data", (chunk: Buffer) => {
      size += chunk.length
      // Past the limit the rest is read and dropped, so the caller still gets its 413.
      if (size <= limit) chunks.push(chunk)
    })
    req.on("end", () => {
      if (size > limit) return reject(new RangeError("body too large"))
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")))
      } catch (error) {
        reject(error)
      }
    })
    req.on("error", reject)
  })

export interface ViewerServerOptions {
  /** Folder that holds `index.html`, `app.js`, `app.css` and `vendor/`. */
  readonly viewerDir: string
  readonly version: string
  /** How many ports after the preferred one to try when it is taken. */
  readonly portAttempts?: number
}

/** Every file the viewer may be served, by route. Nothing else is readable. */
const STATIC_FILES: Readonly<Record<string, readonly [file: string, type: string]>> = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/app.css": ["app.css", "text/css; charset=utf-8"],
  "/auth.js": ["auth.js", "text/javascript; charset=utf-8"],
  "/layout.js": ["layout.js", "text/javascript; charset=utf-8"],
  "/appearance.js": ["appearance.js", "text/javascript; charset=utf-8"],
  "/vendor/layout-geometry.js": ["vendor/layout-geometry.js", "text/javascript; charset=utf-8"],
  "/vendor/inline-geometry.js": ["vendor/inline-geometry.js", "text/javascript; charset=utf-8"],
  "/vendor/mapvx/index.js": ["vendor/mapvx/index.js", "text/javascript; charset=utf-8"],
  "/vendor/mapvx/styles.css": ["vendor/mapvx/styles.css", "text/css; charset=utf-8"],
  // three.js and deck.gl, loaded by the page only for a map with a 3D scene.
  "/vendor/mapvx-3d/index.js": ["vendor/mapvx-3d/index.js", "text/javascript; charset=utf-8"],
  "/vendor/firebase/auth.js": ["vendor/firebase/auth.js", "text/javascript; charset=utf-8"],
  "/vendor/fonts/open-sans-latin.woff2": ["vendor/fonts/open-sans-latin.woff2", "font/woff2"],
  "/vendor/fonts/open-sans-latin-ext.woff2": [
    "vendor/fonts/open-sans-latin-ext.woff2",
    "font/woff2",
  ],
  "/vendor/fonts/cabin-latin.woff2": ["vendor/fonts/cabin-latin.woff2", "font/woff2"],
}

/**
 * The page runs the SDK and the Firebase sign-in: its own scripts (Firebase Auth
 * is vendored, not loaded from a CDN), MapLibre's `blob:` worker, and HTTPS
 * requests to the MapVX API, the style's tile, sprite and glyph hosts, and
 * Google's sign-in APIs.
 *
 * Google sign-in adds two sources, both only used once a person picks it:
 * - `script-src https://apis.google.com`: Firebase's popup and redirect flows load
 *   Google's iframe loader (`gapi`) from there.
 * - `frame-src https://<authDomain>`: the hidden Firebase iframe that receives the
 *   popup's result, on the configured environment's own auth domain only.
 */
export const contentSecurityPolicy = (environment: Environment): string =>
  [
    "default-src 'none'",
    // 'wasm-unsafe-eval': a map's 3D scene decodes its models (Draco, KTX2) with WebAssembly.
    "script-src 'self' 'wasm-unsafe-eval' https://apis.google.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "connect-src 'self' https:",
    "worker-src blob:",
    "child-src blob:",
    `frame-src https://${SIGN_IN[environment].firebase.authDomain}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ")

const BASE_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
}

const listen = (server: http.Server, port: number, host: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const onError = (error: Error) => reject(error)
    server.once("error", onError)
    server.listen(port, host, () => {
      server.off("error", onError)
      resolve()
    })
  })

export const startViewerServer = async (
  config: ViewerConfig,
  options: ViewerServerOptions
): Promise<ViewerServer> => {
  const launchKey = randomBytes(24).toString("base64url")
  let port = config.port

  const send = (
    res: http.ServerResponse,
    status: number,
    body: string | Buffer,
    type = "text/plain; charset=utf-8"
  ) => {
    res.writeHead(status, { ...BASE_HEADERS, "content-type": type })
    res.end(body)
  }

  const channel = createCommandChannel()

  /** The viewer page itself, holding this launch's key: the only caller of the private routes. */
  const isViewerPage = (req: http.IncomingMessage): boolean => {
    const fetchHeaders = {
      origin: req.headers.origin,
      "sec-fetch-site": req.headers["sec-fetch-site"] as string | undefined,
    }
    return isSameOrigin(fetchHeaders, port) && keyMatches(req.headers["x-viewer-key"], launchKey)
  }

  const handle = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    if (!isAllowedHost(req.headers.host, port)) return send(res, 403, "forbidden")
    const route = new URL(req.url ?? "/", `http://localhost:${port}`).pathname

    if (route === "/result") {
      if (req.method !== "POST") return send(res, 405, "method not allowed")
      if (!isViewerPage(req)) return send(res, 403, "forbidden")
      if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) {
        return send(res, 415, "unsupported media type")
      }
      let answer: unknown
      try {
        answer = await readJsonBody(req, MAX_ANSWER_BYTES)
      } catch (error) {
        return send(res, error instanceof RangeError ? 413 : 400, "bad request")
      }
      return send(res, channel.settle(answer) ? 204 : 404, "")
    }

    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "method not allowed")

    if (route === "/health")
      return send(res, 200, JSON.stringify({ app: "mapvx-viewer" }), "application/json")

    if (route === "/events") {
      if (!isViewerPage(req)) return send(res, 403, "forbidden")
      return channel.attach(res)
    }

    if (route === "/session") {
      if (!isViewerPage(req)) return send(res, 403, "forbidden")
      const session = {
        environment: config.environment,
        apiUrl: API_URLS[config.environment] ?? null,
        lang: config.lang,
        version: options.version,
        signIn: SIGN_IN[config.environment],
      }
      return send(res, 200, JSON.stringify(session), "application/json")
    }

    const entry = STATIC_FILES[route]
    if (!entry) return send(res, 404, "not found")
    const [file, type] = entry
    const body = await readFile(path.join(options.viewerDir, file))
    res.writeHead(200, {
      ...BASE_HEADERS,
      "content-type": type,
      ...(route === "/"
        ? { "content-security-policy": contentSecurityPolicy(config.environment) }
        : {}),
    })
    res.end(req.method === "HEAD" ? undefined : body)
  }

  const onRequest = (req: http.IncomingMessage, res: http.ServerResponse) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, "error")
      else res.end()
    })
  }

  const server = http.createServer(onRequest)
  const attempts = config.port === 0 ? 1 : (options.portAttempts ?? 10)
  for (let attempt = 0; ; attempt += 1) {
    try {
      await listen(server, config.port === 0 ? 0 : config.port + attempt, "127.0.0.1")
      break
    } catch (error) {
      const inUse = (error as NodeJS.ErrnoException).code === "EADDRINUSE"
      if (!inUse || attempt + 1 >= attempts) throw error
    }
  }
  port = (server.address() as AddressInfo).port

  // `localhost` resolves to ::1 first in some browsers; serve there too when the port is free.
  const ipv6 = http.createServer(onRequest)
  await listen(ipv6, port, "::1").catch(() => undefined)

  const closeOne = (target: http.Server): Promise<void> =>
    new Promise((resolve) => {
      if (!target.listening) return resolve()
      target.close(() => resolve())
      target.closeAllConnections()
    })

  return {
    port,
    url(map?: string): string {
      const query = map ? `?map=${encodeURIComponent(map)}` : ""
      return `http://localhost:${port}/${query}#k=${launchKey}`
    },
    command(type, args, timeoutMs) {
      return channel.send(type, args, timeoutMs)
    },
    isViewerConnected() {
      return channel.isConnected()
    },
    async close(): Promise<void> {
      channel.close()
      await Promise.all([closeOne(server), closeOne(ipv6)])
    },
  }
}
