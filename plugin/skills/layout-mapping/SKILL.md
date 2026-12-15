---
name: layout-mapping
description: Map a MapVX floor with AI on the layout editor's draft — trace spaces (stores, rooms, corridors), walls, stairs, escalators and lifts, doors and entrances, points of interest, route points and arcs from the floor plan, fill in names, categories, tags and keywords, save them as drafts and, only when asked, request publishing. Use when someone asks to map, digitize, trace, draw or complete the layout of a MapVX floor or venue, or to add or fix spaces, entrances, stairs or routes in the map editor.
---

# Mapping a floor on the layout editor's draft

The layout editor (`/maps/editor` in the MapVX portal) keeps one **draft** per maps group: what
people and Claude save there is visible to everyone in the editor at once, and nothing reaches
visitors until it is published. This skill traces that draft from the floor plan, previews it in
the viewer, saves it through the MapVX agent connector, and asks for publishing only when the
person says so. Follow the plugin's rules of use throughout.

Two sides, never mixed:

- **The viewer** (`viewer_show_layout`, `viewer_layout_*`) reads the draft and the plan and
  previews proposals. It saves nothing.
- **The connector** (`connector` server) saves drafts and requests publishing: `layout_get`,
  `layout_floor_get`, `layout_features_upsert`, `layout_features_remove`, `layout_edges_upsert`,
  `layout_edges_remove`, `layout_publish_request`. If they are missing, the connector needs
  authorizing (or re-authorizing after an update) in `/mcp`: stop after the preview and say so.

## Steps

1. **Confirm the map and the maps group.** Connector `whoami`, `map_list`, then `map_get`: it
   lists the map's maps groups with their floors. Ask which group when there are several.
2. **Show the draft.** `viewer_get_state`; open the viewer if needed (`viewer_open`) and show a
   published map at the same venue (`viewer_show_map`, ids from `sdk_map_list`: the viewer's id can
   differ from the connector's firebaseId). A venue being mapped for the first time often has
   nothing published: any map works, the layout draws at its own position. Staff may need to
   switch the viewer's client in its header first. Then `viewer_show_layout` with `group`. It keeps
   its own floor (`floor` picks it). Note each floor's `revision` and whether its plan is placed.
3. **Read what is there.** `viewer_layout_features` for the floor (with `geometry: "pixels"` to
   compare with the plan). Do not redraw what exists: change it by its `id`.
4. **Read the plan.** `viewer_layout_plane_image` for the whole floor, then by regions
   (`region`, full-plan pixels; about 500×700 shows a store's walls clearly) wherever stores are
   small or dense. The grid is labelled in full-plan pixels: read corners off it and pass them as
   they are (no `frame`).
5. **Propose.** `viewer_layout_preview` with the features of one area at a time (up to ~20), as
   `pixels` with that picture's `frame`:
   - stores and rooms: `space`, `spaceKind: "room"`, a ring of corners in order, not closed;
     corridors `corridor`, common areas `area`, columns `column`. **Every store is a place**: give
     its space `placeId`, the store's place (`place_search` for one with its name; none, then
     `place_create` a draft on that floor at the space's centre) before previewing;
   - doors and entrances: `door` on the wall, `category` (`entrance`, `exit`, `parking_access`,
     `vehicle_dropoff`). **A store's entrance always points at the store's polygon**:
     `storeOf: "#k"` (the store's space in the same call) or the space's id, so the door takes that
     space's place as its `storeId`. The connector refuses a door with a category and no store.
     A place still in draft links like a published one: save the space with its `placeId` and the
     door with its `storeId` in the same call. The answer lists those places under
     `unpublishedPlaces`: visitors and totems see them only once they are published, so tell the
     person which ones and offer `publish_request` for them;
   - stairs, escalators and lifts: a `routePoint` with `connectorKind` and `connectorLevels`
     (the floors it reaches); a lift is always a `routePoint`;
   - route points (`alias` G1, G2…) and `edges` between them (`#n` is feature n of the same call).
     Fix every `error`; read every `warning` (overlaps, points outside the floor) and fix or explain
     it. `viewer_layout_capture` shows the preview over the plan: check it lands on the drawing.
6. **Ask before saving.** Show the person the preview in the chat with `viewer_inline_map` (it
   draws the plan, the draft and the preview in orange), say how many features of each kind will be
   saved on which floor, and wait for a yes. Never save more than was shown.
7. **Save.** `layout_features_upsert {group, floor, revision, features}` with `features` exactly
   as the preview returned them (new ones carry no id; the connector gives each one, in the same
   order, in its answer). Then, if there are arcs, `layout_edges_upsert` with the revision that
   answer gave, replacing each `#k` with the id of feature k. On `stale_revision`, someone saved the
   floor meanwhile: `viewer_show_layout` again, check the change still fits, redo it. To delete:
   `layout_features_remove` / `layout_edges_remove`, after the person names what goes.
8. **Check.** `viewer_show_layout` again: the new features are drawn as draft. `viewer_inline_map`
   leaves what was saved in the chat. Give the person the editor link the connector returned.
9. **Fill the data.** Names go on the feature; `category`, `tagLabels` and `keywords` are passed to
   the preview as fields and saved inside `properties`. A space or point with `placeId` also adds
   its tag labels and keywords to that place's draft. For the rest of the place: `place_update`
   (description), `place_set_category`, `place_set_hours`.
10. **Publish only when asked.** `layout_publish_request` creates a proposal; a person with the
    editor permission approves it in the portal, and the map changes after that. Give the link and
    say it is waiting for approval until it is.

## Rules of thumb

- A wall is saved by its axis line; the connector stores its outline (`properties.wallLine` is the
  axis when you read it back). Move a wall by sending new axis points.
- Trace walls of stores as the plan draws them; neighbouring stores share edges and must not
  overlap. Leave corridors as their own spaces.
- One store, one space. Do not split a store into several polygons unless the plan does.
- Never invent a name. A store with no readable name gets none; say which ones are unnamed.
- A plan that is not placed (`plane` "uploaded, not placed") cannot be traced in pixels: ask the
  person to position it in the portal (floor plans, "Posicionar").
- The viewer reads the environment it was opened in; the connector writes production. Map in
  production only.
