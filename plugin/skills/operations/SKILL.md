---
name: operations
description: MapVX staff operations through the MapVX agent connector — review and resolve the Sync Center (a client's CMS changes waiting to be accepted or rejected, and its failures), investigate route errors and the route cache (which maps fail to route, re-run a failure, mark it as expected, regenerate a map's routes), adjust route alert channels, and manage a client's SDK API keys by reference (create, change origins or endpoints, rotate, revoke) without ever seeing a token. Use when MapVX staff ask about sync, CMS changes, route errors, failed routes, the route cache, route alerts or API keys.
---

# MapVX staff operations

These flows belong to **MapVX staff**: the connector refuses them to everyone else (403), and
their proposals have no client, so only staff see and approve them in the portal's
`/admin/approvals`. Follow the plugin's rules of use throughout; this skill adds how each flow
goes. If the connector's tools for a flow are missing, it needs authorizing (or authorizing
again after an update) in `/mcp`: say so and stop.

Three kinds of tool, never mixed up:

- **Reads** (`admin.read`, and `route_cache_status_get`): change nothing, and every call is
  recorded in the audit log. Read what the question needs, not every client.
- **Proposals** (`*_request`): change nothing when called. They store the change at the revision
  you read; MapVX staff approve it in the portal, and it runs then. Give the link, say it waits for
  approval.
- **Operations** (`ops.write`: `route_regenerate`, `route_run_cancel`, `route_run_retry`,
  `route_error_rerun`, `sync_capture_run`, `cache_invalidate`): run **at once**, are limited per
  person per hour and are audited. Before each one say what will run, on which map or client, and
  wait for a yes. Never chain them, and never run one as a side effect of a read.

## Sync Center: a client's CMS changes

1. **Find the client.** `sync_company_status_list {search}` gives whether it syncs a CMS, when it
   last synced and how many changes wait.
2. **Failures first.** `sync_failure_list {client}` (newest first; `stage` capture, inbound or
   notify). Report the stage, the code and when; the message is already redacted, never try to
   recover what it hides. A failing capture explains changes that never arrive.
3. **Read what waits.** `sync_pending_change_list {client}` (one entry per place, 5 to 10 per page:
   follow `hasMore`), narrowed with `operation` (CHANGE, CREATE, DELETE), `field`, `spaceName` or
   `parentPlaceId` (a map's firebase id). Show a table: place, store code, field, current value,
   proposed value and date. Point out what deserves a person's eye: a DELETE of a live store, a
   name or category that changes a lot, two proposals for one field.
4. **Propose, in groups the person picks.** `sync_change_accept_request` or
   `sync_change_reject_request {client, changes}` with 1 to 50 option ids from that list, one value
   per field of a place. Say what accepting does: it publishes those places (visitors see them),
   copies their media and rebuilds the map tiles once. Each place is accepted on its own: one that
   cannot be (a category with no equivalence, a removed place) is named in the outcome and its
   changes stay pending, so report those. On `SYNC_CHANGE_STALE` the CMS wrote again: read the list
   again.
5. **Capture now** only when the person asks: `sync_capture_run {client}` is an operation. It
   pulls the CMS and adds pending changes; it publishes nothing.

## Route errors and the route cache

1. **Where it fails.** `route_errors_stats_get` for the period the person asks for (default the last 7 days):
   `groupBy: "venue"` and `sort: "failures"` answers "which maps fail most"; with `venue` (an array of
   maps' firebase ids) or `clientName` (an array of client names) it narrows to them. Give the failure rate with its totals and the
   `highlights` (top floor, destination, error code).
2. **What keeps failing.** `route_error_repeated_list` (the same filters) lists origin →
   destination pairs that failed at least twice; `route_error_list` with a pair's `fromKey` and
   `toKey` lists its failures, and `route_error_get {id}` reads one: the request, the SDK context,
   the re-runs and the silence rule that would cover it.
3. **Explain before acting.** A `noPath` usually means the route network does not connect the two
   places (a missing arc, a lift not linked): show both places in the viewer
   (`viewer_show_route`, `accessible: true` for a reduced-mobility failure) and, for staff with the
   map editor, the floor's route network (`viewer_show_layout`). `invalid_request` usually means
   the caller named nothing (`malformed`). Say which it looks like and what was not checked.
4. **Re-run** only after a yes: `route_error_rerun {id}` (an operation; `target: "main"` asks the
   new backend instead of the one that failed). It answers whether it routes now.
5. **Mark as expected** when the person says the route cannot exist or is test traffic:
   `route_error_silence_request {failure, revision, reason, duration}` at the revision
   `route_error_get` returned (a proposal). `route_error_silence_undo_request` undoes a rule.
6. **The route cache.** `route_cache_status_get {map}` (firebase id) says whether routes come from
   the cache, whether it is older than the last route graph publish, and the last runs.
   - A whole map: `route_regenerate_request {map, revision}` (a proposal; `mode` full or
     incremental). Never add `rewriteAll`, `allowShrink` or `allowContentAnomaly` unless the
     person asks for that exact guard to be skipped after reading the failed run that reported it:
     they delete or rewrite routes.
   - Some places of a map, now: `route_regenerate {map, places, mode}` (an operation: up to 500
     places, `mode` targeted or incremental; it runs at once, so ask first).
   - Several maps: `route_cache_batch_request` (up to 200 maps); `route_cache_batch_get` follows
     it; `route_cache_batch_retry_request` and `route_cache_batch_cancel_request` act on it.
   - One run: `route_run_get`, then `route_run_cancel` or `route_run_retry` (operations).
   - Regenerating on each publish: `route_cache_auto_regenerate_request`.

## Route alerts

`route_alert_settings_get` shows the platform settings and every channel. Recipients come as a
count and masked addresses, and secrets and webhooks only as `configured`: never ask for them,
guess them or try to change them; a person does that in the portal. What can change, by proposal
at the revision read: a channel's enabled, frequency, digest hour, kinds, sources, maps, dedup
window, topics and route cache events (`route_alert_channel_update_request`), and the settings the
connector allows (`route_alert_setting_set_request`: alerts on or off, the sweep window, the
no-path spike thresholds).

## API keys

A key is named by its **ref** and masked token. Its token never appears in the chat, a file, a
ticket or a proposal, and you never ask for it.

1. **Find it.** `api_key_search` (by client, name, ref or status), then `api_key_get {ref}`: what
   it grants (endpoints, scopes, origins, styles) and its `revision`.
2. **Change it** by proposal at that revision:
   - new key: `api_key_create_request` (`clientId`, `name`, `endpoints`, `scopes`, `origins`). On approval
     the answer names the new key's ref; the approver reveals the token in the portal's API keys
     page, and gives it to whoever needs it outside the chat;
   - origins, endpoints, scopes, name or styles: `api_key_update_request` with only what changes;
   - a leaked or old token: `api_key_rotate_request` makes a new key with the same grants and
     leaves the old one working; once its apps use the new token, `api_key_revoke_request` the old
     one;
   - `api_key_revoke_request` is **irreversible**: every app using that token stops loading maps.
     Say so, name the apps you know use it, and wait for a yes.
3. After a revoke whose SDK caches were not confirmed dropped, `cache_invalidate` (an operation)
   clears them; ask first.

Service keys (`x-service-key`) are not API keys and are never reachable from here.

## Reporting

Lead with the answer (how many failures, which maps, what waits), then a table, then what you
propose and what kind of step each one is: a read, a proposal waiting for approval, or an
operation that ran (with when). Numbers are of the range and the moment read: say both. Keep each
client's results to that client.
