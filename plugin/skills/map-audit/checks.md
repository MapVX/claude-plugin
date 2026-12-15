# Audit checks — rules and false positives

Place fields come from `sdk_map_places` (per place: `id`, `code`, `title`, `category`,
`generalCategory`, `floors`, `position`, `hidden`, `visibility`, `hasDescription`, `hasLogo`,
`images`, `hasOpeningHours`, `tags`) and `viewer_check_shapes` (per floor: `withoutShape`,
`withoutPosition`, `checked`). Only visible places (`hidden: false`) are checked unless a rule
says otherwise.

## High

**No position** — `position` is null. The place cannot be framed, routed to or pinned.

**No shape** — in a floor's `withoutShape` of `viewer_check_shapes`. The map draws no area for
it, so it cannot be colored or clicked.
False positives: point-like places drawn as an icon, not an area. Do not flag a place whose
category is an access, entrance, elevator, escalator, stairs, ATM, totem, parking spot, meeting
point, mailbox or similar ("Acceso", "Acceso ascensor", "Ascensor", "Escalera", "Cajero
automático", "Estacionamiento", "Buzón"…). List them apart as "point places without an area
(expected)" only if asked.
Only trust floors with `checked: true`.

**No category** — `category` is null or empty.

## Medium

**Duplicated title on a floor** — two visible places share a title (compare trimmed,
case-insensitive) and a floor. False positives: restrooms, ATMs, accesses, elevators and other
service points repeat by design; flag only stores, restaurants and services with a commercial
name. Mention their codes so they can be told apart.

**No floor / unknown floor** — `floors` is empty, or names a floor key the map's floors do not
include (the key appears instead of a name).

**Repeated code** — two or more visible places share a `code` (compare trimmed, case-insensitive).
A code should name one place: a repeated one makes "show S0C" ambiguous. A big store on several
floors may repeat it on purpose; report it with the floors so the owner decides. Also list
service places with no code when their siblings have one, and codes that look truncated.

**Empty floor** — `summary.byFloor` gives 0 visible places for a floor. Mezzanines and technical
floors may be empty on purpose: report, do not insist.

## Low

**Category spread** — categories used by a single place, and pairs that look like the same thing
("Zapatería" / "Calzado", "Cafetería" / "Café", singular/plural, accents). Suggest merging, the
portal owner decides.

**General category** — `generalCategory` that looks like an id instead of a word, or that differs
from the one every similar place uses. Same place with a different category on each floor.

**Title formatting** — leading or trailing spaces, double spaces, all caps when the rest of the
map uses title case, a title equal to its category ("Acceso", "Baño") on a commercial place,
placeholder text ("test", "prueba", "nuevo local", "xxx").

**Content completeness** — for commercial places (`generalCategory` "stores", food, services):
no logo, no description, no opening hours. Report as a share ("41 of 120 stores have no opening
hours") plus the list on request; it is content work, not an error. When **no** place of the map
has a field at all (0 of every place), say it may be missing from what this mode serves rather
than from the content, and suggest checking one place in the portal.

## Info

**Hidden places** — count them and list them only if asked. Hidden is a decision, not a defect.

## Beyond the places (MapVX agent connector)

These read the connector, at the moment of the audit. A tool that is missing (not authorized,
or the connector predates it) or refused (403) goes under "Not checked", never as a finding.
Name each item by its name and give the portal link the tool returned.

**Events** (`event_list`, `event_get`) — Medium: an `active` event whose last occurrence or end
date is past; a `venue` or `specific` event with no place; a published event with no picture or
no name in one of the map's languages. Info: drafts waiting (count them; a draft is not a defect).

**Kiosks** (`kiosk_list`, `kiosk_get`) — Medium: a kiosk `inactive` or with no floor; a kiosk with
no campaign when other kiosks of its maps group have some. Low: kiosks of one group with
different tags when the rest share them. Kiosks show an idle screen and the group's campaigns:
do not flag a kiosk with no campaign when no kiosk of the group has one (say it once instead).

**Campaigns and ads** (`campaign_list`, `campaign_get`, `ad_list`, `ad_get`) — Medium: `active`
or `scheduled` past its end date; `active` with no media, or with media only for the other screen
orientation than its kiosks (`screenOrientation`). Info: drafts, paused and archived ones (count).

**Offers** (`offer_list`) — Low: an offer on a hidden or removed place, or with no weekly hours.

**Route errors** (staff, `route_errors_stats_get`, `route_error_repeated_list`, `route_error_get`)
— High: a failure rate above 5 % in the period read (default the last 7 days), or a pair that failed more than 10 times and
is not silenced. Medium: `noPath` failures concentrated on one floor or destination
(`highlights`). Failures a silence rule marks as expected are not findings. A re-run is not part of
the audit.

**Route cache** (staff, `route_cache_status_get`) — High: routes served from a cache older than
the last route graph publish (its status says so). Medium: the newest run failed or was
cancelled.

**Sync Center** (staff, `sync_company_status_list`, `sync_failure_list`,
`sync_pending_change_list`) — Medium: a capture failure in the last 7 days (give the stage and
code, never the message's redacted parts); pending changes older than 14 days, counted by
operation (CHANGE, CREATE, DELETE). Info: the newest capture and how many changes wait.
