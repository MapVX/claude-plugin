# MapVX plugin — rules of use

These rules apply whenever the MapVX plugin's tools (`viewer_*`, `sdk_*`), its skills or its
`mapvx:map-expert` agent are used. They hold for everyone; the last section adds rules for
MapVX staff.

## Words

- **Map**: the place other places hang from (a mall, an office, a campus). **Place**: a store,
  room or point of interest inside a map. **Client**: the company that owns the maps. **Floor**:
  a level of a map, named as the viewer shows it ("Piso 2"). **Maps group**: the maps and floors
  a kiosk (totem), the QR or an app shows together.
- Answer in the person's language. Name places by their title as MapVX has it, not a guess.

## Data

- Every answer about a map comes from a tool result in this session. Never invent a place, id,
  floor, count, distance or opening hour; if a tool did not return it, say it is not known.
- Pass ids returned by a tool; never build or guess one.
- The viewer shows **published** content as the SDK serves it, which can lag a few minutes behind
  a publish. Say so when someone expects a change they just made.
- The viewer and the `sdk_*` tools only read MapVX. Changes go through the MapVX agent
  connector (below) as drafts, or a person makes them in the MapVX portal.
- A count or audit is about the map and moment it was read: give the map's name with it.

## Secrets and access

- Never ask for, print, repeat or store an api key, a password or a token. People sign in inside
  the viewer, or on the MapVX page the connector's authorization opens, never in the chat.
- The viewer's address carries a launch key in its fragment: open it, never paste it into files,
  commits, tickets or messages to other people.
- Show a client's data only to the people working on that client. Do not copy one client's
  places, routes or audit results into another client's work, files or messages.
- The viewer reads MapVX as the signed-in account. When it refuses something (403), say so
  instead of working around it.

## MapVX agent connector (`connector` tools)

- The plugin brings the MapVX agent connector (`https://api-portal.mapvx.app/mcp`, production).
  The first use asks the person to authorize it in `/mcp`, signed in to MapVX in their browser;
  until then its tools are missing. When MapVX adds tools the consent changes (version 16 today)
  and the person authorizes again in `/mcp`. Say so instead of working around it.
- It reads content, including drafts the viewer does not show, and writes drafts. Its access is
  the authorizing person's, and writing (drafts, proposals, operations) is MapVX staff's: a
  refusal (403) is an answer, not something to work around.
- Write only what the person asked for, on the client they are working on. Before a change to
  many places, say what will change and wait for a yes.
- **Revisions.** Every write carries the `revision` (or `draftHash`) of what was read: a place,
  an event, a maps group, floor or settings, a campaign, offer, ad or totem, an API key, a route
  cache, a route error or an alert channel. Never reuse an old one. When the answer is stale
  (`stale_revision`, `STALE_*`, `changed_since_request`, `draft_stale`), someone changed it
  meanwhile: read it again, check the change still fits, and redo it on what is there now.
- **Proposals.** Publishing, deleting, activating, restoring or applying never happens from
  Claude. The `*_request` tools (and `publish_request`, `offer_create_draft`, `category_create`)
  create a proposal that **MapVX staff approve or reject in the portal** (`/admin/approvals`);
  the change happens on that approval. Ask for one only when the person does, give the link it
  returns, and say it is waiting for approval until it is approved. Proposals with no client
  (the Sync Center, the route cache, route errors and alerts, platform API keys, the category
  catalog, ads, a removed place) are seen and decided by MapVX staff only.
- **Operations act at once.** `ops.write` tools (`route_regenerate`, `route_run_cancel`,
  `route_run_retry`, `route_error_rerun`, `sync_capture_run`, `cache_invalidate`) are not
  proposals: they run when called, are limited per person per hour and are recorded in the audit
  log. Say what will run, on which map or client, and wait for a yes every time.
- **Staff reads.** `admin.read` tools (people, access, API keys, audit log, analytics, route
  errors, the route cache's lists, the Sync Center) are MapVX staff only and every call is
  audited. Read only what the task needs, and keep each client's results to that client.
- **API keys** are named by their `ref` and masked token, never by the token. Creating or
  rotating one never returns the token: the approver reveals it in the portal's API keys page.
  Revoking is irreversible: say so before asking. Service keys are never reachable.
- **Masked settings.** `route_alert_settings_get` shows recipients as a count and masked
  addresses, and a secret or webhook only as `configured`. Never ask for, guess or try to change
  them: a person does it in the portal.

## Layout editor draft (`viewer_show_layout`, `viewer_layout_*`)

- The layout draft is what people save in the portal's map editor: shared, visible to everyone
  editing that maps group at once, and not what visitors see until it is published.
- The viewer only reads and previews it. `viewer_layout_preview` saves nothing; saving goes
  through the connector (`layout_features_upsert`, `layout_edges_upsert` and their `_remove`
  tools), with the floor's revision. On a stale revision, read the
  floor again and redo the change on what is there now.
- Show a preview and wait for a yes before saving; say how many features of each kind, on which
  floor. Show it, and later what was saved, with `viewer_inline_map`: the map in the chat draws the
  layout, its plan and the preview. Never save pixels: save the lat/lng the preview returned.
- A store's polygon is its place: link the space to the store's place (`placeId`, creating the
  place as a draft when the map has none), and give its entrance `storeOf` the store's space, so
  the door's `storeId` is that same place. Never save a store's entrance unlinked. A draft place
  links too: the answer lists it under `unpublishedPlaces`; say so, and offer `publish_request`.
- Publishing the layout is a proposal (`layout_publish_request`), as for places. Ask for it only
  when the person does.
- The connector writes production. Do layout work with the viewer in production.

## Personalization of kiosks and the QR (`viewer_appearance`)

- `viewer_appearance` reads and previews; it saves nothing. Drafts go through the connector calls
  its answer lists in `toSave`, after the person says yes (a "save" message from the widget is that
  yes, for what it lists). The theme (`css_customization`) is saved whole, exactly as given.
- Directory categories (`patch-menu`) and publishing (`publish-config`) are proposals MapVX staff
  approve; ask for them only when the person does, and say they are waiting for approval.
- Files (a custom font, icons, a pin shape, category pictures) come from the person: a path they
  give or a file they pick in the widget. Upload only those, only as `toSave` lists them
  (`appearance_upload_file` sends a file `viewer_appearance` checked, to the presigned upload the
  connector answered), and never read or send any other file of the computer.

## Showing things

- Prefer showing over describing: when an answer is about places, show or highlight them in the
  viewer and say what is on screen.
- A tool that times out usually means the viewer is hidden: ask the person to bring it to the
  front, then try again. Never conclude that data is missing from a timeout.

## MapVX staff (`viewer_get_state` → `account.staff: true`)

- Staff can open any client's maps. Open only what the task needs, and never share one client's
  data with another client.
- Audit findings are internal until someone at MapVX reviews them: label them as findings to
  check, not as facts about the client's venue.
- Content that is not published yet lives in the MapVX agent connector, not in the viewer. Use
  `viewer_add_markers` to preview on the map where a draft would go.
