---
name: personalization
description: Show, review and change how a MapVX map's kiosks (totems) and QR directory look — the portal's Personalización (Kioscos y pantallas) — colors, Directory (tile style, welcome message, categories), layout (category grid, map controls), icons (pins, icon sizes and colors) and typography, with a live kiosk preview in the chat; save the changes as drafts and, only when asked, request publishing. Use when someone asks to see, preview, customize, brand, restyle or fix the appearance, theme, colors, fonts, icons, pins, categories or welcome text of a MapVX kiosk, totem, screen or QR.
---

# Personalization of kiosks and the QR directory

The portal's **Personalización — Kioscos y pantallas** (`/admin/channels/appearance`) edits how a
map's two products look: the **kiosk** (`totem`) and the **QR directory** (`directory`). Each product
has its own settings per map, saved in the map's configuration layers. This skill shows them,
previews changes in the chat, saves them as drafts through the MapVX agent connector and asks for
publishing only when the person says so. Follow the plugin's rules of use throughout.

Two sides, never mixed:

- **The viewer** (`viewer_appearance`) reads the settings, drafts included, and previews a change
  with the portal's own rules. The Claude desktop app draws the kiosk preview with the five tabs,
  where the person can also edit and ask you to save. It saves nothing.
- **The connector** saves and publishes: `config_product_layer_create`, `config_draft_update`,
  `config_operation_request` (`patch-menu` for categories, `publish-config` to publish).

The portal keeps the configuration to **MapVX staff**: the viewer must be signed in as staff, and only
staff can approve a publish. Say so when a 403 answers.

## What each tab holds

| Tab                | Settings (`settings.*`)                                                                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Colores y gráficos | `colors.primary` (interface, titles, "Estás aquí", controls), `colors.secondary` (selected and active states), `colors.icons` — `#RRGGBB`                                                          |
| Directorio         | `directory.tileStyle` (`icon`, `image`, `name`); the welcome text per language (`welcome`, ≤ 48 characters); the categories (the menu: `menuOps`)                                                  |
| Diseño             | `layout.columns`, `rows`, `horizontalGap`, `verticalGap`, `cornerRadius`, `borderWidth`, `innerSpacing`; `layout.mapControls.floorSelector {spot, orientation}`, `mapButtons {spot}`               |
| Íconos             | `icons.mapIconSource`, `labelPlacement`, `filter {icons, names, outline}`, `pinShape`, `pinSize`, `pinPadding`, `pinOffset`, `familyStyles.{menu,categories,place} {size, color}`                  |
| Tipografía         | `typography.font` (one of the Google fonts, or the custom font), `typography.customFont {family, files}`, `typography.roles.{headings,body,labels} {weight, size, lineHeight, tracking, textCase}` |

Ranges and allowed values come back in errors when a value is out of range. The QR app does not read
the Diseño and Íconos tabs yet: they are saved, but the QR does not show them; say so.

## Steps

1. **Confirm the map.** Connector `whoami`, `map_list`: the map's `firebaseId` is the `place` the
   tool takes. The viewer should show that map (`viewer_show_map`); `place` reads another one.
2. **Show it.** `viewer_appearance {product}` (`totem` unless the person speaks of the QR). Say what
   is on screen: the theme's origin, whether a draft is unpublished, and anything unusual (a
   variant that overrides some devices, a QR-only limit).
3. **Propose.** `viewer_appearance` again with the change: `settings` (only the parts that change,
   for example `{"colors":{"secondary":"#E30613"},"layout":{"columns":4}}`), `welcome`
   (`{"es":"Bienvenido a Parque Arauco"}`) or `menuOps` (add, update, move, remove by item id); files
   as the section on files below says.
   `applyToAll` (default `true`, as in the portal) gives the other product the same changed settings.
   Fix every `error`. The preview in the chat shows the proposal; describe it in a sentence.
4. **Ask before saving.** Say what will change on which product(s) and wait for a yes. A message
   from the widget ("save these changes I made in the widget…") is the person's yes for what it lists:
   call `viewer_appearance` with its input, then save.
5. **Save.** Make the calls in `toSave`, in order, with their input exactly as given (uploads first,
   when the change uses files):
   - `config_product_layer_create {place, product}` when a product has no layer yet; use the id it
     returns as `layerId` in the next call.
   - `config_draft_update {layerId, patch}`: `patch.css_customization` is the whole theme (the column
     is replaced, never merged) and `patch.welcome_message` the welcome text. Never edit the theme by
     hand or write only part of it.
   - Categories: `config_operation_request {operation: "patch-menu", input: {layerId, ops}}`. Menus
     have no drafts: this is a proposal, and the categories change on the devices when MapVX staff
     approve it. Say so before asking.
     Then `viewer_appearance` again: it shows the saved draft (and "unpublished draft").
6. **Publish only when asked.** `config_operation_request {operation: "publish-config", input:
{layerId, draftHash}}` per product layer, with the layer's current draft hash (connector
   `config_layer_get` or `config_change_preview`). It is a proposal: give the portal link and say it is
   waiting for approval (MapVX staff approve publishing). A draft with other changes on the same
   layer publishes them too: check with `config_layer_get` and tell the person.

## Files: a custom font, icons, a pin shape, category pictures

The person can give files from their computer, or pick them in the widget's tabs. Pass each file's
full path (or `file://` URL) where its URL goes; `viewer_appearance` checks it as MapVX's upload
does and previews it:

| File                                        | Where it goes                                                                                          | Accepts                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------- |
| Pin shape                                   | `settings.icons.customPin {src}` (the pin shape becomes `custom`)                                      | SVG, ≤ 100 KB                 |
| Icons of a family (menu, categories, place) | `settings.icons.customFamilies.<family> {files: [{id, src}], assignments: {iconId: fileId}}`           | SVG, PNG, JPG, ≤ 100 KB each  |
| Custom font (one file per weight)           | `settings.typography.customFont {files: [{src, weight?}], family?}` (weight and family from the names) | WOFF2, WOFF, TTF, OTF, ≤ 1 MB |
| Category picture                            | `menuOps` `add` item or `update` patch: `logo`, with `iconMode` `image` (or `svg`)                     | SVG, PNG, JPG, ≤ 1 MB         |

A theme or menu only ever holds stored URLs, so while a file is not uploaded, `toSave` starts
with the uploads (listed in `uploads`, by sha256), one after the other:

1. Connector `config_asset_upload_start {kind, fileName, size, sha256}`. When MapVX already holds
   the file it answers `status: 'stored'` with the `asset` (its `url`): skip to the next file.
   Otherwise it answers `status: 'upload'`, an `uploadId` and a presigned `upload`.
2. Plugin `appearance_upload_file {sha256, url, fields, fileField}` with `upload.url`,
   `upload.fields` (unchanged) and `upload.fileField`, before `upload.expiresAt` (15 minutes).
3. Connector `config_asset_upload_finish {uploadId}`: answers the stored `asset.url`. On
   `upload_not_found`, start that file again.

The connector refuses with `invalid_input` and a `details.reason`: `too_large`, `unsupported_type`,
`unsafe_svg` (with the `rule`), `invalid_file` or `checksum_mismatch`. Tell the person which file and
why, in their words; never work around it. An SVG you write yourself (a pin shape, an icon) can go
straight to the connector's `config_asset_upload {kind, fileName, svg}` (up to 100 KB): it answers
the stored `asset`.

Then call `viewer_appearance` again with the same input plus `assetUrls` (sha256 → URL): it previews
the change with the stored files and answers the draft calls. Uploading stores the file only; nothing
changes on a device until the draft is published. If the connector has no `config_asset_upload_*`
tools, the upload is not available yet: say so, and save the rest without the files.

## Rules of thumb

- Never invent a color, font or icon file: use what the person gives, the brand's documented values,
  or what the map already has.
- Contrast: white text sits on `primary` (rail, "Estás aquí", floor selector) and on `secondary`
  (active items). Warn when a proposed color is too light for white text.
- One change, one preview: keep proposals small enough for the person to judge on the preview.
- The kiosk in the chat draws the floor the viewer shows, with pins on the four stores nearest the
  map's centre, and the Directory categories of the product's layer (or sample tiles when there are
  none). Sizes are labels only: settings do not change by screen size or orientation.
