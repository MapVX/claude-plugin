# Audit checks — rules and false positives

Fields come from `sdk_map_places` (per place: `id`, `code`, `title`, `category`,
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
