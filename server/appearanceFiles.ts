// The personalization's files on this computer: a font, an icon, a pin shape or a tile picture the
// person points to (a path or `file://` URL), or one the widget picked and handed over. Each is
// checked as the upload checks it (appearanceAssets.ts) and remembered by its sha256 for this
// process, so `appearance_upload_file` only ever sends a file that was checked here, to an upload
// link the MapVX agent connector gave.
import { createHash } from "node:crypto"
import { mkdir, readFile, stat, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { basename, isAbsolute, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import {
  ASSET_MAX_BYTES,
  assetExtension,
  cleanFileName,
  describeAssetProblem,
  inspectAsset,
  type AssetFormat,
  type AssetKind,
} from "./appearanceAssets.ts"

/** A checked file, ready to preview and to upload. */
export interface LocalAsset {
  readonly kind: AssetKind
  readonly path: string
  readonly fileName: string
  readonly format: AssetFormat
  readonly contentType: string
  readonly bytes: number
  readonly sha256: string
}

/** Where the files the widget hands over are kept until uploaded. */
export const STASH_DIR = join(tmpdir(), "mapvx-appearance")

/** Files checked in this process, by sha256: the only ones `postAsset` sends. */
const checked = new Map<string, LocalAsset>()

export class AssetFileError extends Error {}

/** Whether `value` names a file on this computer rather than a URL: a `file://` URL or a path. */
export const isLocalFileRef = (value: unknown): value is string =>
  typeof value === "string" &&
  (/^file:\/\//i.test(value) ||
    (value.startsWith("/") && !value.startsWith("//")) ||
    value.startsWith("~/") ||
    /^[a-z]:[\\/]/i.test(value))

const pathOf = (ref: string): string => {
  if (/^file:\/\//i.test(ref)) return fileURLToPath(ref)
  if (ref.startsWith("~/")) return join(homedir(), ref.slice(2))
  return resolve(ref)
}

const sha256Of = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex")

const check = (kind: AssetKind, bytes: Uint8Array, path: string, name: string): LocalAsset => {
  const inspection = inspectAsset(kind, bytes)
  if (!inspection.ok)
    throw new AssetFileError(`${basename(name)} is ${describeAssetProblem(kind, inspection)}`)
  const sha256 = sha256Of(bytes)
  // A file the widget handed over is read back from the stash, named by its content: it keeps the
  // name the person's file had.
  const known = checked.get(sha256)
  const asset: LocalAsset = {
    kind,
    path,
    fileName:
      known && path && known.path === path
        ? known.fileName
        : cleanFileName(name, kind, inspection.format),
    format: inspection.format,
    contentType: inspection.contentType,
    bytes: bytes.length,
    sha256,
  }
  checked.set(asset.sha256, asset)
  return asset
}

/** Reads and checks the file `ref` names as a `kind` file. */
export const readLocalAsset = async (
  ref: string,
  kind: AssetKind
): Promise<{ asset: LocalAsset; data: Buffer }> => {
  const path = pathOf(ref)
  if (!isAbsolute(path)) throw new AssetFileError(`${ref}: give the file's full path`)
  let size: number
  try {
    const info = await stat(path)
    if (!info.isFile()) throw new AssetFileError(`${ref} is not a file`)
    size = info.size
  } catch (error) {
    if (error instanceof AssetFileError) throw error
    throw new AssetFileError(`${ref}: no such file can be read`)
  }
  // Too large is told before reading, so a large file is never read whole.
  if (size > ASSET_MAX_BYTES[kind])
    throw new AssetFileError(
      `${basename(path)} is larger than the ${Math.round(ASSET_MAX_BYTES[kind] / 1024)} KB a ${kind} file may weigh`
    )
  const data = await readFile(path)
  return { asset: check(kind, data, path, basename(path)), data }
}

/**
 * Keeps a file the widget (or a data: URL) handed over as `kind` under STASH_DIR, named by its
 * content, and answers it with the `file://` URL that names it.
 */
export const stashAsset = async (
  kind: AssetKind,
  name: string,
  data: Uint8Array
): Promise<{ asset: LocalAsset; ref: string }> => {
  const probe = check(kind, data, "", name)
  await mkdir(STASH_DIR, { recursive: true, mode: 0o700 })
  const path = join(STASH_DIR, `${probe.sha256}.${assetExtension(probe.format)}`)
  await writeFile(path, data, { mode: 0o600 })
  const asset = { ...probe, path }
  checked.set(asset.sha256, asset)
  return { asset, ref: pathToFileURL(path).href }
}

/** The bytes of a `data:` URL (base64 or percent-encoded). */
export const dataUrlBytes = (dataUrl: string): Buffer | null => {
  const match = /^data:([^,]*?),(.*)$/s.exec(dataUrl)
  if (!match) return null
  return match[1]!.endsWith(";base64")
    ? Buffer.from(match[2]!, "base64")
    : Buffer.from(decodeURIComponent(match[2]!), "utf8")
}

/** The data URL the widget draws a checked file with. */
export const assetDataUrl = (asset: LocalAsset, data: Uint8Array): string =>
  `data:${asset.contentType.split(";")[0]};base64,${Buffer.from(data).toString("base64")}`

/** MapVX's own hosts, which an upload link may point to. */
const MAPVX_HOSTS = [/(^|\.)mapvx\.app$/i, /(^|\.)mapvx\.dev$/i]
/** MapVX's buckets are named `mapvx-…`; any other bucket on S3 is someone else's. */
const MAPVX_BUCKET = /^mapvx-[a-z0-9.-]+$/

/**
 * Whether `url` is an https upload link of MapVX's storage: a MapVX host, or one of MapVX's S3
 * buckets, addressed virtual-hosted (`<bucket>.s3.<region>.amazonaws.com`) or path-style
 * (`s3.<region>.amazonaws.com/<bucket>`).
 */
export const isMapvxUploadUrl = (url: URL): boolean => {
  if (url.protocol !== "https:") return false
  const host = url.hostname.toLowerCase()
  if (MAPVX_HOSTS.some((pattern) => pattern.test(host))) return true
  const s3 = /^(?:(.+)\.)?s3(?:[.-][a-z0-9-]+)*\.amazonaws\.com$/.exec(host)
  if (!s3) return false
  const bucket = s3[1] ?? url.pathname.split("/")[1] ?? ""
  return MAPVX_BUCKET.test(bucket)
}

/**
 * Sends a checked file to the presigned upload the connector's `config_asset_upload_start`
 * answered: a `multipart/form-data` POST with every signed field first and the file last, in
 * `fileField`. Refuses a file not checked in this process, one whose content changed since, and a
 * link that is not https to S3 or MapVX.
 */
export const postAsset = async (
  sha256: string,
  uploadUrl: string,
  fields: Record<string, string>,
  fileField = "file"
): Promise<{ status: number; asset: LocalAsset }> => {
  const asset = checked.get(sha256)
  if (!asset)
    throw new AssetFileError(
      "This file was not checked here: call viewer_appearance with it first (or pick it again in the widget)"
    )
  let url: URL
  try {
    url = new URL(uploadUrl)
  } catch {
    throw new AssetFileError("url is not a URL")
  }
  if (!isMapvxUploadUrl(url))
    throw new AssetFileError(
      `url must be an https upload link of MapVX's storage, not ${url.hostname}`
    )
  if (Object.hasOwn(fields, fileField))
    throw new AssetFileError(`fields must not hold the file's own field (${fileField})`)
  const data = await readFile(asset.path)
  if (sha256Of(data) !== asset.sha256)
    throw new AssetFileError(`${asset.fileName} changed since it was checked: check it again`)
  // S3 reads a POST policy's fields in order and stops at the file, so it goes last.
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  form.append(
    fileField,
    new Blob([new Uint8Array(data)], { type: asset.contentType }),
    asset.fileName
  )
  const response = await fetch(url, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(60_000),
  })
  if (!response.ok) {
    // S3 explains a refusal in an XML <Message>: pass on that line, not the whole document.
    const message = /<Message>([^<]{1,300})<\/Message>/.exec(
      await response.text().catch(() => "")
    )?.[1]
    throw new AssetFileError(
      `The upload link answered ${response.status}${response.statusText ? ` ${response.statusText}` : ""}` +
        (message ? `: ${message}` : "") +
        (response.status === 403 ? " (the link may have expired: start the upload again)" : "")
    )
  }
  return { status: response.status, asset }
}

/** For tests: forgets every checked file. */
export const forgetCheckedAssets = (): void => checked.clear()
