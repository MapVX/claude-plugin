---
name: sdk-integration
description: Write or review code that uses the MapVX web SDK (@mapvx/web-js) — initializeSDK, createMap, places, markers, floors, routes, signed-in (bearer) maps, CSP and bundling — with real maps from the viewer as examples. Use when someone integrates MapVX maps into a web app (Angular, React, Lit, vanilla), debugs an SDK map that does not load, or asks how to do something with the SDK.
---

# Integrating the MapVX web SDK

Package `@mapvx/web-js` (this reference: **4.10.0**, `npm view @mapvx/web-js version` for the
latest). Framework-agnostic: ESM, CJS and a UMD build that includes MapLibre (global `MapVX`).

Before writing code, read what you need from:

- [api.md](api.md) — every public method of `MapVXSDK` and `MapVXMap`. **Call nothing that is
  not listed there.**
- [config.md](config.md) — every field of `MapConfig` and `SDKConfig`.
- https://docs.mapvx.app/sdk-web/ — guides and examples (`/examples/route_example`,
  `/examples/marker_example`, `/examples/floor_management_example`, `/installing`, `/FAQ`). Fetch
  the page for the feature at hand when you need a full signature.

Use the viewer for real data: `sdk_map_list` and `sdk_place_search` give real map and place ids,
floors and positions to put in examples and tests (never invent ids). The viewer itself
(`viewer/app.js` of this plugin) is a working vanilla integration to compare against.

## The shape of an integration

```typescript
import { initializeSDK, loadStyles } from "@mapvx/web-js"

loadStyles() // or link dist/umd/styles.css
const sdk = initializeSDK(apiKey, { lang: "es" })

const mapPlace = await sdk.getPlaceDetail(mapId) // the map: title, position, innerFloors
const map = sdk.createMap(container, {
  parentPlaceId: mapId,
  center: mapPlace.position,
  zoom: 18,
  onMapReady: () => {
    /* safe to draw from here on */
  },
  onFloorChange: (floorId) => {
    /* keep your floor selector in sync */
  },
})

const places = await sdk.getSubPlaces(mapId) // places of the map; filter hidePlace / visibility "hidden"
map.updateFloor(floorKey, { onComplete: () => {} })
map.setPlacesAsSelected([placeId], "#9cc2ff")
map.addMarker({ coordinate: { lat, lng }, text: "Here", floorId: floorKey })

const route = await map.addRoute({
  initialLocation: { id: originPlaceId },
  finalLocation: { id: destinationPlaceId },
  preferAccessibleRoute: false,
  language: "es",
}) // route.length (m), route.duration (s), route.steps[].plainInstruction
```

## Rules that save hours

- **Routes take `initialLocation` / `finalLocation`** (`{ id }` of a place, or a location with
  coordinates and floor). The README's route sample with `from` / `to` / `parentPlaceId` does
  not match the API: follow `GetRouteConfiguration` in config.md / the docs.
- **CSP:** MapLibre's worker runs from a `blob:` URL. A policy without `worker-src blob:` leaves
  the map empty with only a console CSP error. Alternative: `setMapLibreWorkerUrl()`.
- **UMD already contains MapLibre.** Never add a second MapLibre script or `maplibre-gl` package
  next to it.
- **Wait for `onMapReady`** before markers, routes, colors or floor changes — and put a timeout
  on it: a failed style load does not call it and reports nothing.
- **A hidden tab or container draws nothing.** No animation frames → MapLibre never loads the
  style. Timings taken in a background tab are meaningless. After a container resize or reveal,
  call `map.resize()`.
- **Signed-in (bearer) apps, no api key:** `initializeSDK("", { authToken })` (4.10+), then
  `createMap` with **both** `authToken` and `institutionId` (the client's Firebase id) — a map
  does not inherit the SDK's token, and without `institutionId` the style request 404s and the
  map never loads. With the SDK's token, routes (`getRoute`, `getRouteV2`, `map.addRoute`, route
  animation), search, categories, campaigns and CSS customization go to `api.mapvx.app`
  (`bearerApiUrl`) as that user. Read places with `getPlacesFromInstitution`,
  `getAnyPlaceDetail`, `getAnySubPlaces` and configuration with `getAnyConfiguration`. The map
  reads its subplaces and resolves `startClickListener` clicks over its token (4.9+). Renew with
  `sdk.setAuthToken(newToken)` from Firebase's `onIdTokenChanged`: it renews the SDK and every
  map it created with a token. A 403 rejects with `MVXAccessDeniedError`
  (`isAccessDeniedError(error)`). Still api-key only: `loadRoutesForOriginCache`,
  `getCacheTimestamp`, `getTransport`, the 3D scene config and `notifyHealth`; on 4.9 and older,
  routes too.
- **Load failures:** pass `onMapError` (4.8+): a style or place the credential cannot read fails
  at once with `error.cause` holding the HTTP status, instead of `onMapReady` never firing.
- **Framing:** `fitCoordinates(coords, { padding, maxZoom })` for a floor or a set of places;
  `getIndoorAreaByPlaceId(id)` gives a place's outline (Polygon or MultiPolygon) once its tiles are
  loaded — frame that instead of a fixed zoom.
- **Never put an api key in a URL query string** or in committed code; read it from the app's
  configuration. Never log tokens.
- Identify the integration with `mapvxRequestContext` in `SDKConfig` when the app is a known
  product (see config.md).

## When something does not work

1. Console: CSP violation? 403 on `/api/sdk/v2/*` (key scope)? 404 on the style (missing
   `institutionId` in bearer mode)?
2. Is the container visible and sized? Is the tab in front?
3. Compare with the viewer: if `viewer_show_map` shows the same map with the same kind of
   credential, the data is fine and the problem is in the integration.
