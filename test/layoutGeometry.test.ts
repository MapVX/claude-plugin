import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  framePixelToImage,
  latLngToPixel,
  metersFrom,
  offsetLatLngByMeters,
  openRing,
  type Plane,
  planeCorners,
  pixelToLatLng,
  pointInRing,
  readPlaneTransform,
  ringAreaSquareMeters,
  ringsOverlap,
} from "../server/layoutGeometry.ts"

const CENTER = { lat: 6.326168786520071, lng: -75.55858344355153 }

const close = (actual: number, expected: number, tolerance: number, what: string) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${what}: ${actual} is not within ${tolerance} of ${expected}`
  )

/** Meters between two points, on the flat plane the plan maths uses. */
const meters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const { east, north } = metersFrom(a, b)
  return Math.hypot(east, north)
}

describe("readPlaneTransform", () => {
  it("coerces the decimal strings the portal API sends", () => {
    const transform = readPlaneTransform({
      center: { lat: "6.5", lng: "-75.5" },
      widthMeters: "120",
      rotationDeg: "-90",
      opacity: 0.5,
    })
    assert.deepEqual(transform, {
      center: { lat: 6.5, lng: -75.5 },
      widthMeters: 120,
      rotationDeg: 270,
    })
  })

  it("keeps a stretched height and drops a missing one", () => {
    assert.equal(
      readPlaneTransform({ center: CENTER, widthMeters: 10, heightMeters: 30, rotationDeg: 0 })
        ?.heightMeters,
      30
    )
    assert.equal(
      readPlaneTransform({ center: CENTER, widthMeters: 10, rotationDeg: 0 })?.heightMeters,
      undefined
    )
  })

  it("answers null for a floor with no plan placed", () => {
    assert.equal(readPlaneTransform(undefined), null)
    assert.equal(readPlaneTransform({ center: CENTER, widthMeters: 0, rotationDeg: 0 }), null)
    assert.equal(readPlaneTransform({ widthMeters: 10 }), null)
    // Number(null) is 0: a missing coordinate must not place the plan on the equator.
    assert.equal(
      readPlaneTransform({ center: { lat: null, lng: -75 }, widthMeters: 10, rotationDeg: 0 }),
      null
    )
    assert.equal(
      readPlaneTransform({ center: { lat: "", lng: -75 }, widthMeters: 10, rotationDeg: 0 }),
      null
    )
  })
})

describe("planeCorners", () => {
  it("matches the portal's corners for an unrotated plan", () => {
    // Same numbers as the portal's computeFloorPlaneCorners: 100 m wide, aspect 0.5 → 50 m tall.
    const corners = planeCorners({ center: CENTER, widthMeters: 100, rotationDeg: 0 }, 0.5)
    const topLeft = offsetLatLngByMeters(CENTER, -50, 25)
    const bottomRight = offsetLatLngByMeters(CENTER, 50, -25)
    assert.deepEqual(corners[0], [topLeft.lng, topLeft.lat])
    assert.deepEqual(corners[2], [bottomRight.lng, bottomRight.lat])
  })

  it("turns clockwise: at 90° the top-left corner goes to the north-east", () => {
    const corners = planeCorners({ center: CENTER, widthMeters: 100, rotationDeg: 90 }, 0.5)
    const { east, north } = metersFrom(CENTER, { lng: corners[0][0], lat: corners[0][1] })
    close(east, 25, 1e-6, "east")
    close(north, 50, 1e-6, "north")
  })
})

describe("pixelToLatLng", () => {
  const plane: Plane = {
    transform: { center: CENTER, widthMeters: 200, rotationDeg: 33 },
    imageWidth: 4000,
    imageHeight: 3000,
  }
  const corners = planeCorners(plane.transform, 3000 / 4000)
  const corner = (index: number) => ({ lng: corners[index][0], lat: corners[index][1] })

  it("puts the image's corners on the plan's corners", () => {
    const pixels: Array<[number, number]> = [
      [0, 0],
      [4000, 0],
      [4000, 3000],
      [0, 3000],
    ]
    pixels.forEach(([x, y], index) => {
      close(meters(pixelToLatLng(plane, x, y), corner(index)), 0, 0.01, `corner ${index}`)
    })
  })

  it("puts the image's middle on the plan's center", () => {
    close(meters(pixelToLatLng(plane, 2000, 1500), CENTER), 0, 0.01, "center")
  })

  it("keeps the plan's scale: the image's width is the plan's width in meters", () => {
    close(meters(pixelToLatLng(plane, 0, 0), pixelToLatLng(plane, 4000, 0)), 200, 0.01, "width")
    close(meters(pixelToLatLng(plane, 0, 0), pixelToLatLng(plane, 0, 3000)), 150, 0.01, "height")
  })

  it("is undone by latLngToPixel", () => {
    for (const [x, y] of [
      [12, 34],
      [3999, 1],
      [1777, 2999],
    ]) {
      const back = latLngToPixel(plane, pixelToLatLng(plane, x, y))
      close(back.x, x, 1e-6, "x")
      close(back.y, y, 1e-6, "y")
    }
  })

  it("uses a stretched height instead of the image's aspect", () => {
    const stretched: Plane = { ...plane, transform: { ...plane.transform, heightMeters: 300 } }
    close(
      meters(pixelToLatLng(stretched, 0, 0), pixelToLatLng(stretched, 0, 3000)),
      300,
      0.01,
      "height"
    )
  })
})

describe("framePixelToImage", () => {
  it("maps a pixel of a scaled crop back to the full image", () => {
    assert.deepEqual(framePixelToImage({ x: 1000, y: 500, scale: 0.5 }, 100, 40), {
      x: 1200,
      y: 580,
    })
  })
})

describe("rings", () => {
  const square = (east: number, north: number, size: number) => [
    offsetLatLngByMeters(CENTER, east, north),
    offsetLatLngByMeters(CENTER, east + size, north),
    offsetLatLngByMeters(CENTER, east + size, north + size),
    offsetLatLngByMeters(CENTER, east, north + size),
  ]

  it("drops a repeated closing point", () => {
    const ring = square(0, 0, 10)
    assert.equal(openRing([...ring, ring[0]]).length, 4)
  })

  it("measures area in square meters", () => {
    close(ringAreaSquareMeters(square(0, 0, 10)), 100, 1e-6, "area")
  })

  it("finds overlapping rooms", () => {
    assert.equal(ringsOverlap(square(0, 0, 10), square(5, 5, 10)), true)
    // One inside the other, with no edge crossing.
    assert.equal(ringsOverlap(square(0, 0, 10), square(2, 2, 3)), true)
  })

  it("lets neighbours that share a wall be", () => {
    assert.equal(ringsOverlap(square(0, 0, 10), square(10, 0, 10)), false)
    assert.equal(ringsOverlap(square(0, 0, 10), square(30, 0, 10)), false)
  })

  it("tells whether a point is inside a ring", () => {
    const ring = square(0, 0, 10)
    assert.equal(pointInRing(offsetLatLngByMeters(CENTER, 5, 5), ring), true)
    assert.equal(pointInRing(offsetLatLngByMeters(CENTER, 15, 5), ring), false)
  })
})
