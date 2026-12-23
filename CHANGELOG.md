# Changelog

Every version of the `mapvx` plugin. semantic-release writes each new section from the commits on `main`; the sections up to 0.7.0 were written by hand.

## [0.15.1](https://github.com/MapVX/claude-plugin/compare/v0.15.0...v0.15.1) (2026-12-23)

### Bug Fixes

* **viewer:** read the portal routes from the portal's host ([#7](https://github.com/MapVX/claude-plugin/issues/7)) ([a6c5f0e](https://github.com/MapVX/claude-plugin/commit/a6c5f0ef4343e28a089f836b46f0b52521f0ded1))

## [0.15.0](https://github.com/MapVX/claude-plugin/compare/v0.14.1...v0.15.0) (2026-12-15)

### Features

* **connector:** support the new connector tools and document their flows ([0d43a15](https://github.com/MapVX/claude-plugin/commit/0d43a156d8851a0548f9ab4aaa068cdb2f98b67d))

## 0.14.1 (2026-12-10)

### Bug Fixes

* **viewer:** clear the preview once it is saved

## 0.14.0 (2026-12-09)

### Features

* **viewer:** draw ETM Day! in the chat map and add ETM captures to the docs

## 0.13.0 (2026-12-07)

### Features

* **viewer:** draw the map's published 3D scene
* **viewer:** load three.js and deck.gl for maps with 3D models

### Bug Fixes

* open a map in 3D only when its scene has models to draw
* write the lockfile with the npm CI uses

## 0.12.0 (2026-12-07)

### Features

* use local fonts, icons, pin shapes and category pictures in the personalization

### Bug Fixes

* review findings on the documentation site
* review findings on the personalization's file uploads

## 0.11.0 (2026-12-04)

### Features

* preview and edit kiosk and QR personalization in the chat

## 0.10.0 (2026-12-03)

### Features

* draw the layout draft in the inline map
* link a store's entrance to its polygon
* map with AI on the layout editor's draft in the viewer
* preview layout features in the connector's upsert shape

### Bug Fixes

* check layout previews against the connector's rules
* keep the layout's plans, preview and floor consistent

## 0.9.1 (2026-12-01)

### Bug Fixes

* let the agent ask to publish through the connector

## 0.9.0 (2026-12-01)

### Features

* bring the MapVX agent connector

## 0.8.1 (2026-11-30)

### Bug Fixes

* **viewer:** show errors in full under the header

## 0.8.0 (2026-11-30)

### Features

* **viewer:** switch the map's style (MapVX staff)

### Bug Fixes

* **viewer:** give a signed-in map its venue back

## 0.7.1 (2026-11-30)

### Bug Fixes

* **viewer:** SonarQube reliability findings

## [0.7.0] - 2026-11-30

### Added

- The viewer applies each map's remote configuration, as the MapVX directory does:
  `limitZoomOut` and `limitZoomIn` are its zoom range, and `pointsOfInterest` with every place's
  position bound where the map can be panned. A map whose configuration cannot be read opens
  unrestricted.
- A selected place can be unselected: click its row again, press Escape, or use the × on the
  pill over the map (which clears the selection, highlights, route and markers).
- The places card collapses to its search field; typing opens it again.

### Changed

- The viewer is styled with the MapVX Design System v2: Open Sans and Cabin (vendored and served
  by the viewer), the MapVX logo, blue for what is active, rounded controls.
- Sign-in is a page of its own, without the header or the map behind it.
- Places float over the map in a card with a search field, round place logos and floor tags;
  framing leaves the part of the map the card covers.
- One client button with a search replaces the client select and the staff-only "other client"
  field; staff search every client from it.
- The account is a menu under the person's name, with the MapVX environment and Sign out.
- The pill over the map shows only what the header does not (a place, a route, an error).

## [0.6.0] - 2026-11-30

### Removed

- **Breaking:** the `api_key` option and the viewer's api-key mode. The viewer works with the
  signed-in MapVX account only.

### Changed

- `@mapvx/web-js` 4.10.0: routes, search and categories go out with the signed-in person's token.
  A route the account may not compute reads as a 403 for that account.

## [0.5.0] - 2026-11-30

### Changed

- `@mapvx/web-js` 4.9.0: the SDK reads a signed-in map's places and resolves clicks with the
  person's token, renews it with `setAuthToken`, and fails a load at once through `onMapError`.

## [0.4.0] - 2026-11-27

### Added

- A client's usage metrics in the chat, read from the MapVX portal.

### Changed

- Only `plugin/` is installed, so an install no longer pulls the development dependencies.

## [0.3.0] - 2026-11-27

### Added

- The viewer's floor drawn as an interactive map inside the chat.

## [0.2.0] - 2026-11-18

### Added

- The MapVX map expert agent, the map audit and SDK integration skills, and rules of use.
- Install from a local marketplace.

### Changed

- The staff client search lists clients as soon as it is focused; sharper audit checks.

## [0.1.0] - 2026-11-18

### Added

- The MapVX viewer: a local page that draws a MapVX map with the web SDK next to the
  conversation, and the tools that let Claude open and move it.
- The list of a map's places; a selected place is framed on its shape.
- Sign-in with a MapVX account; MapVX staff can show any client.
