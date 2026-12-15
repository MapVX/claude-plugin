---
name: map-audit
description: Audit the content of a MapVX map — places with no shape or position, missing or inconsistent categories, duplicated or badly written names, empty floors, places missing a description, logo or opening hours; what its kiosks, events, campaigns, ads and offers show; and, for MapVX staff, its route errors, route cache and Sync Center failures or pending changes — and show the findings in the viewer. Use when someone asks to review, check, audit, clean up or find problems in a MapVX map or venue, or to check it before an event.
---

# Auditing a MapVX map

An audit reads one map as the SDK serves it (published content only) and reports what looks
wrong, with each finding shown on the map. With the MapVX agent connector authorized, it also
reads what the viewer does not show: the map's kiosks, events, campaigns, ads and offers and, for
MapVX staff, its route errors, route cache and Sync Center. It changes nothing: fixes are drafts or
proposals the person asks for afterwards, or are made in the MapVX portal.
Follow the plugin's rules of use, in particular: every number comes from a tool result, and audit
findings are things to check, not verdicts.

## Steps

1. **Open the map.** `viewer_get_state`; if another map is shown, `viewer_show_map` (ids from
   `sdk_map_list`). Note the map's title and `mode`.
2. **Read every place.** `sdk_map_places` with `includeHidden: true` and `limit: 500`; repeat with
   `offset` while `returned` is 500. Keep `summary` (counts by floor and category).
3. **Check shapes.** `viewer_check_shapes` (all floors; about a second per floor). Any floor with
   `checked: false` was not drawn: ask for the viewer to be in front and check that floor again.
4. **Run the checks below** over what you read. Work from the data; do not guess.
5. **Read beyond the places** when the connector is there (its tools are missing until it is
   authorized in `/mcp`: then list these checks under "Not checked"). `whoami`, `map_list` and
   `map_get` give the map's id, `firebaseId`, client and maps groups. Then, as the person asks or
   all of them for a full audit:
   - kiosks: `kiosk_list {map}` (all pages);
   - events: `event_list {client}`, then `event_get` for the active and draft ones that touch this
     map;
   - campaigns: `campaign_list {mapsGroup}` for each maps group; ads: `ad_list {kiosk}` per kiosk
     (or `{place}`); offers: `offer_list {place}` for the stores the person names (offers are read
     place by place: do not read every place's);
   - staff only (`whoami` → `staff: true`; every read is audited): `route_errors_stats_get` with
     `venue: [firebaseId]` (an array), for the period the person asks for (default the last 7 days; say which one you read),
     `route_error_repeated_list` with the same filters for the pairs that keep failing,
     `route_cache_status_get {map: firebaseId}`, and `sync_failure_list {client}` and
     `sync_pending_change_list {client, parentPlaceId: firebaseId}` when the client syncs a CMS
     (`sync_company_status_list`).
6. **Show the worst findings**: `viewer_highlight_places` with the ids of one finding at a time
   (it shows the current floor: change floor with `viewer_set_floor` as you go), or
   `viewer_add_markers` for places with a position but no shape.
7. **Report** in the format below.

## Checks

Read [checks.md](checks.md) for each check's exact rule, its severity and its usual false
positives. In short:

| Check                                                                                           | Severity                                            |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Visible place with no position                                                                  | High                                                |
| Visible place with no shape (not an access, elevator, stairs, ATM or other point-like category) | High                                                |
| Visible place with no category                                                                  | High                                                |
| Same title twice on the same floor                                                              | Medium                                              |
| Same code on several places                                                                     | Medium                                              |
| Place on no floor, or on a floor the map does not have                                          | Medium                                              |
| Floor with no visible places                                                                    | Medium                                              |
| Category used once, or near-duplicate categories ("Zapatería" / "Calzado")                      | Low                                                 |
| General category that is an id, or a place with a different category per floor                  | Low                                                 |
| Title with leading/trailing spaces, double spaces, all caps or a typo-like pattern              | Low                                                 |
| Store with no logo, description or opening hours                                                | Low (content completeness)                          |
| Hidden places                                                                                   | Info only: list how many, never flag them as errors |
| Active event that ended, or a published event with no place or picture                          | Medium                                              |
| Kiosk inactive, on no floor, or with no campaign while its group has some                       | Medium                                              |
| Campaign or ad active past its end date, or scheduled with no media                             | Medium                                              |
| Offer whose place is hidden or gone, or with no hours                                           | Low                                                 |
| Route errors: failure rate, pairs that keep failing, a stale route cache (staff)                | High when routes fail now; else Medium              |
| Sync Center failures in the last 7 days, or pending changes older than 14 days (staff)          | Medium                                              |

## Report format

```markdown
## Audit: <map title> (<client if known>) — <date>

Read: <total> places (<hidden> hidden) on <floors> floors; shapes checked on <n> floors.

### High

- **<check>** — <n> places: <title> (<floor>), … — shown on the map: <yes/how>

### Medium

…

### Low

…

### Kiosks, events, campaigns, ads and offers

…

### Routes and Sync Center (staff)

…

### Not checked

- <what could not be checked and why (e.g. floor not drawn, route refused for this account)>
```

Keep each finding to one line per place, at most 15 places per finding (then "and N more").
Offer to show any finding on the map, or to export the full list as a CSV file. Offer fixes only
as what they are: a draft (a place, an event, a campaign or an ad still in draft) or a proposal
MapVX staff approve (publishing, deactivating, deleting, accepting Sync Center changes,
regenerating routes). Re-running a route error or capturing a CMS act at once: never do them as
part of the audit; the `operations` skill covers them, after the person's yes.
