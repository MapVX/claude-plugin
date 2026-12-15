---
name: mapvx
description: Show and move a MapVX map in the local viewer. Use when the person asks to see, open, find or check a MapVX map, venue, floor, store or place on the map, or runs /mapvx.
---

# MapVX viewer

The viewer is a local page that draws a MapVX map with the web SDK. It shows published content as
the MapVX account signed in to the viewer sees it. It changes nothing in MapVX. The tools of this plugin's `viewer` server open it and move
it.

## Opening it

1. Call `viewer_open`. Pass `map` when you already have the map's id.
   - If the result says `connected: true`, a viewer is already open: use `viewer_show_map`
     instead of opening another one.
   - The first time, the viewer asks the person to sign in with their MapVX account (Google or
     email and password). They do it in the viewer, never in the chat: do not ask for a password.
   - The maps are those of one client at a time. If the map the person wants is not in
     `sdk_map_list`, ask them to pick its client in the viewer's header (MapVX staff can search
     any client there).
2. Open the returned `url` exactly as given, fragment included:
   - With a Browser pane (Claude desktop app): open it there, so the map sits next to the
     conversation.
   - Without one (terminal, VS Code): give the person the link to open in their browser.

## Moving it

The other tools act on the open viewer. Until the page is open they answer that it is not.

| To                                                          | Call                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------- |
| Know what is on screen (map, floor, floors, selection)      | `viewer_get_state`                                      |
| List the maps the key can see, with ids                     | `sdk_map_list`                                          |
| Find a place's id by name or category                       | `sdk_place_search` (another map: pass `map`)            |
| Show a map                                                  | `viewer_show_map`                                       |
| Show one place (changes floor, frames it, marks it)         | `viewer_show_place`                                     |
| Change floor                                                | `viewer_set_floor` (key or name, for example "Piso 2")  |
| Color several places at once                                | `viewer_highlight_places` (empty list removes it)       |
| Drop labelled pins at coordinates                           | `viewer_add_markers`                                    |
| Draw a walking route between two places, with its steps     | `viewer_show_route` (`accessible: true` for step-free)  |
| Every place of a map with counts by floor and category      | `sdk_map_places`                                        |
| Places the map draws no area for                            | `viewer_check_shapes`                                   |
| Keep a map of the answer in the chat (desktop app)          | `viewer_inline_map` (after highlighting or routing)     |
| Usage of the client: sessions, searches, routes (signed in) | `viewer_metrics` (`report`: overview, searches, routes) |
| How the map's kiosks and QR look (staff; preview, edit)     | `viewer_appearance` (skill `personalization`)           |
| Remove selection, highlights, pins and routes               | `viewer_clear`                                          |

Deeper work has its own skills: auditing a map's content (`map-audit`), integrating the web SDK in
code (`sdk-integration`), the kiosks' and QR's look (`personalization`), mapping a floor
(`layout-mapping`) and, for MapVX staff, the Sync Center, route errors, the route cache and API
keys (`operations`). For a long piece of map work, hand it to the `mapvx:map-expert` agent.

Typical request, "how do I get from Adidas to the cinema without stairs":

1. `sdk_place_search` for each place → their ids (ask if a name matches several).
2. `viewer_show_route` with `from`, `to` and `accessible: true`.
3. Answer with the distance, the time, the floors crossed and the steps, in the person's words;
   the route is on screen.

Typical request, "show me Dunkin' in Parque Arauco":

1. `sdk_map_list` → the id of Parque Arauco.
2. `sdk_place_search` with `query: "dunkin"` and that `map` → one or more places with ids and floors.
3. If there are several, say which floors they are on and ask, or pick the one the person meant.
4. `viewer_show_place` with the place id and the `map`.

The plugin's MapVX agent connector (the `connector` server, authorized once in `/mcp`) finds
content too, including drafts the SDK does not serve yet; pass the ids it returns. To show where
an unpublished place would go, use `viewer_add_markers` with its coordinates. It also reads and
drafts what the viewer does not show: a client's events, a map's maps groups and floors, its kiosks,
campaigns, ads and offers. Each change is a draft or a proposal at the revision just read; MapVX
staff approve proposals in the portal.

## Rules

- Pass ids you got from a tool; never invent one.
- A tool that times out usually means the viewer is hidden: a hidden pane or background tab
  cannot draw the map. Ask the person to bring it to the front, then try again.
- Never ask for a password or a token. The `url` carries a launch key in its fragment:
  use it to open the viewer; do not copy it into files, commits or messages to other people.
- Say **map** for the place other places hang from, **place** for a store, room or point of
  interest inside it, and **client** for the company that owns the maps.
- The viewer shows what the SDK serves, which can lag a few minutes behind a publish.
