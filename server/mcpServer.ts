import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server"
import { McpServer } from "@modelcontextprotocol/server"
import { readFile } from "node:fs/promises"
import * as z from "zod"
import {
  CommandFailedError,
  CommandTimeoutError,
  ViewerNotConnectedError,
} from "./commandChannel.ts"
import {
  APPEARANCE_UI_META,
  CONNECTOR_ASSET_TOOLS,
  appearanceInput,
  runAppearance,
} from "./appearanceTool.ts"
import { ASSET_KINDS } from "./appearanceAssets.ts"
import { AssetFileError, postAsset, stashAsset } from "./appearanceFiles.ts"
import type { ViewerConfig } from "./config.ts"
import { FEATURE_TYPES } from "./layoutGeometry.ts"
import type { ViewerServer } from "./viewerServer.ts"

export interface McpServerDeps {
  readonly config: ViewerConfig
  readonly version: string
  /** Starts the local viewer on first use and returns the running one after that. */
  readonly viewer: () => Promise<ViewerServer>
  /** The built inline map page (`dist/widget.html`). */
  readonly widgetFile: string
  /**
   * A digest of that page. It goes into the page's address: the desktop app keeps a page it has
   * read under its address, so a rebuilt page needs a new one to be read again.
   */
  readonly widgetVersion: string
  /** The built metrics page (`dist/metrics.html`) and its digest, for the same reason. */
  readonly metricsWidgetFile: string
  readonly metricsWidgetVersion: string
  /** The built personalization page (`dist/appearance.html`) and its digest. */
  readonly appearanceWidgetFile: string
  readonly appearanceWidgetVersion: string
  /** Font Awesome's free icons by name (`dist/fa-icons.json`), for the personalization page. */
  readonly iconsFile: string
}

/** The metrics page draws only what the result carries: it loads nothing either. */
const METRICS_UI_META = {
  ui: { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: true },
}
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "A day as YYYY-MM-DD")

/** Where the floor's geometry travels in the result: for the inline map page, not for the model. */
const INLINE_MAP_META_KEY = "mapvx/inlineMap"
/** The page loads nothing: MapLibre, its worker and the data all come inside it. */
const INLINE_MAP_UI_META = {
  ui: { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: true },
}

const INSTRUCTIONS = [
  "MapVX viewer: a local page that draws a MapVX map with the web SDK, next to the conversation.",
  "Call viewer_open to get its address, then open that address in the Browser pane when one is available;",
  "otherwise give the person the link to open themselves. The other viewer_* tools move the open viewer:",
  "they fail with a clear message until the page is open and visible.",
  "Find ids with sdk_map_list and sdk_place_search, or with the MapVX agent connector when it is connected;",
  "pass ids, never invent them. A map is the place other places hang from; a place is a store, room or point",
  "of interest inside it; a client is the company that owns the maps.",
  "The viewer shows published content as the MapVX account signed in to the viewer sees it.",
  "It changes nothing in MapVX: changes go through the MapVX agent connector (the plugin's connector",
  "server), which writes drafts and, when asked, requests publishing; MapVX staff approve it in the portal.",
  "Never ask for a password or a token: a person signs in in the viewer itself.",
  "Layout mode (viewer_show_layout and the viewer_layout_* tools) draws a maps group's layout editor draft",
  "and floor plans over the map, lets you read a floor plan as an image, and previews features you propose",
  "(from plan pixels or lat/lng) without saving them. Saving and publishing stay with the connector's layout tools",
  "(layout_features_upsert, layout_edges_upsert, layout_publish_request): the preview returns what to send them.",
].join(" ")

/** A MapVX id or a place's own code (alias). */
const reference = z
  .string()
  .trim()
  .min(1)
  .max(200)
  // Matching control characters is the point: an id never holds one.
  // eslint-disable-next-line no-control-regex
  .regex(/^[^\u0000-\u001f\u007f]+$/, "No control characters")

const mapId = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[\w.:-]+$/, "A map id holds letters, digits, '-', '_', '.' and ':' only")

const floor = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .describe("Floor key, or its name as the viewer shows it (for example 'Piso 2')")

const uuid = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "A uuid")

const layoutFloor = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .describe(
    "Layout floor: its id (uuid), its name or level, or the viewer floor it matches; the floor on screen when left out"
  )

const latLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })

const imageFrame = z
  .object({
    x: z.number().min(0),
    y: z.number().min(0),
    scale: z.number().positive().max(1),
  })
  .describe(
    "Only for raw pixels of a picture viewer_layout_plane_image returned (its `frame`). Positions read off the grid labels are already full-plan pixels: leave it out"
  )

const keywordList = z.array(z.string().trim().min(1).max(100)).max(50)

const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/

const draftFeature = z
  .object({
    id: uuid.optional().describe("An existing feature's id to change it; leave out for a new one"),
    type: z.enum(FEATURE_TYPES),
    pixels: z
      .array(z.tuple([z.number(), z.number()]))
      .min(1)
      .max(500)
      .optional()
      .describe(
        "Points as [x, y] full-plan pixels, as the grid of viewer_layout_plane_image labels them. A space is a ring of its corners in order, not closed"
      ),
    points: z
      .array(latLng)
      .min(1)
      .max(500)
      .optional()
      .describe("Points as lat/lng instead of pixels"),
    name: z.string().trim().max(150).optional(),
    alias: z
      .string()
      .trim()
      .max(150)
      .optional()
      .describe("Short label, for example G1 for a route point"),
    nameByLanguage: z.record(z.string(), z.string().max(150)).optional(),
    iconName: z.string().max(80).optional(),
    description: z.string().max(5000).optional(),
    descriptionByLanguage: z.record(z.string(), z.string().max(5000)).optional(),
    zoneDescriptionByLanguage: z.record(z.string(), z.string().max(5000)).optional(),
    spaceKind: z.enum(["room", "corridor", "area", "column"]).optional().describe("Spaces only"),
    venueOutline: z
      .boolean()
      .optional()
      .describe("Spaces only: the space drawn around the whole floor (one per floor)"),
    isPlace: z.boolean().optional().describe("Spaces and POIs only: false marks it as not a place"),
    color: z
      .string()
      .regex(/^#(?:[0-9a-fA-F]{3}){1,2}(?:[0-9a-fA-F]{2})?$/)
      .optional()
      .describe("A hex colour, #rgb or #rrggbb"),
    category: z
      .string()
      .max(100)
      .optional()
      .describe(
        "A space's category, or a door's: entrance, exit, parking_access, vehicle_dropoff (a door with a category needs storeOf or storeId)"
      ),
    tagLabels: z.array(z.string().trim().min(1).max(50)).max(50).optional(),
    keywords: z
      .object({
        name: keywordList.optional(),
        category: keywordList.optional(),
        products: keywordList.optional(),
        relatedStores: keywordList.optional(),
      })
      .optional(),
    storeHours: z
      .array(
        z.object({
          days: z.array(z.number().int().min(0).max(6)).min(1),
          from: z.string().regex(HOUR),
          to: z.string().regex(HOUR),
        })
      )
      .max(50)
      .optional(),
    placeId: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe("The place (id or firebase id) of the same map this space or point stands for"),
    bearingDeg: z.number().optional(),
    facingDeg: z
      .number()
      .optional()
      .describe("Doors only: where the entrance faces, compass degrees"),
    storeId: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe("Doors only: the place (id or firebase id) the door is an entrance of"),
    storeOf: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe(
        "Doors only: the store's space, as #k (feature k of this call) or a space id of the floor; the door takes the place that space is linked to (placeId) as its storeId"
      ),
    heightM: z.number().min(0.1).max(50).optional().describe("Walls only"),
    thicknessM: z.number().min(0.05).max(5).optional().describe("Walls only"),
    connectorKind: z.enum(["stairs", "escalator", "elevator"]).optional(),
    connectorDirection: z.enum(["one-way", "two-ways"]).optional(),
    connectorLevels: z.array(layoutFloor).max(50).optional().describe("Floors a connector reaches"),
    connectorGroup: uuid
      .optional()
      .describe(
        "The same uuid on the accesses that join floors: reuse the one the access on the other floor has (layout_floor_get), or a fresh uuid for a new access"
      ),
    hidden: z.boolean().optional(),
  })
  .refine((feature) => Boolean(feature.pixels) !== Boolean(feature.points), {
    message: "Give either pixels or points",
  })

const draftEdge = z.object({
  a: z
    .string()
    .min(1)
    .max(100)
    .describe(
      "One end: an existing or previewed feature id, or #n for feature n (0-based) of this call's `features`"
    ),
  b: z.string().min(1).max(100),
  direction: z.enum(["one-way", "two-ways"]).optional(),
  reducedMobility: z.boolean().optional(),
  rampAccess: z.boolean().optional(),
  autoMessages: z.boolean().optional(),
})

/** Time for a command that only reads or moves the camera. */
const QUICK_MS = 10000
/** Time for a command that may load a whole map. */
const LOAD_MS = 60000
/** Time for a shape check over every floor of a map. */
const SHAPES_MS = 180000

const describeFailure = (error: unknown): string => {
  if (
    error instanceof ViewerNotConnectedError ||
    error instanceof CommandTimeoutError ||
    error instanceof CommandFailedError
  ) {
    return error.message
  }
  return "The viewer could not be reached."
}

/** What the viewer page answers to `inlineMap` (see viewer/app.js). */
interface InlineMapSnapshot {
  readonly map: { readonly id: string; readonly title: string }
  readonly floor: { readonly key: string; readonly name: string }
  readonly places: ReadonlyArray<{ readonly id: string; readonly shaped: boolean }>
  readonly highlighted: readonly string[]
  readonly markers: readonly unknown[]
  readonly route: {
    readonly lines: readonly unknown[]
    readonly otherFloors: readonly string[]
  } | null
  /** The layout editor's draft the viewer shows, with its plan (viewer/layout.js, `inline`). */
  readonly layout: {
    readonly group: { readonly id: string; readonly name: string }
    readonly floor: { readonly floorId: string; readonly name: string; readonly revision: number }
    readonly features: number
    readonly preview: number
    readonly plane: unknown
    readonly planeProblem?: string
  } | null
  readonly checked: boolean
}

const READS_VIEWER = { readOnlyHint: true, openWorldHint: false } as const
const MOVES_VIEWER = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const
/** Reads MapVX through the viewer page's SDK. */
const READS_MAPVX = { readOnlyHint: true, openWorldHint: true } as const

/**
 * The plugin's local MCP server. It controls the viewer and nothing else: no
 * MapVX content is written here (see the agent connector for that).
 */
export const buildMcpServer = (deps: McpServerDeps): McpServer => {
  const INLINE_MAP_URI = `ui://mapvx/inline-map-${deps.widgetVersion}.html`
  const server = new McpServer(
    { name: "mapvx-viewer", version: deps.version },
    { instructions: INSTRUCTIONS }
  )

  /** Runs a command in the open viewer and turns its answer into a tool result. */
  const run = async (type: string, args: Record<string, unknown>, timeoutMs: number) => {
    try {
      const viewer = await deps.viewer()
      const answer = await viewer.command(type, args, timeoutMs)
      const structured =
        answer && typeof answer === "object"
          ? (answer as Record<string, unknown>)
          : { value: answer }
      return {
        content: [{ type: "text" as const, text: JSON.stringify(structured) }],
        structuredContent: structured,
      }
    } catch (error) {
      return { isError: true, content: [{ type: "text" as const, text: describeFailure(error) }] }
    }
  }

  /** Runs a command whose answer carries a picture (`image: {data, mimeType, …}`) and returns it as one. */
  const runImage = async (type: string, args: Record<string, unknown>, timeoutMs: number) => {
    try {
      const viewer = await deps.viewer()
      const answer = (await viewer.command(type, args, timeoutMs)) as Record<string, unknown>
      const { image, ...rest } = answer
      const picture = image as { data: string; mimeType: string; width: number; height: number }
      const structured = { ...rest, image: { width: picture.width, height: picture.height } }
      return {
        content: [
          { type: "image" as const, data: picture.data, mimeType: picture.mimeType },
          { type: "text" as const, text: JSON.stringify(structured) },
        ],
        structuredContent: structured,
      }
    } catch (error) {
      return { isError: true, content: [{ type: "text" as const, text: describeFailure(error) }] }
    }
  }

  server.registerTool(
    "viewer_open",
    {
      title: "Open the MapVX viewer",
      description:
        "Starts the local MapVX map viewer if needed and returns the address to open. " +
        "Pass `map` to open a specific map (the id of the place other places hang from); " +
        "without it the viewer lists the maps it can see.",
      inputSchema: z.object({
        map: mapId.optional().describe("Id of the map to show"),
      }),
      outputSchema: z.object({
        url: z.string().describe("Address of the viewer; open it as given, fragment included"),
        environment: z.enum(["production", "staging"]),
        connected: z.boolean().describe("True when a viewer page is already open and listening"),
      }),
      annotations: READS_VIEWER,
    },
    async ({ map }) => {
      const viewer = await deps.viewer()
      const output = {
        url: viewer.url(map),
        environment: deps.config.environment,
        connected: viewer.isViewerConnected(),
      }
      const note = output.connected
        ? "A viewer is already open. Use viewer_show_map instead of opening another one."
        : "Open this address in the Browser pane. If nobody is signed in there, the viewer asks the person to sign in with their MapVX account."
      return {
        content: [{ type: "text", text: `${output.url}\n${note}` }],
        structuredContent: output,
      }
    }
  )

  server.registerTool(
    "viewer_get_state",
    {
      title: "Read what the viewer shows",
      description:
        "The map, floor and selected place the open viewer shows, the floors of that map, and who reads MapVX: " +
        "`account.staff` (MapVX staff or not) and `account.client` (the client shown).",
      inputSchema: z.object({}),
      annotations: READS_VIEWER,
    },
    async () => run("getState", {}, QUICK_MS)
  )

  server.registerTool(
    "viewer_show_map",
    {
      title: "Show a map in the viewer",
      description:
        "Loads a map in the open viewer and frames it on its places. Waits until the map is drawn.",
      inputSchema: z.object({
        map: mapId.describe("Id of the map, from sdk_map_list"),
      }),
      annotations: MOVES_VIEWER,
    },
    async ({ map }) => run("showMap", { map }, LOAD_MS)
  )

  server.registerTool(
    "viewer_show_place",
    {
      title: "Show a place in the viewer",
      description:
        "Selects a place in the open viewer: changes floor when needed, frames it and marks it. " +
        "`place` is the place's id or its own code (alias); an exact name also works when it is unique. " +
        "Pass `map` when the place is in another map than the one shown.",
      inputSchema: z.object({
        place: reference.describe("Place id, code or exact name"),
        map: mapId
          .optional()
          .describe("Id of the map that holds the place, when it is not the one shown"),
      }),
      annotations: MOVES_VIEWER,
    },
    async ({ place, map }) => run("showPlace", { place, map }, map ? LOAD_MS : QUICK_MS)
  )

  server.registerTool(
    "viewer_set_floor",
    {
      title: "Change the viewer's floor",
      description: "Shows another floor of the current map.",
      inputSchema: z.object({ floor }),
      annotations: MOVES_VIEWER,
    },
    async ({ floor: target }) => run("setFloor", { floor: target }, QUICK_MS)
  )

  server.registerTool(
    "viewer_highlight_places",
    {
      title: "Highlight places in the viewer",
      description:
        "Colors several places of the current map at once, replacing the previous highlight. " +
        "Only places on the floor shown are visible; the result says which are on other floors. " +
        "An empty list removes the highlight.",
      inputSchema: z.object({
        places: z.array(reference).max(50).describe("Place ids or codes"),
      }),
      annotations: MOVES_VIEWER,
    },
    async ({ places }) => run("highlightPlaces", { places }, QUICK_MS)
  )

  server.registerTool(
    "viewer_add_markers",
    {
      title: "Add markers to the viewer",
      description:
        "Drops labelled pins on the current map, for example to preview where a place that is not published " +
        "yet would go. Markers stay until viewer_clear or a map change.",
      inputSchema: z.object({
        markers: z
          .array(
            z.object({
              lat: z.number().min(-90).max(90),
              lng: z.number().min(-180).max(180),
              floor: floor.optional().describe("Floor to show it on; on every floor when left out"),
              label: z.string().trim().max(80).optional(),
            })
          )
          .min(1)
          .max(100),
        fit: z.boolean().default(true).describe("Move the camera to show every marker"),
      }),
      annotations: { ...MOVES_VIEWER, idempotentHint: false },
    },
    async ({ markers, fit }) => run("addMarkers", { markers, fit }, QUICK_MS)
  )

  server.registerTool(
    "viewer_clear",
    {
      title: "Clear the viewer",
      description:
        "Removes the selection, highlights, markers and routes from the open viewer. The map stays.",
      inputSchema: z.object({}),
      annotations: MOVES_VIEWER,
    },
    async () => run("clear", {}, QUICK_MS)
  )

  server.registerTool(
    "sdk_map_list",
    {
      title: "List the maps the viewer can see",
      description:
        "The maps the viewer can show, with their ids: those of the client the signed-in account chose. " +
        "Published content only, as the SDK serves it. " +
        "Needs the viewer open.",
      inputSchema: z.object({}),
      annotations: READS_MAPVX,
    },
    async () => run("listMaps", {}, QUICK_MS)
  )

  server.registerTool(
    "sdk_map_places",
    {
      title: "List every place of a map",
      description:
        "Every place of a map with what an audit needs (category, floors, position, hidden, has description, logo, " +
        "images, opening hours, tags) and counts by floor and category. The map shown when `map` is left out. " +
        "Pages of up to 500; use `offset` for the next. Published content only. Needs the viewer open.",
      inputSchema: z.object({
        map: mapId.optional().describe("Id of the map; the one shown when left out"),
        floor: floor.optional().describe("Only the places of this floor (map on screen only)"),
        includeHidden: z.boolean().default(false).describe("Also list places hidden from visitors"),
        offset: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(500).default(200),
      }),
      annotations: READS_MAPVX,
    },
    async ({ map, floor: onFloor, includeHidden, offset, limit }) =>
      run(
        "listPlaces",
        { map, floor: onFloor, includeHidden, offset, limit },
        map ? LOAD_MS : QUICK_MS
      )
  )

  server.registerTool(
    "viewer_check_shapes",
    {
      title: "Find places with no shape on the map",
      description:
        "Goes through the floors of the map on screen (or one floor) and reports, per floor, the places the map " +
        "draws no area for and those with no position. Moves the viewer floor by floor and clears its marks. " +
        "Takes a few seconds per floor; the viewer must be visible.",
      inputSchema: z.object({
        floor: floor.optional().describe("Check only this floor"),
      }),
      annotations: { ...MOVES_VIEWER, idempotentHint: true },
    },
    async ({ floor: onFloor }) =>
      run("checkShapes", { floor: onFloor }, onFloor ? LOAD_MS : SHAPES_MS)
  )

  server.registerTool(
    "viewer_show_route",
    {
      title: "Show a route between two places",
      description:
        "Computes the walking route between two places of the map on screen, draws it, frames its first floor and " +
        "returns distance, time, floors crossed and the step instructions. `accessible` asks for a step-free route " +
        "when the map has one. The route is computed with the signed-in account.",
      inputSchema: z.object({
        from: reference.describe("Origin place id, code or exact name"),
        to: reference.describe("Destination place id, code or exact name"),
        accessible: z
          .boolean()
          .default(false)
          .describe("Prefer a route for people with reduced mobility"),
      }),
      annotations: { ...MOVES_VIEWER, openWorldHint: true },
    },
    async ({ from, to, accessible }) => run("showRoute", { from, to, accessible }, LOAD_MS)
  )

  server.registerTool(
    "viewer_show_layout",
    {
      title: "Show the layout editor draft",
      description:
        "Draws a maps group's layout editor draft over the map: spaces, walls, stairs and lifts, doors, points of " +
        "interest, route points and arcs, with each floor's plan image under them, as the MapVX portal's editor shows " +
        "them. Returns per floor its id, revision, counts by type and whether a plan is placed. `group` is the maps " +
        "group id from the connector's map_get. Call it again to re-read after the connector writes. " +
        "The draft is not what visitors see.",
      inputSchema: z.object({
        group: uuid.optional().describe("Maps group id; the one shown when left out"),
        map: mapId
          .optional()
          .describe(
            "Show this map first (its id in the viewer), when the group's map is not on screen"
          ),
        floor: layoutFloor.optional().describe("Floor to go to"),
        plane: z
          .boolean()
          .optional()
          .describe("Draw the floor plan images (default: as before, on)"),
        planeOpacity: z.number().min(0).max(1).optional(),
        fit: z.boolean().default(true).describe("Frame the floor's layout"),
      }),
      annotations: { ...MOVES_VIEWER, openWorldHint: true },
    },
    async ({ group, map, floor: onFloor, plane, planeOpacity, fit }) => {
      if (map) {
        const shown = await run("showMap", { map }, LOAD_MS)
        if (shown.isError) return shown
      }
      return run(
        "layoutShow",
        { group, floor: onFloor, plane, opacity: planeOpacity, fit },
        LOAD_MS
      )
    }
  )

  server.registerTool(
    "viewer_layout_features",
    {
      title: "List the layout draft's features",
      description:
        "The features of one floor of the layout draft shown: id, type, name, alias, kind, connector, linked place, " +
        "category, tags and keywords, centroid and area. `geometry` adds each feature's points as lat/lng or as pixels " +
        "of the floor plan (to compare with viewer_layout_plane_image). `near` keeps those within a radius.",
      inputSchema: z.object({
        floor: layoutFloor.optional(),
        types: z.array(z.enum(FEATURE_TYPES)).optional(),
        near: latLng
          .extend({ radiusMeters: z.number().positive().max(500).default(25) })
          .optional(),
        geometry: z.enum(["none", "latlng", "pixels"]).default("none"),
        offset: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(500).default(200),
      }),
      annotations: READS_VIEWER,
    },
    async (args) => run("layoutFeatures", args, QUICK_MS)
  )

  server.registerTool(
    "viewer_layout_plane_image",
    {
      title: "Read a floor plan image",
      description:
        "Returns a floor's plan image (or a region of it) as a picture to look at, with a grid labelled in " +
        "full-plan pixels. Read positions off the grid labels and pass them to viewer_layout_preview as `pixels` " +
        "(full-plan pixels, no `frame`). Zoom into dense areas with `region` (full-plan pixels) to trace them precisely: " +
        "a region of about 500×700 pixels shows a store's walls clearly.",
      inputSchema: z.object({
        floor: layoutFloor.optional(),
        region: z
          .object({
            x: z.number().int().min(0),
            y: z.number().int().min(0),
            width: z.number().int().positive(),
            height: z.number().int().positive(),
          })
          .optional()
          .describe("Part of the plan, in full-plan pixels; the whole plan when left out"),
        maxSize: z
          .number()
          .int()
          .min(256)
          .max(1568)
          .default(1568)
          .describe("Longest side of the picture"),
        grid: z.boolean().default(true),
      }),
      annotations: READS_VIEWER,
    },
    async (args) => runImage("layoutPlaneImage", args, LOAD_MS)
  )

  server.registerTool(
    "viewer_layout_preview",
    {
      title: "Preview layout features before saving",
      description:
        "Draws proposed features (spaces, walls, stairs, doors, points of interest, route points, connectors) and " +
        "arcs in orange on the layout shown, WITHOUT saving anything. Points come as plan pixels (converted with the " +
        "floor's plan placement) or as lat/lng. Checks them as the editor does (points per type, connector rules, " +
        "door categories, overlaps with rooms and corridors, outside the floor's outline) and returns the exact " +
        "`features` to send as they are to the connector's layout_features_upsert (new ones without id) and the arcs for " +
        "layout_edges_upsert (#k = feature k, to replace with the id the upsert answers), plus errors and warnings. " +
        "Replaces the previous preview unless `keep`.",
      inputSchema: z.object({
        floor: layoutFloor.optional(),
        frame: imageFrame.optional(),
        features: z.array(draftFeature).max(200).default([]),
        edges: z.array(draftEdge).max(200).default([]).describe("Route arcs between route points"),
        keep: z
          .boolean()
          .default(false)
          .describe("Add to the current preview instead of replacing it"),
        fit: z.boolean().default(true),
      }),
      annotations: { ...MOVES_VIEWER, idempotentHint: false },
    },
    async (args) => run("layoutPreview", args, LOAD_MS)
  )

  server.registerTool(
    "viewer_layout_capture",
    {
      title: "Picture the viewer's map",
      description:
        "A picture of the map as the viewer draws it now, with the layout draft, plan and preview on it: to check that " +
        "a preview sits on the plan before saving. Needs the viewer visible.",
      inputSchema: z.object({
        maxSize: z.number().int().min(256).max(1568).default(1280),
      }),
      annotations: READS_VIEWER,
    },
    async (args) => runImage("layoutCapture", args, QUICK_MS)
  )

  server.registerTool(
    "viewer_layout_hide",
    {
      title: "Hide the layout draft",
      description:
        "Removes the layout draft, its plans and the preview from the viewer. The map stays.",
      inputSchema: z.object({}),
      annotations: MOVES_VIEWER,
    },
    async () => run("layoutHide", {}, QUICK_MS)
  )

  registerAppResource(
    server,
    "MapVX inline map",
    INLINE_MAP_URI,
    {
      mimeType: RESOURCE_MIME_TYPE,
      description: "Interactive map of one floor, drawn in the chat",
      _meta: INLINE_MAP_UI_META,
    },
    async () => ({
      contents: [
        {
          uri: INLINE_MAP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: await readFile(deps.widgetFile, "utf8"),
          _meta: INLINE_MAP_UI_META,
        },
      ],
    })
  )

  registerAppTool(
    server,
    "viewer_inline_map",
    {
      title: "Show the map in the chat",
      description:
        "Draws a floor of the map the viewer shows as an interactive map inside the conversation, with the " +
        "viewer's highlighted or selected places, markers and route on it, and the layout editor's draft with its " +
        "floor plan and the preview when viewer_show_layout shows one. Call it after the viewer shows what " +
        "the answer is about (a route, highlighted places, a layout change), so the person keeps that map in the chat. " +
        "Only the Claude desktop app draws it; elsewhere the result is text. Needs the viewer open and visible.",
      inputSchema: z.object({
        floor: floor.optional().describe("Floor to draw; the one the viewer shows when left out"),
      }),
      annotations: READS_VIEWER,
      _meta: { ui: { resourceUri: INLINE_MAP_URI } },
    },
    async ({ floor: onFloor }) => {
      try {
        const viewer = await deps.viewer()
        const snapshot = (await viewer.command(
          "inlineMap",
          { floor: onFloor },
          LOAD_MS
        )) as InlineMapSnapshot
        const shaped = snapshot.places.filter((place) => place.shaped).length
        const summary = {
          map: snapshot.map,
          floor: snapshot.floor,
          places: snapshot.places.length,
          shapedPlaces: shaped,
          highlighted: snapshot.highlighted.length,
          markers: snapshot.markers.length,
          route: snapshot.route
            ? {
                onThisFloor: snapshot.route.lines.length > 0,
                otherFloors: snapshot.route.otherFloors,
              }
            : null,
          layout: snapshot.layout
            ? {
                group: snapshot.layout.group,
                floor: snapshot.layout.floor,
                features: snapshot.layout.features,
                previewed: snapshot.layout.preview,
                plan: Boolean(snapshot.layout.plane),
                ...(snapshot.layout.planeProblem
                  ? { planProblem: snapshot.layout.planeProblem }
                  : {}),
              }
            : null,
          complete: snapshot.checked,
        }
        return {
          content: [
            {
              type: "text" as const,
              text:
                `Inline map of ${snapshot.map.title}, ${snapshot.floor.name}: ${shaped} of ${snapshot.places.length} places drawn` +
                (snapshot.layout
                  ? `, with the layout draft of ${snapshot.layout.group.name} ${snapshot.layout.floor.name}` +
                    (snapshot.layout.preview
                      ? ` and ${snapshot.layout.preview} previewed (not saved) features`
                      : "")
                  : "") +
                (snapshot.checked
                  ? "."
                  : " (the floor did not finish loading; some shapes may be missing)."),
            },
          ],
          structuredContent: summary,
          _meta: { [INLINE_MAP_META_KEY]: snapshot },
        }
      } catch (error) {
        return { isError: true, content: [{ type: "text" as const, text: describeFailure(error) }] }
      }
    }
  )

  const METRICS_URI = `ui://mapvx/metrics-${deps.metricsWidgetVersion}.html`
  registerAppResource(
    server,
    "MapVX usage metrics",
    METRICS_URI,
    {
      mimeType: RESOURCE_MIME_TYPE,
      description: "Charts and tables of a client's usage",
      _meta: METRICS_UI_META,
    },
    async () => ({
      contents: [
        {
          uri: METRICS_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: await readFile(deps.metricsWidgetFile, "utf8"),
          _meta: METRICS_UI_META,
        },
      ],
    })
  )

  registerAppTool(
    server,
    "viewer_metrics",
    {
      title: "Show usage metrics of the client",
      description:
        "Usage of the client the viewer shows, from MapVX analytics (refreshed daily): " +
        "`overview` (sessions, users and routes by origin — QR, Web, Totem, SDK —, with the previous period, and sessions per day), " +
        "`searches` (top searches, searches with no result, search funnel), " +
        "`routes` (route totals: accessible, from totems, from QR, mean distance; and the most requested routes). " +
        "The Claude desktop app also draws it as charts and tables in the chat. " +
        "Needs the viewer signed in with a MapVX account (staff: any client; others: their own client, when its analytics are on). " +
        "Dates are days in Chile's time zone; the default is the last 30 days.",
      inputSchema: z.object({
        report: z.enum(["overview", "searches", "routes"]).default("overview"),
        from: day.optional().describe("First day, YYYY-MM-DD"),
        to: day.optional().describe("Last day, YYYY-MM-DD (default today)"),
        limit: z.number().int().min(1).max(100).default(25).describe("Rows of each table"),
      }),
      annotations: READS_MAPVX,
      _meta: { ui: { resourceUri: METRICS_URI } },
    },
    async ({ report, from, to, limit }) => run("metrics", { report, from, to, limit }, LOAD_MS)
  )

  const APPEARANCE_URI = `ui://mapvx/appearance-${deps.appearanceWidgetVersion}.html`
  registerAppResource(
    server,
    "MapVX personalization",
    APPEARANCE_URI,
    {
      mimeType: RESOURCE_MIME_TYPE,
      description: "The kiosk and QR personalization of a map, previewed and edited in the chat",
      _meta: APPEARANCE_UI_META,
    },
    async () => ({
      contents: [
        {
          uri: APPEARANCE_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: await readFile(deps.appearanceWidgetFile, "utf8"),
          _meta: APPEARANCE_UI_META,
        },
      ],
    })
  )

  registerAppTool(
    server,
    "viewer_appearance",
    {
      title: "Show and preview the personalization of the kiosks and the QR",
      description:
        "The portal's Personalización (Kioscos y pantallas) of the map the viewer shows, or of `place`: the settings of " +
        "the kiosk (`totem`) and the QR directory (`directory`) — colors, Directory (tile style, welcome text, " +
        "categories), layout (category grid, map controls), icons (pins, icon sizes and colors) and typography — " +
        "with drafts, whether a draft is unpublished, and the Directory categories. The Claude desktop app draws the " +
        "kiosk preview with the map and the five tabs, where the person can edit and ask Claude to save. " +
        "Pass `settings`, `welcome` or `menuOps` to preview a change: it is checked with the portal's rules, " +
        "nothing is saved, and the answer's `toSave` lists the MapVX agent connector calls that save it as drafts " +
        "(config_product_layer_create, config_draft_update, and config_operation_request patch-menu for categories). " +
        "A custom font, replaced icons, a pin shape or a category picture may be a file of this computer: give its full " +
        "path where its URL goes; it is checked and previewed, and `toSave` then starts with uploading it " +
        `(${CONNECTOR_ASSET_TOOLS.start}, appearance_upload_file, ${CONNECTOR_ASSET_TOOLS.finish}), after which this tool, ` +
        "called again with `assetUrls`, answers the draft calls. An SVG you write yourself (a pin shape, an icon) can " +
        "instead be stored with the connector's config_asset_upload {kind, svg} (up to 100 KB) and its url passed. " +
        "Needs the viewer open, visible and signed in as MapVX staff (the portal keeps the configuration to staff).",
      inputSchema: appearanceInput,
      annotations: READS_MAPVX,
      _meta: { ui: { resourceUri: APPEARANCE_URI } },
    },
    async (input) => {
      try {
        return await runAppearance(
          { viewer: deps.viewer, iconsFile: deps.iconsFile, loadMs: LOAD_MS },
          input
        )
      } catch (error) {
        return { isError: true, content: [{ type: "text" as const, text: describeFailure(error) }] }
      }
    }
  )

  // The widget hands over a file the person picked, so the message it sends Claude names the file
  // instead of carrying its bytes. Only the widget calls it.
  registerAppTool(
    server,
    "appearance_file_stash",
    {
      title: "Keep a file picked in the personalization widget",
      description:
        "Called by the personalization widget: checks a file the person picked (a pin shape, an icon, a font weight " +
        "or a category picture) as MapVX's upload checks it and keeps it on this computer until it is uploaded. " +
        "Answers the file:// URL viewer_appearance takes.",
      inputSchema: z.object({
        kind: z.enum(ASSET_KINDS),
        name: z.string().min(1).max(255),
        data: z.base64().max(1_500_000).describe("The file's bytes, base64"),
      }),
      annotations: { ...MOVES_VIEWER, idempotentHint: true },
      _meta: { ui: { visibility: ["app"] } },
    },
    async ({ kind, name, data }) => {
      try {
        const { asset, ref } = await stashAsset(kind, name, Buffer.from(data, "base64"))
        const answer = {
          ref,
          sha256: asset.sha256,
          fileName: asset.fileName,
          bytes: asset.bytes,
          format: asset.format,
        }
        return {
          content: [{ type: "text" as const, text: JSON.stringify(answer) }],
          structuredContent: answer,
        }
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: error instanceof AssetFileError ? error.message : describeFailure(error),
            },
          ],
        }
      }
    }
  )

  server.registerTool(
    "appearance_upload_file",
    {
      title: "Upload a personalization file to the link the connector gave",
      description:
        "Step of saving a personalization that uses a file of this computer (viewer_appearance's `uploads` and " +
        `\`toSave\`): sends the file, by its sha256, to the presigned upload the MapVX agent connector's ${CONNECTOR_ASSET_TOOLS.start} ` +
        "answered with status 'upload': pass its upload.url, upload.fields (exactly as answered) and upload.fileField. " +
        "Skip it when start answered status 'stored' (MapVX already holds the file). Only files viewer_appearance or the " +
        "widget checked in this session can be sent, and only to an https upload link of MapVX's storage, before its " +
        `expiresAt. It stores nothing by itself: the connector's ${CONNECTOR_ASSET_TOOLS.finish} then checks and stores the file.`,
      inputSchema: {
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        url: z.url().startsWith("https://").describe("upload.url as start answered it"),
        fields: z
          .record(z.string(), z.string())
          .describe(
            "upload.fields as start answered them, unchanged: they carry the upload's signature"
          ),
        fileField: z
          .string()
          .regex(/^[\w-]{1,64}$/)
          .optional()
          .describe('upload.fileField as start answered it ("file" when omitted)'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ sha256, url, fields, fileField }) => {
      try {
        const { status, asset } = await postAsset(sha256, url, fields, fileField)
        return {
          content: [
            {
              type: "text" as const,
              text: `Sent ${asset.fileName} (${asset.bytes} bytes); the link answered ${status}. Now call ${CONNECTOR_ASSET_TOOLS.finish} with its uploadId.`,
            },
          ],
        }
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: error instanceof AssetFileError ? error.message : describeFailure(error),
            },
          ],
        }
      }
    }
  )

  server.registerTool(
    "sdk_place_search",
    {
      title: "Search places in a map",
      description:
        "Finds places by name or category in a map the viewer can see (the one shown when `map` is left out). " +
        "Returns ids, codes, categories and floors. Published content only. Needs the viewer open.",
      inputSchema: z.object({
        query: z.string().trim().min(1).max(100),
        map: mapId.optional().describe("Id of the map to search; the one shown when left out"),
        limit: z.number().int().min(1).max(50).default(20),
      }),
      annotations: READS_MAPVX,
    },
    async ({ query, map, limit }) =>
      run("searchPlaces", { query, map, limit }, map ? LOAD_MS : QUICK_MS)
  )

  return server
}
