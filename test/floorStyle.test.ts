import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  buildStyle,
  clipLine,
  clipRing,
  cutToTile,
  ringOutline,
  tileBounds,
} from "../widget/floorStyle.js"

const BOX = { west: 0, east: 10, south: 0, north: 10 }

describe("tileBounds", () => {
  it("covers the world at zoom 0", () => {
    const bounds = tileBounds(0, 0, 0)
    assert.equal(bounds.west, -180)
    assert.equal(bounds.east, 180)
    assert.ok(Math.abs(bounds.north - 85.0511287798) < 1e-9)
    assert.ok(Math.abs(bounds.south + 85.0511287798) < 1e-9)
  })

  it("halves at each zoom", () => {
    const bounds = tileBounds(1, 1, 0)
    assert.equal(bounds.west, 0)
    assert.equal(bounds.east, 180)
    assert.equal(bounds.south, 0)
  })
})

describe("clipRing", () => {
  it("cuts a ring that crosses the box", () => {
    const ring = [
      [-5, 2],
      [5, 2],
      [5, 8],
      [-5, 8],
      [-5, 2],
    ]
    assert.deepEqual(clipRing(ring, BOX), [
      [0, 2],
      [5, 2],
      [5, 8],
      [0, 8],
      [0, 2],
    ])
  })

  it("keeps a ring inside the box as is", () => {
    const ring = [
      [1, 1],
      [2, 1],
      [2, 2],
      [1, 1],
    ]
    assert.deepEqual(clipRing(ring, BOX), ring)
  })

  it("drops a ring outside the box", () => {
    assert.equal(
      clipRing(
        [
          [20, 20],
          [30, 20],
          [30, 30],
          [20, 20],
        ],
        BOX
      ),
      null
    )
  })
})

describe("ringOutline", () => {
  it("leaves out the edges on the tile border", () => {
    const ring = clipRing(
      [
        [-5, 2],
        [5, 2],
        [5, 8],
        [-5, 8],
        [-5, 2],
      ],
      BOX
    )
    assert.ok(ring)
    // The cut along x = 0 is the tile's, not the area's.
    assert.deepEqual(ringOutline(ring, BOX), [
      [
        [0, 2],
        [5, 2],
        [5, 8],
        [0, 8],
      ],
    ])
  })

  it("draws every edge when there is no tile", () => {
    const ring = [
      [1, 1],
      [2, 1],
      [2, 2],
      [1, 1],
    ]
    assert.deepEqual(ringOutline(ring, null), [ring])
  })

  it("joins a piece that wraps around the ring's start", () => {
    // Starts on the border: the outline is one line, not two.
    const ring = [
      [0, 5],
      [0, 2],
      [5, 2],
      [5, 8],
      [0, 8],
      [0, 5],
    ]
    assert.deepEqual(ringOutline(ring, BOX), [
      [
        [0, 2],
        [5, 2],
        [5, 8],
        [0, 8],
      ],
    ])
  })
})

describe("clipLine", () => {
  it("cuts a line to the box and splits it where it leaves", () => {
    const line = [
      [-5, 5],
      [5, 5],
      [5, 15],
      [8, 15],
      [8, 5],
    ]
    assert.deepEqual(clipLine(line, BOX), [
      [
        [0, 5],
        [5, 5],
        [5, 10],
      ],
      [
        [8, 10],
        [8, 5],
      ],
    ])
  })
})

describe("cutToTile", () => {
  it("keeps a point only in the tile that holds it", () => {
    // Tile 1/1/0 is the north-east quarter: a point in its buffer, west of it, belongs to another tile.
    assert.equal(cutToTile({ type: "Point", coordinates: [-0.5, 10] }, [1, 1, 0]).fill, null)
    assert.deepEqual(cutToTile({ type: "Point", coordinates: [0.5, 10] }, [1, 1, 0]).fill, {
      type: "Point",
      coordinates: [0.5, 10],
    })
  })

  it("gives a polygon's outline as lines", () => {
    const { fill, outline } = cutToTile(
      {
        type: "Polygon",
        coordinates: [
          [
            [1, 1],
            [2, 1],
            [2, 2],
            [1, 1],
          ],
        ],
      },
      null
    )
    assert.equal(fill?.type, "Polygon")
    assert.deepEqual(outline, {
      type: "LineString",
      coordinates: [
        [1, 1],
        [2, 1],
        [2, 2],
        [1, 1],
      ],
    })
  })
})

describe("buildStyle", () => {
  const snapshot = {
    style: {
      sources: {
        indoor: { type: "vector" },
        route: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
      },
      layers: [
        { id: "background", type: "background", paint: { "background-color": "#fff" } },
        {
          id: "rooms",
          type: "fill",
          source: "indoor",
          "source-layer": "area",
          paint: { "fill-color": "#eee", "fill-outline-color": "#ccc" },
        },
        {
          id: "walls",
          type: "line",
          source: "indoor",
          "source-layer": "area",
          paint: { "line-color": "#000" },
        },
        {
          id: "names",
          type: "symbol",
          source: "indoor",
          "source-layer": "area_name",
          layout: { "text-field": ["get", "name"] },
        },
        { id: "route", type: "line", source: "route" },
        { id: "satellite", type: "raster", source: "imagery" },
      ],
    },
    tiles: [
      {
        source: "indoor",
        sourceLayer: "area",
        fragments: [
          {
            g: {
              type: "Polygon",
              coordinates: [
                [
                  [1, 1],
                  [2, 1],
                  [2, 2],
                  [1, 1],
                ],
              ],
            },
            t: null,
            p: { ref: "a" },
          },
        ],
      },
    ],
  }

  it("draws the viewer's layers from GeoJSON sources", () => {
    const { style, drawsGeoJson } = buildStyle(snapshot)
    assert.deepEqual(
      style.layers.map((layer: { id: string }) => layer.id),
      ["background", "rooms", "walls", "route"]
    )
    const rooms = style.layers[1]
    assert.equal(rooms.source, "tiles-0")
    assert.equal(rooms["source-layer"], undefined)
    assert.equal(rooms.paint["fill-outline-color"], undefined)
    // Line layers over areas draw their outlines, without the tile cuts.
    assert.equal(style.layers[2].source, "tiles-0-outline")
    assert.equal(style.sources["tiles-0"].data.features[0].properties.ref, "a")
    assert.equal(style.sources.route.type, "geojson")
    assert.equal(drawsGeoJson, true)
    assert.match(style.glyphs, /^mapvx-inline:\/\//)
  })

  it("leaves the snapshot as it was", () => {
    buildStyle(snapshot)
    assert.equal(snapshot.style.layers[1]?.paint?.["fill-outline-color"], "#ccc")
  })
})
