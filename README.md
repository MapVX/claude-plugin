# MapVX plugin for Claude Code

Shows a MapVX map next to the conversation. The plugin runs a small local viewer that draws the map
with the MapVX web SDK (`@mapvx/web-js`), and gives Claude a tool to open it. In the Claude desktop
app the viewer opens in the Browser pane; in the terminal and VS Code it opens in your browser.

## Install

The repository is private to the MapVX GitHub organization for now: you need read access to it, and
git on your machine signed in to GitHub (SSH key, or `gh auth login` and `gh auth setup-git`).

```bash
claude plugin marketplace add MapVX/claude-plugin
claude plugin install mapvx@mapvx
```

Or inside Claude Code: `/plugin marketplace add MapVX/claude-plugin`, then
`/plugin install mapvx@mapvx`. Start a new session, then ask for a map or run `/mapvx`. There is
nothing to configure: the viewer uses MapVX production.

To update:

```bash
claude plugin marketplace update mapvx
claude plugin update mapvx@mapvx
```

The plugin also brings the MapVX agent connector (`connector`, the portal's MCP server at
`https://api-portal.mapvx.app/mcp`). After installing or updating, open `/mcp`, pick
`plugin:mapvx:connector` and authorize it with your MapVX account in the browser. Its tools read
content (drafts included), write drafts and, when you ask, publish them: `publish_request` (and the
other `*_request` tools) creates a proposal that MapVX staff approve in the portal
(`/admin/approvals`), from the link it returns; the change goes live on that approval. When MapVX
adds connector tools, authorize it again in `/mcp`. It always talks to production: the `environment`
option changes only the viewer.

Status: early. You sign in to the viewer with your MapVX portal account. It lists the maps of your
client, frames the map on its places, and lists the places of the current floor. You can search the
whole map, pick a place from the list or by clicking it on the map, and the viewer changes floor,
moves the camera and marks it.

MapVX staff also get a style switch in the header: the client's own style, the client's styles per
product (the portal's `/map-style-scopes`, for example a totem's 3D style) and a search over the
whole style registry. A style whose indoor tiles do not answer falls back to the client's style with
a warning. A 3D style opens the map tilted.

A map with a published 3D scene (the GLB models of the portal's 3D editor) opens tilted with its
models. The viewer then loads three.js and deck.gl (`plugin/viewer/vendor/mapvx-3d/`, about 2.8 MB),
which the SDK's UMD build leaves out; other maps never load them. If they cannot load, the map opens
in 2D.

Claude moves the open viewer with these tools:

| Tool                        | What it does                                                                                                                                                                                                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `viewer_open`               | Starts the viewer and returns its address                                                                                                                                                                                                                                                               |
| `viewer_get_state`          | The map, floor, floors and selection on screen                                                                                                                                                                                                                                                          |
| `viewer_show_map`           | Loads a map                                                                                                                                                                                                                                                                                             |
| `viewer_show_place`         | Selects a place by id, code or exact name; changes floor and frames it                                                                                                                                                                                                                                  |
| `viewer_set_floor`          | Changes floor, by key or name                                                                                                                                                                                                                                                                           |
| `viewer_highlight_places`   | Colors several places and frames those on the current floor                                                                                                                                                                                                                                             |
| `viewer_add_markers`        | Drops labelled pins at coordinates                                                                                                                                                                                                                                                                      |
| `viewer_show_route`         | Draws the walking route between two places (optionally step-free) and returns distance, time, floors and steps                                                                                                                                                                                          |
| `viewer_check_shapes`       | Per floor, the places the map draws no area for, and those with no position                                                                                                                                                                                                                             |
| `viewer_inline_map`         | Draws the viewer's floor, with its highlights, pins, route and the layout draft with its plan and preview, as an interactive map inside the chat (Claude desktop app only)                                                                                                                              |
| `viewer_metrics`            | Usage of the client shown — overview (sessions, users, routes by origin, per day), searches (top, with no result, funnel) or routes (totals, most requested) — drawn as tiles, a chart and tables in the chat. Needs a signed-in MapVX account                                                          |
| `viewer_appearance`         | The personalization of the map's kiosks and QR directory (colors, Directory, layout, icons, typography), with drafts; previews a change with the portal's rules, files of the computer included, and lists the calls that save it. Drawn as a kiosk preview with editable tabs in the chat. MapVX staff |
| `appearance_upload_file`    | Sends a file `viewer_appearance` checked (a font, an icon, a pin shape, a category picture) to the presigned upload the connector answered: a step of saving a personalization with files                                                                                                               |
| `viewer_show_layout`        | Draws a maps group's layout editor draft (spaces, walls, stairs and lifts, doors, points, route arcs) and floor plans over the map; per floor its revision and counts                                                                                                                                   |
| `viewer_layout_features`    | The draft features of one floor, with names, kinds, links, tags and keywords, optionally their points as lat/lng or plan pixels                                                                                                                                                                         |
| `viewer_layout_plane_image` | A floor plan (or a region of it) as a picture with a pixel grid, for Claude to read                                                                                                                                                                                                                     |
| `viewer_layout_preview`     | Draws proposed features and arcs from plan pixels or lat/lng in orange, checks them as the editor does and returns what to save; saves nothing                                                                                                                                                          |
| `viewer_layout_capture`     | A picture of the map as drawn, layout and preview included                                                                                                                                                                                                                                              |
| `viewer_layout_hide`        | Removes the layout draft and the preview                                                                                                                                                                                                                                                                |
| `viewer_clear`              | Removes selection, highlights, pins and routes                                                                                                                                                                                                                                                          |
| `sdk_map_list`              | The maps of the client the viewer shows, with ids                                                                                                                                                                                                                                                       |
| `sdk_map_places`            | Every place of a map with audit fields, and counts by floor and category                                                                                                                                                                                                                                |
| `sdk_place_search`          | Places of a map by name, category or code, with ids, floors and positions                                                                                                                                                                                                                               |

Every tool except `viewer_open` needs the viewer page open and visible. The plan behind the plugin
is `DEVELOPER_DOCS/CLAUDE_CODE_MAP_PLUGIN_PLAN.md` in the `sdk-web` repository.

## The map inside the chat

`viewer_inline_map` is an MCP App: the Claude desktop app draws its page (`widget/`, built into
`plugin/dist/widget.html`) under the tool call. Elsewhere (terminal, VS Code) the result is text
only; the desktop Code tab draws MCP Apps behind an undocumented, feature-flagged setting, so it can
change without notice.

- The open viewer exports what it draws for one floor: its style without any network address, the
  loaded tile data, sprite images and label glyphs, and the GeoJSON of highlights, pins and route
  (about 1.5 MB for a large floor). The page draws it with MapLibre bundled inside it.
- No api key, token or MapVX address reaches the page, and the page loads nothing from the network
  (`connectDomains` and `resourceDomains` are empty).
- The data travels in the result's `_meta` (`mapvx/inlineMap`): the page reads it, the model only
  sees the short summary in `structuredContent`.
- The widget is a picture of the moment it was called: it can be panned, zoomed and clicked, but
  later tool calls do not move it. Call the tool again for a new one.
- After changing the widget, a session keeps the page it loaded at start: test in a new session.

## Layout editor draft

The layout mode (`plugin/viewer/layout.js`) is for mapping a floor with Claude. The page reads the
maps group (`GET /maps-groups/:id`, floors and signed plan images) and its draft
(`GET /maps-groups/:id/features`) from the portal with the signed-in person's token, and draws them
with MapLibre layers of its own over the published map. Each plan is placed with the same maths as
the portal (`server/layoutGeometry.ts`, bundled into `plugin/viewer/vendor/layout-geometry.js` and
covered by `test/layoutGeometry.test.ts`), which also turns plan pixels into lat/lng for previews.

The viewer writes nothing. Saving features and arcs, and asking to publish them, belong to the
connector's layout tools (`layout_features_upsert`, `layout_edges_upsert`, their `_remove` tools and
`layout_publish_request`, ADR-0032 in backend-mono). `viewer_layout_preview` answers with the exact
items `layout_features_upsert` takes. The skill `layout-mapping` is the workflow.

## Usage metrics in the chat

`viewer_metrics` reads the portal's usage analytics (BigQuery, refreshed daily) for the client the
viewer shows, with the signed-in person's own token: MapVX staff through the staff routes
(`/admin/analytics/*`, any client), everyone else through the client routes (`/analytics/*`), where
the portal checks membership and whether analytics are on for that client. The result goes to Claude
as is (a few kilobytes) and the desktop app draws it with `widget-metrics/` (built into
`plugin/dist/metrics.html`): KPI tiles with the change against the previous period, sessions per day
by origin, and sortable, filterable tables. The page loads nothing from the network.

The connector's `analytics_*` tools work on the analytics configuration behind these numbers
(sources, rules, map rules) as drafts; the numbers themselves come from `viewer_metrics`.

## Personalization in the chat

`viewer_appearance` is the portal's Personalización (Kioscos y pantallas) for one map. The viewer
reads the map's configuration layers with the signed-in person's token
(`plugin/viewer/appearance.js`: `GET /config-layers/places/:placeFb/layers`, `POST …/effective` with
and without drafts, and `GET /config-layers/layers/:id` for the draft and the Directory menu; the
portal keeps these routes to MapVX staff). `server/appearance.ts` is a port of the portal's settings
model and theme builder (`channels-appearance.model.ts`, `appearance-theme.ts`), covered by
`test/appearance.test.ts`: it reads the settings back from a theme, checks a proposed change with
the portal's rules, and builds the whole `css_customization` the connector's `config_draft_update`
saves.

The desktop app draws `widget-appearance/` (built into `plugin/dist/appearance.html`): the kiosk or
QR preview (the inline map's floor with the settings' pins, "Estás aquí", map controls, the rail,
the welcome text and the category grid) and the five tabs as editors. Edits are previewed in the
page with the same module; "Ask Claude to save it" sends Claude a message with the change, and
Claude saves it through the connector. The page loads only Google fonts (`resourceDomains`:
fonts.googleapis.com and fonts.gstatic.com); uploaded fonts, icons, pin shapes, category pictures
and store logos come embedded in the result, and Font Awesome's free icons come from
`plugin/dist/fa-icons.json` (built from `@fortawesome/free-*-svg-icons`; the portal's Pro kit icons
fall back to a neutral one).

### Files

A custom font, replaced icons, a pin shape and category pictures can come from the person's computer
(a path in the input) or be picked in the widget. `server/appearanceAssets.ts` checks them as
backend-mono's upload does (`appearanceAssetInspection.ts`: type by content, size per kind, no
unsafe SVG) and holds the portal's rules for naming a font and matching icon files by name;
`server/appearanceFiles.ts` reads them, keeps the widget's under the system's temporary folder
(`mapvx-appearance/`, by sha256) and remembers which were checked. The widget hands its files over
with `appearance_file_stash`, a tool only the page can call, so its message to Claude names them
(`file://`) instead of carrying them. Saving starts with the uploads: the connector's
`config_asset_upload_start` (or nothing more when MapVX already holds the file), this plugin's
`appearance_upload_file` (a presigned `multipart/form-data` `POST` of a checked file, the signed
fields first and the file last, to the https link of MapVX's storage the connector answered, and
nothing else) and `config_asset_upload_finish`; `viewer_appearance`, called again with the stored
URLs (`assetUrls`), answers the draft calls. Covered by `test/appearanceFiles.test.ts`.

## Skills, agent and rules

| Part                     | Where                            | What it is for                                                                                                                                                                    |
| ------------------------ | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skill `mapvx`            | `plugin/skills/mapvx/`           | Opening and moving the viewer; routes; which tool for which question                                                                                                              |
| Skill `map-audit`        | `plugin/skills/map-audit/`       | Auditing a map's content: checks, false positives (`checks.md`) and the report format                                                                                             |
| Skill `layout-mapping`   | `plugin/skills/layout-mapping/`  | Mapping a floor on the layout editor's draft: read the plan, preview, save through the connector, publish only when asked                                                         |
| Skill `personalization`  | `plugin/skills/personalization/` | The kiosks' and QR's look: read, preview, save the theme and categories through the connector, publish only when asked                                                            |
| Skill `sdk-integration`  | `plugin/skills/sdk-integration/` | Writing or debugging code with `@mapvx/web-js`; `api.md` and `config.md` are generated from the 4.9.0 source                                                                      |
| Agent `mapvx:map-expert` | `plugin/agents/map-expert.md`    | Longer map work in its own context: audits, questions over every place, routes, SDK help. Uses the viewer tools, Read, Grep, Glob and WebFetch only, and edits no file            |
| Rules of use             | `plugin/rules/usage.md`          | Loaded into every session by a `SessionStart` hook (`plugin/hooks/hooks.json`): vocabulary, data only from tools, no secrets, client data kept apart, extra rules for MapVX staff |

Plugins cannot ship a `CLAUDE.md` or `.claude/rules/`, so the rules travel as hook output. Call the
agent with `@agent-mapvx:map-expert` or by asking Claude to use it. Its skills are preloaded when it
runs as a subagent, not when started as the main session with `claude --agent`.

When `api.md` / `config.md` go stale after an SDK release, regenerate them from the release's
`src/sdk.ts`, `src/map/map.ts`, `src/domain/models/mapConfig.ts` and `src/config/sdkConfig.ts`.

On a map whose shapes are not linked to its places, a click on the map selects nothing and a
selected place is marked with a pin only.

## Requirements

- Node.js 20 or later on the `PATH` Claude Code starts programs with.
- A MapVX portal account to sign in with in the viewer (Google or email and password).

## Try it locally

```bash
claude --plugin-dir /path/to/claude-plugin/plugin
```

Then run `/mapvx`. The viewer uses production, Spanish and port 47821. To develop against something
else, set these variables in the shell that starts Claude Code, or under `env` in its
`settings.json`:

| Variable            | What it is                   | Default      |
| ------------------- | ---------------------------- | ------------ |
| `MAPVX_ENVIRONMENT` | `production` or `staging`    | `production` |
| `MAPVX_LANG`        | Language of names and labels | `es`         |
| `MAPVX_VIEWER_PORT` | Local port of the viewer     | `47821`      |

They are not plugin options (`userConfig`) on purpose: in a cloud chat linked to a computer, the
Claude desktop app does not start a server whose `command`, `args` or `env` reference
`${user_config.*}` (it reports `user_config_unsupported`), even when every option has a default.
Those chats always use the defaults.

## How it works

```text
Claude Code ── stdio ──▶ dist/server.mjs  (MCP server: viewer_open)
                              │
                              └─ http://localhost:<port>/   viewer page + vendored SDK
```

- `viewer_open` starts the HTTP server on first use and returns the address to open. If the port is
  taken it tries the next nine.
- The page asks `/session` for its settings (environment, language, the portal's public Firebase
  config), signs the person in, then talks to MapVX directly from the browser, like any site that
  uses the SDK. The local server never calls MapVX.
- The other tools send commands to the page: the page reads them from `/events` (Server-Sent Events,
  read with `fetch` so the launch key goes in a header) and posts each answer to `/result`. The
  newest open page gets the commands. A command that does not get an answer in 10 seconds (60 when
  it loads a map) fails, which usually means the viewer is hidden.
- The viewer is read-only: it shows published content as the signed-in account sees it.

## Signing in

The viewer shows the maps of your own clients, signed in with your MapVX portal account (Google or
email and password, the same Firebase project as the portal of the chosen environment). There is no
api key: since 0.6.0 (`@mapvx/web-js` 4.10.0) routes go out with the same sign-in.

- Signing in happens in the page (`plugin/viewer/auth.js`, Firebase Auth vendored in
  `plugin/viewer/vendor/firebase/`). Firebase keeps the session in the browser's storage for the
  viewer's origin, so changing the port means signing in again.
- The client button in the header searches the person's clients. For MapVX staff (a "MapVX Admin" or
  "MapVX View" role, the portal's own test) it also searches every client, through the portal's
  `GET /clients`, to show one they are not a member of. The choice is remembered per environment.
  The account menu, under the person's name, shows the environment and signs out.
- Your clients come from the portal's `GET /users/me`; maps, places and the map style from the SDK's
  bearer routes (`/api/portal/*`); routes from `api.mapvx.app/api/sdk/v2/route`. The ID token stays
  in the page: it is not logged, not stored by the viewer and not sent to the local server. Firebase
  renews it every hour and the viewer hands each new one to the SDK (`sdk.setAuthToken`).
- A route the account may not compute answers 403, and the viewer says so.
- An account whose password an administrator set is asked to change it in the portal first.

## What protects the viewer

The viewer is a local page other sites and processes must not drive, so `/session`, `/events` and
`/result` answer only when all of these hold:

- the request names a loopback host on the viewer's port (no DNS rebinding),
- it comes from the viewer's own origin (no other site),
- it carries the launch key, a random value created each time the server starts. The key travels in
  the fragment of the address Claude opens, which browsers never send to a server, and the page
  removes it from the address bar at once.

The server listens on the loopback interface only, serves a fixed list of files, and sends a content
security policy that allows the SDK's `blob:` worker and HTTPS requests and nothing else, plus two
sources Google sign-in needs: scripts from `https://apis.google.com` (Firebase's popup helper) and a
frame from the environment's Firebase auth domain (it receives the popup's result).

## Development

```bash
npm install --omit=optional  # also installs the git hooks (husky)
npm run build                # bundles the server and widgets into plugin/dist, the SDK into plugin/viewer/vendor
npm run lint                 # ESLint (npm run lint:fix to fix what it can)
npm run format               # Prettier (npm run format:check only checks)
npm run typecheck
npm test                     # needs Node 22.18 or later (runs the TypeScript tests directly)
npm run test:coverage        # the same, writing coverage/lcov.info for SonarQube
npm run validate             # validates the marketplace (repository root) and the plugin (plugin/)
```

Two git hooks run on each commit: `pre-commit` lints and formats the staged files (lint-staged), and
`commit-msg` checks the message with commitlint. Messages follow Conventional Commits, with an
optional gitmoji in front: `:sparkles: feat(viewer): show the floor's places`.

What gets installed is `plugin/` only, as `.claude-plugin/marketplace.json` says: the manifest,
skills, agent, rules and hook, the viewer page and the built files. Everything to develop it
(`package.json`, `server/`, `widget/`, `widget-metrics/`, `scripts/`, `test/`) stays at the
repository root, outside the plugin: Claude Code installs a plugin's npm dependencies when it finds
a `package.json` and a lockfile in it, which here would be 580 MB of development tools.

`plugin/dist/`, `plugin/viewer/vendor/` and `plugin/THIRD_PARTY_NOTICES.md` are committed on
purpose: a plugin is installed by cloning the repository, with no build step. Run `npm run build`
after changing `server/`, `widget/`, `widget-metrics/` or the SDK version, and commit the result.

### Documentation site

`docs/` is the public documentation at
[docs.mapvx.app/claude-plugin](https://docs.mapvx.app/claude-plugin/), an Astro Starlight site in
Spanish. It is not part of the plugin: Claude Code installs `plugin/` only, so the site, its
screenshots and its dependencies never reach an installed copy (they do travel in the marketplace's
clone of the repository, so keep screenshots small).

- **Reference, generated.** `npm run docs:reference` (`scripts/docsReference.ts`) builds the server
  in process, lists its tools as a client does and reads the skills, the agent, the rules and the
  manifest from `plugin/`. The site renders them; nothing about a tool's name, description or schema
  is written by hand.
- **What people read about each tool and skill**, in Spanish, is in `docs/src/data/catalog.ts`.
  `test/docsCoverage.test.ts` fails when a tool, skill or agent has no entry there.
- **Captures are real.** `docs/capture/harness.mjs` runs the built server, calls its tools and saves
  each call (redacted: no launch key, token, api key or email) to `docs/src/data/runs/`; it also
  hosts the MCP Apps pages with a run's result to screenshot them. `docs/capture/terminal.mjs`
  records terminal sessions to `docs/src/data/terminal/`. Screenshots live in
  `docs/src/assets/capturas/`.

```bash
cd docs && npm ci
npm run dev      # regenerates the reference, then http://localhost:4321/claude-plugin/
npm run build    # reference, astro check and the static site in docs/dist
```

The `Docs` workflow (`.github/workflows/docs.yml`) builds the site on every pull request. When
semantic-release publishes a version, CI's `docs` job calls it with the new tag and it publishes to
`s3://$DOCS_BUCKET/claude-plugin/` (`aws s3 sync --delete`) and invalidates `/claude-plugin/*` only.
It needs the repository variables `AWS_DOCS_ROLE_TO_ASSUME`, `DOCS_BUCKET` and
`DOCS_DISTRIBUTION_ID`; the role is `claude-plugin` in `local.docs_repos` (architecture, `docs.tf`).
A `docs:` commit releases nothing, so documentation changes go out with the next release, or by hand
from Actions → Docs → Run workflow on `main`.

### Releasing

Releases are made by semantic-release (`.releaserc.cjs`), from the commits merged to `main`; nothing
is bumped by hand. After the CI's quality job passes on `main`, the release job reads the commits
since the last tag: `feat` makes a minor release, `fix`, `perf` and `refactor` a patch, and a `!`
after the type (or a `BREAKING CHANGE:` footer) a major one; `docs`, `style`, `test`, `ci`, `build`
and `chore` release nothing. When there is a release it writes the version into
`plugin/.claude-plugin/plugin.json` and `package.json`, adds the notes to `CHANGELOG.md`, commits
them to `main` as `:bookmark: chore(release): X.Y.Z`, and publishes the `vX.Y.Z` tag and the GitHub
release. The server reads its version from the manifest, so a release needs no rebuild.

`npm run release:dry-run` shows what the next release would be, without publishing anything.

Installed copies only update when the version changes: `claude plugin marketplace update mapvx` and
then `claude plugin update mapvx@mapvx`.

### Quality

The CI (`.github/workflows/ci.yml`) runs on every push and pull request: lint, format, types, tests
with coverage, and a check that the committed `plugin/dist` and `plugin/viewer/vendor` are what the
sources build to. It then sends the analysis to SonarQube (the project in
`sonar-project.properties`, on `sonarqube.mapvx.app`) when the repository has a `SONAR_TOKEN`
secret; the quality gate lives in SonarQube and does not block the CI.

To work on the page without Claude Code:

```bash
npm run dev:viewer
```

It prints the address to open; sign in there. A map only loads while the page is visible: browsers
give a hidden tab or pane no animation frames, and the map waits for one.

## License

Proprietary: see [LICENSE](LICENSE). You may install and use the plugin to work with MapVX services;
copying, modifying, redistributing it or using it for a competing product is not allowed. The
packages it bundles keep their own licenses, listed in `plugin/THIRD_PARTY_NOTICES.md`, and the
MapVX web SDK in `plugin/viewer/vendor/mapvx/` keeps its own. Issues are welcome; see
[CONTRIBUTING.md](CONTRIBUTING.md) and, for security problems, [SECURITY.md](SECURITY.md).
