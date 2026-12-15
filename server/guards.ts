import { timingSafeEqual } from "node:crypto"

/**
 * The viewer is a local page that signs a person in to MapVX, so every request is
 * checked against the three ways another site or process could reach it:
 *
 * - `Host`: a DNS-rebinding page reaches the loopback server under its own
 *   host name. Only the loopback names on the bound port are served.
 * - `Origin` / `Sec-Fetch-Site`: a page of another site calling the server.
 * - The launch key: any other local process calling `/session` directly.
 */
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"]

export const isAllowedHost = (host: string | undefined, port: number): boolean =>
  host !== undefined && LOOPBACK_HOSTS.some((name) => host === `${name}:${port}`)

/**
 * Whether a request may have come from the viewer page itself. A top-level
 * navigation carries no `Origin`; a fetch from the page carries the viewer's.
 */
export const isSameOrigin = (
  headers: { origin?: string; "sec-fetch-site"?: string },
  port: number
): boolean => {
  const site = headers["sec-fetch-site"]
  if (site !== undefined && site !== "same-origin" && site !== "none") return false
  const origin = headers.origin
  if (origin === undefined) return true
  return LOOPBACK_HOSTS.some((name) => origin === `http://${name}:${port}`)
}

/** Constant-time comparison of the launch key a request presents. */
export const keyMatches = (given: unknown, expected: string): boolean => {
  if (typeof given !== "string" || given.length === 0) return false
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}
