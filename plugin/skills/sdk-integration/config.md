# @mapvx/web-js 4.10.0 — configuration fields

Generated from the 4.10.0 release source (`src/domain/models/mapConfig.ts`, `src/config/sdkConfig.ts`).

## MapConfig

- `zoom: number` — Initial zoom level for the map Higher values indicate more zoomed in view
- `center: LatLng` — Initial center coordinates for the map
- `parentPlaceId?: string` — Identifier of the parent place for the map Used for context and navigation within a specific building or area
- `otherPotentialParentPlacesIds?: string[]` — List of other potential parent place identifiers Used for multi-building navigation scenarios
- `onMapReady?: () => void` — Callback function executed when the map is ready
- `onMapError?: (error: Error) => void` — Callback function executed when the map could not be created.
- `onZoomEnd?: (zoomLvl?: number) => void` — Callback function executed when zoom level changes
- `onRotate?: (degrees: number) => void` — Callback function executed when map rotation changes
- `onFloorChange?: (newFloorId: string) => void` — Callback function executed when floor changes
- `onParentPlaceChange?: (newParentPlaceId: string) => void` — Callback function executed when parent place changes
- `lang?: string` — Language code for map localization
- `minZoom?: number` — Minimum zoom level allowed on the map Prevents users from zooming out too far Takes precedence over Configuration.limitZoomOut passed in MapConfig.con
- `maxZoom?: number` — Maximum zoom level allowed on the map Prevents users from zooming in too close Takes precedence over Configuration.limitZoomIn passed in MapConfig.con
- `configuration?: Pick<Configuration, "limitZoomOut" | "limitZoomIn" | "durationRouteFactor">` — The place configuration returned by MapVXSDK.getConfiguration, so the map applies the zoom limits and the route duration factor set for the place in t
- `pitch?: number` — Map pitch angle in degrees Controls the 3D tilt of the map view
- `pitchEnabled?: boolean` (default `true`) — Whether the user can change the map pitch (tilt) with gestures.
- `pixelRatio?: number` (default `window.devicePixelRatio`) — Pixel ratio used to size the map canvas.
- `fadeDuration?: number` (default `300`) — Duration in milliseconds of the label/symbol fade-in and cross-fade between tiles.
- `styleRef?: string` (default the venue's default style) — Style variant to request for the venue (`style_ref` on `mapStyleJson`), applied to the initial load and to every later parent-place change.
- `styleTheme?: string` (default the style's default theme) — Style theme to request alongside MapConfig.styleRef (`style_theme` on `mapStyleJson`).
- `style?: StyleSpecification` — A style already fetched for this map, used for the first load instead of requesting `mapStyleJson` again.
- `maxBounds?: LatLng[]` — Maximum bounds for the map view Restricts the map to a specific geographic area
- `enableHover?: boolean` — Flag to enable hover effects on map elements Enables interactive hover states for markers and other map features
- `showCompass?: boolean` — Flag to show the compass control on the map Provides a visual indicator of map orientation
- `showZoom?: boolean` — Flag to show zoom controls on the map Provides buttons for zooming in and out
- `navigationPosition?: "top-right" | "bottom-right" | "bottom-left" | "top-left"` — Position of navigation controls on the map Controls the placement of zoom, compass, and other navigation elements
- `bearingSnap?: number` — Bearing snap angle in degrees Controls the snapping behavior when rotating the map
- `bearing?: number` (default `0`) — Initial bearing (rotation) of the map in degrees, measured clockwise from north.
- `interactive?: boolean` (default `true`) — Master switch for user interaction.
- `rotateEnabled?: boolean` (default `true`) — Whether the user can rotate (and tilt by rotating) the map.
- `dragPan?: boolean` (default `true`) — Whether the user can pan the map by dragging or swiping.
- `scrollZoom?: boolean` (default `true`) — Whether the scroll wheel / trackpad can zoom the map.
- `doubleClickZoom?: boolean` (default `true`) — Whether double-click / double-tap zooms the map.
- `touchZoomRotate?: boolean` (default `true`) — Whether pinch gestures can zoom the map on touch devices.
- `keyboard?: boolean` (default `true`) — Whether keyboard shortcuts can pan/zoom/rotate the map.
- `institutionId?: string` — Institution whose map style is loaded from Portal.
- `authToken?: string` — Bearer token of a signed-in user.
- `apiUrl?: string` — Base API URL for map requests.
- `mapvxRequestContext?: MapVxRequestContext` — Context sent with requests to public-api.mapvx.com.
- `sendDiagnosticsHeaders?: boolean` — SDKConfig.sendDiagnosticsHeaders for the map's own requests.
- `tileCache?: MapTileCacheConfig` — Tile cache configuration options Controls how map tiles are cached in memory and persisted
- `markerLayout?: MarkerLayoutConfig` — Automatic marker label collision avoidance configuration.
- `mode?: "2D" | "3D"` (default "2D") — Mode of the map.
- `scene3D?: Scene3DConfig` — Optional 3D scene configuration: GLB models and deck.gl overlay styling.
- `onScene3DModelsProgress?: (progress: Scene3DModelsProgress) => void` — Callback invoked as the declarative GLB models in MapConfig.scene3D download and decode, and once more when the whole batch has settled.

## SDKConfig

- `lang?: string` (default `en`) — The default language to be used in the SDK For example: 'en' for English, 'es' for Spanish, etc
- `apiUrl?: string` (default `https://public-api.mapvx.com`) — The base API URL for the SDK requests.
- `portalApiUrl?: string` — Optional host for the `/api/portal/*` (bearer-authenticated) surface, when it is served separately from the `/api/sdk/v2/*` (api-key) surface addresse
- `bearerApiUrl?: string` (default `https://api.mapvx.app` when `apiUrl` is a legacy host, `apiUrl` otherwise) — Base host for the `/api/sdk/v2/*` requests made with the signed-in user's token (SDKConfig.authToken, `MapConfig.authToken`): routes, search, categories, campaigns, CSS customization, institutions and configuration.
- `authToken?: string` — Firebase ID token of the signed-in user, for an SDK used without an api key (`initializeSDK("", { authToken })`): routes, search, categories, campaigns, CSS customization and institutions go out with it; renew it with `sdk.setAuthToken`.
- `cache?: SDKCacheConfig` — Cache configuration options Controls caching behavior, persistence, and limits
- `prefetchAvailablePlaces?: boolean` (default `true`) — Fetch the api key's available places as soon as the SDK is initialized, so that later place lookups find them in the cache.
- `scene3dDecoderPaths?: Scene3DDecoderPaths` — Where the 3D scene loads its Draco and KTX2 decoders from, instead of the MapVX bucket.
- `mapvxRequestContext?: MapVxRequestContext` — Optional context sent with every request to public-api.mapvx.com.
- `sendDiagnosticsHeaders?: boolean` (default `true`) — Whether the SDK may attach its own diagnostics headers — `X-MapVx-Sdk-Version`, `X-MapVx-Session-Id` and `X-MapVx-Route-Trigger` — to requests it make
