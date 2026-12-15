import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { afterEach, beforeEach, describe, it } from "node:test"
import { ICON_FAMILIES } from "../server/appearance.ts"
import {
  fontFamilyFromName,
  fontWeightFromName,
  inspectAsset,
  matchIconFiles,
} from "../server/appearanceAssets.ts"
import {
  AssetFileError,
  forgetCheckedAssets,
  isLocalFileRef,
  isMapvxUploadUrl,
  postAsset,
  readLocalAsset,
  stashAsset,
} from "../server/appearanceFiles.ts"
import { resolveChangeFiles } from "../server/appearanceTool.ts"

const text = (value: string) => new TextEncoder().encode(value)
const utf8Bytes = text
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 28"><path d="M0 0h24v28z"/></svg>'
const WOFF2 = Uint8Array.from([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0, 9, 9])
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
/** The value at a dotted path of a nested object (array indexes included). */
const at = (value: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], value)
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

describe("inspectAsset", () => {
  it("should accept each kind's formats, told by content", () => {
    // Arrange / Act / Assert
    assert.deepEqual(inspectAsset("pin", text(SVG)), {
      ok: true,
      format: "svg",
      contentType: "image/svg+xml; charset=utf-8",
    })
    assert.equal(inspectAsset("font", WOFF2).ok, true)
    assert.equal(inspectAsset("icon", PNG).ok, true)
    assert.equal(inspectAsset("category", PNG).ok, true)
  })

  it("should refuse a format the kind does not take and a file that is not one", () => {
    // Act / Assert
    assert.deepEqual(inspectAsset("pin", PNG), {
      ok: false,
      problem: "unsupported_type",
      accepted: ["svg"],
    })
    assert.equal(inspectAsset("font", text("-----BEGIN OPENSSH PRIVATE KEY-----")).ok, false)
    assert.deepEqual(inspectAsset("icon", new Uint8Array()), {
      ok: false,
      problem: "invalid_file",
    })
  })

  it("should refuse a file over the kind's limit", () => {
    // Arrange
    const big = new Uint8Array(100 * 1024 + 1)
    big.set(PNG)
    // Act / Assert
    assert.deepEqual(inspectAsset("icon", big), {
      ok: false,
      problem: "too_large",
      maxBytes: 100 * 1024,
    })
    assert.equal(inspectAsset("category", big).ok, true)
  })

  it("should refuse an SVG with script, handlers, entities or another encoding", () => {
    // Act / Assert
    const rule = (svg: string) => {
      const result = inspectAsset("icon", text(svg))
      return result.ok ? null : result.rule
    }
    assert.equal(rule("<svg><script>alert(1)</script></svg>"), "script")
    assert.equal(rule('<svg onload="x()"></svg>'), "event_handler")
    assert.equal(rule('<svg><a href="&#106;avascript:x()"/></svg>'), "javascript_url")
    assert.equal(rule('<!DOCTYPE svg [<!ENTITY a "b">]><svg>&a;</svg>'), "entity_declaration")
    assert.equal(rule('<?xml version="1.0" encoding="ISO-2022-JP"?><svg></svg>'), "encoding")
  })
})

describe("font and icon names", () => {
  it("should read a font's weight and family from its file name, as the portal does", () => {
    // Act / Assert
    assert.equal(fontWeightFromName("BrandSans-SemiBold.woff2"), 600)
    assert.equal(fontWeightFromName("BrandSans-Black.ttf"), 800)
    assert.equal(fontWeightFromName("BrandSans-700.otf"), 700)
    assert.equal(fontWeightFromName("BrandSans-Regular.woff"), 400)
    assert.equal(fontFamilyFromName("BrandSans-SemiBold.woff2"), "Brand Sans")
    assert.equal(fontFamilyFromName("Bold.woff2"), null)
  })

  it("should match icon files to a family's icons by id first, then by keyword", () => {
    // Arrange
    const menu = ICON_FAMILIES.find((family) => family.id === "menu")!
    const [first, second] = menu.icons
    const files = [
      { id: "a", name: `ic-${first!.id}.svg` },
      { id: "b", name: `${second!.keywords[0]}.png` },
      { id: "c", name: "unrelated.svg" },
    ]
    // Act
    const assignments = matchIconFiles(files, menu.icons, {})
    // Assert
    assert.equal(assignments[first!.id], "a")
    assert.equal(assignments[second!.id], "b")
    assert.ok(!Object.values(assignments).includes("c"))
  })
})

describe("local files", () => {
  let dir: string
  beforeEach(async () => {
    forgetCheckedAssets()
    dir = await mkdtemp(join(tmpdir(), "mvx-files-"))
  })
  afterEach(() => forgetCheckedAssets())

  it("should read and check a file by path or file:// URL", async () => {
    // Arrange
    const path = join(dir, "BrandSans-Bold.woff2")
    await writeFile(path, WOFF2)
    // Act
    const byPath = await readLocalAsset(path, "font")
    const byUrl = await readLocalAsset(pathToFileURL(path).href, "font")
    // Assert
    assert.equal(byPath.asset.sha256, sha256(WOFF2))
    assert.equal(byPath.asset.fileName, "BrandSans-Bold.woff2")
    assert.equal(byPath.asset.contentType, "font/woff2")
    assert.equal(byUrl.asset.path, path)
  })

  it("should refuse a file that is not of its kind without echoing it", async () => {
    // Arrange
    const path = join(dir, "id_rsa")
    await writeFile(path, "-----BEGIN OPENSSH PRIVATE KEY-----\nsecret\n")
    // Act / Assert
    await assert.rejects(readLocalAsset(path, "font"), (error: Error) => {
      assert.ok(error instanceof AssetFileError)
      assert.ok(!error.message.includes("secret"))
      return true
    })
  })

  it("should keep a handed-over file under its content's name", async () => {
    // Act
    const { asset, ref } = await stashAsset("pin", "Shape.svg", text(SVG))
    // Assert
    assert.ok(ref.startsWith("file://"))
    assert.ok(ref.endsWith(`${asset.sha256}.svg`))
    assert.equal(asset.fileName, "Shape.svg")
  })

  it("should keep a handed-over file's name when it is read back from the stash", async () => {
    // Arrange
    const { ref } = await stashAsset("font", "BrandSans-Bold.woff2", WOFF2)
    // Act
    const { asset } = await readLocalAsset(ref, "font")
    // Assert
    assert.equal(asset.fileName, "BrandSans-Bold.woff2")
  })

  it("should take only MapVX's hosts and buckets as upload links", () => {
    // Arrange
    const ok = [
      "https://mapvx-prod-appearance-assets.s3.amazonaws.com/",
      "https://mapvx-prod-appearance-assets.s3.us-east-1.amazonaws.com/",
      "https://s3.us-east-1.amazonaws.com/mapvx-prod-appearance-assets",
      "https://api-portal.mapvx.app/uploads",
    ]
    const refused = [
      "https://someone-else.s3.amazonaws.com/",
      "https://s3.us-east-1.amazonaws.com/someone-else",
      "https://mapvx-x.s3.amazonaws.com.evil.example/",
      "https://ec2.amazonaws.com/",
      "https://evilmapvx.app/",
      "http://mapvx-prod-appearance-assets.s3.amazonaws.com/",
    ]
    // Act / Assert
    for (const url of ok) assert.equal(isMapvxUploadUrl(new URL(url)), true, url)
    for (const url of refused) assert.equal(isMapvxUploadUrl(new URL(url)), false, url)
  })

  it("should tell local paths from URLs", () => {
    // Act / Assert
    assert.equal(isLocalFileRef("/Users/x/pin.svg"), true)
    assert.equal(isLocalFileRef("~/pin.svg"), true)
    assert.equal(isLocalFileRef("file:///tmp/pin.svg"), true)
    assert.equal(isLocalFileRef("C:\\Fonts\\Brand.woff2"), true)
    assert.equal(isLocalFileRef("//cdn.example.com/pin.svg"), false)
    assert.equal(isLocalFileRef("https://assets.mapvx.app/pin.svg"), false)
  })

  it("should only send a checked file, to an https link of MapVX's storage", async () => {
    // Arrange
    const { asset } = await stashAsset("icon", "map.png", PNG)
    const sent: { url: string; init: RequestInit }[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (url: URL, init: RequestInit) => {
      sent.push({ url: String(url), init })
      return new Response(null, { status: 204 })
    }) as typeof fetch
    const upload = "https://mapvx-prod-appearance-assets.s3.amazonaws.com/"
    try {
      // Act / Assert
      await assert.rejects(postAsset("0".repeat(64), upload, {}), AssetFileError)
      await assert.rejects(
        postAsset(asset.sha256, "https://evil.example.com/x", {}),
        AssetFileError
      )
      await assert.rejects(
        postAsset(asset.sha256, "http://mapvx-prod-appearance-assets.s3.amazonaws.com/", {}),
        AssetFileError
      )
      await assert.rejects(postAsset(asset.sha256, upload, { file: "x" }), AssetFileError)
      assert.equal(sent.length, 0)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  it("should POST the signed fields first and the file last, in its field", async () => {
    // Arrange
    const { asset } = await stashAsset("icon", "map.png", PNG)
    const sent: { url: string; init: RequestInit }[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (url: URL, init: RequestInit) => {
      sent.push({ url: String(url), init })
      return new Response(null, { status: 204 })
    }) as typeof fetch
    try {
      // Act
      const result = await postAsset(
        asset.sha256,
        "https://mapvx-prod-appearance-assets.s3.amazonaws.com/",
        {
          key: "assets/icon/abc.png",
          "Content-Type": "image/png",
          Policy: "e30=",
          "X-Amz-Signature": "sig",
        }
      )
      // Assert
      assert.equal(result.status, 204)
      assert.equal(sent.length, 1)
      assert.equal(sent[0]!.init.method, "POST")
      const form = sent[0]!.init.body as FormData
      assert.deepEqual(
        [...form.keys()],
        ["key", "Content-Type", "Policy", "X-Amz-Signature", "file"]
      )
      const file = form.get("file") as File
      assert.equal(file.name, "map.png")
      assert.equal(file.size, PNG.length)
      assert.equal(sha256(new Uint8Array(await file.arrayBuffer())), asset.sha256)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  it("should pass on S3's reason when the upload is refused", async () => {
    // Arrange
    const { asset } = await stashAsset("icon", "map.png", PNG)
    const realFetch = globalThis.fetch
    globalThis.fetch = (async () =>
      new Response("<Error><Code>AccessDenied</Code><Message>Policy expired.</Message></Error>", {
        status: 403,
      })) as unknown as typeof fetch
    try {
      // Act / Assert
      await assert.rejects(
        postAsset(asset.sha256, "https://mapvx-prod-appearance-assets.s3.amazonaws.com/", {}),
        /403.*Policy expired\..*start the upload again/
      )
    } finally {
      globalThis.fetch = realFetch
    }
  })
})

describe("resolveChangeFiles", () => {
  let dir: string
  beforeEach(async () => {
    forgetCheckedAssets()
    dir = await mkdtemp(join(tmpdir(), "mvx-change-"))
  })

  it("should draw local files from data URLs and list them to upload", async () => {
    // Arrange
    const font = join(dir, "BrandSans-SemiBold.woff2")
    const pin = join(dir, "Shape.svg")
    await writeFile(font, WOFF2)
    await writeFile(pin, SVG)
    // Act
    const resolved = await resolveChangeFiles({
      settings: {
        icons: { customPin: { src: pin } },
        typography: { customFont: { files: [{ src: pathToFileURL(font).href }] } },
      },
    })
    // Assert
    assert.deepEqual(resolved.errors, [])
    assert.equal(resolved.pending.length, 2)
    const settings = resolved.settings
    assert.match(String(at(settings, "icons.customPin.src")), /^data:image\/svg\+xml;base64,/)
    assert.equal(at(settings, "icons.customPin.name"), "Shape")
    assert.deepEqual(
      { ...(at(settings, "typography.customFont.files.0") as object), src: "…" },
      {
        src: "…",
        name: "BrandSans-SemiBold.woff2",
        size: WOFF2.length,
        format: "WOFF2",
        weight: 600,
      }
    )
    assert.equal(at(settings, "typography.customFont.family"), "Brand Sans")
  })

  it("should drop the assignments of an icon file that was refused", async () => {
    // Arrange
    const good = join(dir, "map.svg")
    const bad = join(dir, "home.svg")
    await writeFile(good, SVG)
    await writeFile(bad, '<svg xmlns="http://www.w3.org/2000/svg"><script>x()</script></svg>')
    // Act
    const resolved = await resolveChangeFiles({
      settings: {
        icons: {
          customFamilies: {
            menu: {
              files: [
                { id: "a", src: good },
                { id: "b", src: bad },
              ],
              assignments: { map: "a", home: "b" },
            },
          },
        },
      },
    })
    // Assert
    assert.equal(resolved.errors.length, 1)
    assert.deepEqual(at(resolved.settings, "icons.customFamilies.menu.assignments"), { map: "a" })
  })

  it("should write uploaded files with their stored URLs", async () => {
    // Arrange
    const pin = join(dir, "Shape.svg")
    await writeFile(pin, SVG)
    const url = "https://assets.mapvx.app/appearance/x.svg"
    // Act
    const resolved = await resolveChangeFiles({
      settings: { icons: { customPin: { name: "Shape", src: pin } } },
      menuOps: [{ op: "update", id: "item-1", patch: { logo: pin } }],
      assetUrls: { [sha256(text(SVG))]: url },
    })
    // Assert
    assert.deepEqual(resolved.pending, [])
    assert.equal(at(resolved.settings, "icons.customPin.src"), url)
    assert.equal(at(resolved.menuOps, "0.patch.logo"), url)
  })

  it("should report a file that cannot be used and leave it out", async () => {
    // Arrange
    const notAPin = join(dir, "photo.png")
    await writeFile(notAPin, PNG)
    // Act
    const resolved = await resolveChangeFiles({
      settings: { icons: { customPin: { name: "x", src: notAPin } } },
    })
    // Assert
    assert.equal(resolved.errors.length, 1)
    assert.match(resolved.errors[0]!, /^icons\.customPin\.src: photo\.png is not a pin file/)
    assert.equal(at(resolved.settings, "icons.customPin"), undefined)
  })

  it("should leave https URLs and other values alone", async () => {
    // Act
    const resolved = await resolveChangeFiles({
      settings: {
        colors: { primary: "#000000" },
        icons: { customPin: { name: "x", src: "https://assets.mapvx.app/a.svg" } },
      },
    })
    // Assert
    assert.deepEqual(resolved.pending, [])
    assert.equal(at(resolved.settings, "icons.customPin.src"), "https://assets.mapvx.app/a.svg")
  })
})

describe("viewer_appearance with files", () => {
  const product = (layer: string | null) => ({
    layer: layer ? { id: layer, kind: "product" } : null,
    theme: null,
    liveTheme: null,
    themeSource: null,
    overridden: false,
    unpublished: false,
    welcomeUnpublished: false,
    draftHash: null,
    welcome: null,
    liveWelcome: null,
    defaultLanguage: "es",
    languages: [],
    menu: { items: [], from: "base" },
  })
  const viewer = {
    command: async (type: string) => {
      if (type === "inlineMap") throw new Error("viewer is not being drawn")
      return {
        map: { id: "m1", title: "Mall" },
        floor: { key: "f1", name: "Piso 1" },
        center: { lat: 0, lng: 0 },
        place: "fb-1",
        stores: [],
        products: { totem: product("L-totem"), directory: product(null) },
      }
    },
  }
  const deps = { viewer: async () => viewer, iconsFile: "/nonexistent/icons.json", loadMs: 1000 }

  it("should ask to upload the files first, and name them without their bytes", async () => {
    // Arrange
    forgetCheckedAssets()
    const dir = await mkdtemp(join(tmpdir(), "mvx-run-"))
    const pin = join(dir, "Gota.svg")
    await writeFile(pin, SVG)
    const { appearanceInput, runAppearance } = await import("../server/appearanceTool.ts")
    // Act
    const answer = await runAppearance(
      deps,
      appearanceInput.parse({ settings: { icons: { customPin: { src: pin } } }, applyToAll: false })
    )
    // Assert
    const text = answer.content[0]!.text
    assert.ok(!text.includes("data:image"))
    assert.match(text, /not uploaded yet/)
    const told = answer.structuredContent as {
      uploads: { sha256: string }[]
      toSave: { tool: string; server?: string }[]
    }
    assert.equal(told.uploads[0]!.sha256, sha256(utf8Bytes(SVG)))
    assert.deepEqual(
      told.toSave.map((call) => `${call.server ?? "connector"}:${call.tool}`),
      [
        "connector:config_asset_upload_start",
        "plugin:appearance_upload_file",
        "connector:config_asset_upload_finish",
        "plugin:viewer_appearance",
      ]
    )
    const toSave = told.toSave as unknown as { input: Record<string, unknown> }[]
    assert.deepEqual(toSave[0]!.input, {
      kind: "pin",
      fileName: "Gota.svg",
      size: utf8Bytes(SVG).length,
      sha256: sha256(utf8Bytes(SVG)),
    })
    assert.deepEqual(Object.keys(toSave[1]!.input), ["sha256", "url", "fields", "fileField"])
    assert.deepEqual(Object.keys(toSave[2]!.input), ["uploadId"])
    // The widget still draws the file.
    assert.match(
      String(at(answer._meta["mapvx/appearance"], "products.totem.proposed.icons.customPin.src")),
      /^data:image\/svg\+xml;base64,/
    )
  })

  it("should answer the draft calls with the stored URLs once uploaded", async () => {
    // Arrange
    forgetCheckedAssets()
    const dir = await mkdtemp(join(tmpdir(), "mvx-run-"))
    const pin = join(dir, "Gota.svg")
    await writeFile(pin, SVG)
    const url = "https://assets.mapvx.app/appearance/gota.svg"
    const { appearanceInput, runAppearance } = await import("../server/appearanceTool.ts")
    // Act
    const answer = await runAppearance(
      deps,
      appearanceInput.parse({
        settings: { icons: { customPin: { src: pin } } },
        applyToAll: false,
        assetUrls: { [sha256(utf8Bytes(SVG))]: url },
      })
    )
    // Assert
    const told = answer.structuredContent as {
      uploads?: unknown
      toSave: { tool: string; input: unknown }[]
    }
    assert.equal(told.uploads, undefined)
    assert.deepEqual(
      told.toSave.map((call) => call.tool),
      ["config_draft_update"]
    )
    assert.ok(JSON.stringify(told.toSave[0]!.input).includes(url))
  })
})
