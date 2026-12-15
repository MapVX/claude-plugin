import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { dropSaved, type SavedFloor } from "../server/layoutPreview.ts"

const corners = [
  { lat: -33.4252295, lng: -70.6176515 },
  { lat: -33.4251703, lng: -70.6175841 },
  { lat: -33.4252093, lng: -70.6175348 },
  { lat: -33.4252686, lng: -70.6176022 },
]
const at = (lng: number) => [{ lat: -33.425, lng }]
const EMPTY: SavedFloor = { features: [], edges: [] }

const room = { id: "new-room", type: "space", points: corners }
const g1 = { id: "new-g1", type: "routePoint", points: at(-70.1) }
const g2 = { id: "new-g2", type: "routePoint", points: at(-70.2) }
const arc = { a: "new-g1", b: "new-g2", direction: "two-ways" }
const preview = { floorId: "f", features: [room, g1, g2], edges: [arc] }

const savedRoom = { id: "room", type: "space", points: corners }
const savedG1 = { id: "g1", type: "routePoint", points: [{ id: "v1", ...at(-70.1)[0] }] }
const savedG2 = { id: "g2", type: "route_point", points: [{ id: "v2", ...at(-70.2)[0] }] }
const features = [savedRoom, savedG1, savedG2]

describe("dropSaved", () => {
  it("leaves nothing once every feature and arc is saved", () => {
    const after = { features, edges: [{ a: "g2", b: "g1" }] }
    assert.equal(dropSaved(preview, EMPTY, after), null)
  })

  it("keeps the arcs that wait, on the saved ids, when only the features were saved", () => {
    assert.deepEqual(dropSaved(preview, EMPTY, { features, edges: [] }), {
      floorId: "f",
      features: [],
      edges: [{ a: "g1", b: "g2", direction: "two-ways" }],
    })
  })

  it("then drops those arcs when they are saved, even between the points' vertices", () => {
    const waiting = dropSaved(preview, EMPTY, { features, edges: [] })
    assert.ok(waiting)
    const after = { features, edges: [{ a: "v1", b: "v2" }] }
    assert.equal(dropSaved(waiting, { features, edges: [] }, after), null)
  })

  it("keeps everything when someone else saved something else", () => {
    const other = { id: "x", type: "space", points: corners.map((p) => ({ ...p, lat: p.lat + 1 })) }
    assert.deepEqual(dropSaved(preview, EMPTY, { features: [other], edges: [] }), preview)
  })

  it("keeps what was not saved of the proposal", () => {
    const left = dropSaved(preview, EMPTY, { features: [savedRoom], edges: [] })
    assert.deepEqual(
      left?.features.map((feature) => feature.id),
      ["new-g1", "new-g2"]
    )
    assert.deepEqual(left?.edges, [arc])
  })

  it("takes a ring closed, turned around or with decimal strings as the same space", () => {
    const turned = [...corners.slice(2), ...corners.slice(0, 2)].reverse()
    const points = [...turned, turned[0]!].map(({ lat, lng }) => ({
      lat: String(lat),
      lng: String(lng),
    }))
    const after = { features: [{ id: "room", type: "space", points }], edges: [] }
    assert.equal(dropSaved({ floorId: "f", features: [room], edges: [] }, EMPTY, after), null)
  })

  it("finds a thick wall by its axis, not by the outline the API answers", () => {
    const axis = corners.slice(0, 2)
    const wall = {
      id: "wall",
      type: "wallThick",
      points: corners,
      tags: { "mapvx:centerline": JSON.stringify(axis) },
    }
    const proposed = { id: "new-wall", type: "wall", points: axis }
    const only = { floorId: "f", features: [proposed], edges: [] }
    assert.equal(dropSaved(only, EMPTY, { features: [wall], edges: [] }), null)
  })

  it("keeps a feature proposed on top of one that was already there", () => {
    const floor = { features: [savedRoom], edges: [] }
    const only = { floorId: "f", features: [room], edges: [] }
    assert.deepEqual(dropSaved(only, floor, floor), only)
  })

  it("saves two features with the same shape one by one", () => {
    const twins = { floorId: "f", features: [room, { ...room, id: "new-twin" }], edges: [] }
    const left = dropSaved(twins, EMPTY, { features: [savedRoom], edges: [] })
    assert.deepEqual(
      left?.features.map((feature) => feature.id),
      ["new-twin"]
    )
  })

  it("keeps a change to a saved feature until that feature changes", () => {
    const change = { ...room, id: "room", existing: true, name: "Sala Andes" }
    const only = { floorId: "f", features: [change], edges: [] }
    const before = { features: [savedRoom], edges: [] }
    // An arc joined to it is not the change.
    const joined = { features: [{ ...savedRoom, connectedIds: ["g1"] }], edges: [] }
    assert.deepEqual(dropSaved(only, before, joined), only)
    const renamed = { features: [{ ...savedRoom, name: "Sala Andes" }], edges: [] }
    assert.equal(dropSaved(only, before, renamed), null)
  })

  it("keeps a change to a saved arc until that arc changes", () => {
    const change = { floorId: "f", features: [], edges: [{ a: "g1", b: "g2", rampAccess: true }] }
    const floor = (edge: object) => ({ features, edges: [{ a: "g1", b: "g2", ...edge }] })
    const before = floor({ id: "1", rampAccess: false })
    assert.deepEqual(dropSaved(change, before, floor({ id: "2", rampAccess: false })), change)
    assert.equal(dropSaved(change, before, floor({ id: "1", rampAccess: true })), null)
  })
})
