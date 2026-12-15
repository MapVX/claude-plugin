var MapVXLayoutGeometry = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // layout-geometry.ts
  var layout_geometry_exports = {};
  __export(layout_geometry_exports, {
    FEATURE_TYPES: () => FEATURE_TYPES,
    METERS_PER_DEGREE_LAT: () => METERS_PER_DEGREE_LAT,
    MIN_POINTS: () => MIN_POINTS,
    dropSaved: () => dropSaved,
    framePixelToImage: () => framePixelToImage,
    isSinglePoint: () => isSinglePoint,
    latLngToPixel: () => latLngToPixel,
    metersFrom: () => metersFrom,
    offsetLatLngByMeters: () => offsetLatLngByMeters,
    openRing: () => openRing,
    pixelToLatLng: () => pixelToLatLng,
    planeCorners: () => planeCorners,
    planeHeightMeters: () => planeHeightMeters,
    pointInRing: () => pointInRing,
    readPlaneTransform: () => readPlaneTransform,
    ringAreaSquareMeters: () => ringAreaSquareMeters,
    ringsOverlap: () => ringsOverlap
  });

  // server/layoutGeometry.ts
  var METERS_PER_DEGREE_LAT = 111320;
  var metersPerDegreeLng = (lat) => {
    const clamped = Math.min(89.9, Math.max(-89.9, lat));
    return METERS_PER_DEGREE_LAT * Math.cos(clamped * Math.PI / 180);
  };
  var offsetLatLngByMeters = (origin, east, north) => ({
    lat: origin.lat + north / METERS_PER_DEGREE_LAT,
    lng: origin.lng + east / metersPerDegreeLng(origin.lat)
  });
  var metersFrom = (origin, point) => ({
    east: (point.lng - origin.lng) * metersPerDegreeLng(origin.lat),
    north: (point.lat - origin.lat) * METERS_PER_DEGREE_LAT
  });
  var finite = (value) => {
    if (value === null || value === void 0 || typeof value === "string" && !value.trim())
      return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  var readPlaneTransform = (plane) => {
    if (!plane || typeof plane !== "object") return null;
    const raw = plane;
    const center = raw.center;
    const lat = finite(center?.lat);
    const lng = finite(center?.lng);
    const widthMeters = finite(raw.widthMeters);
    if (lat === null || lng === null || widthMeters === null || widthMeters <= 0) return null;
    const heightMeters = finite(raw.heightMeters);
    const rotation = finite(raw.rotationDeg) ?? 0;
    return {
      center: { lat, lng },
      widthMeters,
      ...heightMeters !== null && heightMeters > 0 ? { heightMeters } : {},
      rotationDeg: (rotation % 360 + 360) % 360
    };
  };
  var planeHeightMeters = (transform, aspectRatio) => {
    const aspect = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1;
    return transform.heightMeters !== void 0 && transform.heightMeters > 0 ? transform.heightMeters : transform.widthMeters * aspect;
  };
  var rotate = (x, y, rotationDeg) => {
    const theta = rotationDeg * Math.PI / 180;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    return { east: x * cos + y * sin, north: -x * sin + y * cos };
  };
  var planeCorners = (transform, aspectRatio) => {
    const halfWidth = transform.widthMeters / 2;
    const halfHeight = planeHeightMeters(transform, aspectRatio) / 2;
    const local = [
      [-halfWidth, halfHeight],
      [halfWidth, halfHeight],
      [halfWidth, -halfHeight],
      [-halfWidth, -halfHeight]
    ];
    return local.map(([x, y]) => {
      const { east, north } = rotate(x, y, transform.rotationDeg);
      const point = offsetLatLngByMeters(transform.center, east, north);
      return [point.lng, point.lat];
    });
  };
  var aspectOf = (plane) => plane.imageWidth > 0 && plane.imageHeight > 0 ? plane.imageHeight / plane.imageWidth : 1;
  var pixelToLatLng = (plane, x, y) => {
    const { transform } = plane;
    const height = planeHeightMeters(transform, aspectOf(plane));
    const localX = (x / plane.imageWidth - 0.5) * transform.widthMeters;
    const localY = (0.5 - y / plane.imageHeight) * height;
    const { east, north } = rotate(localX, localY, transform.rotationDeg);
    return offsetLatLngByMeters(transform.center, east, north);
  };
  var latLngToPixel = (plane, point) => {
    const { transform } = plane;
    const height = planeHeightMeters(transform, aspectOf(plane));
    const { east, north } = metersFrom(transform.center, point);
    const { east: localX, north: localY } = rotate(east, north, -transform.rotationDeg);
    return {
      x: (localX / transform.widthMeters + 0.5) * plane.imageWidth,
      y: (0.5 - localY / height) * plane.imageHeight
    };
  };
  var framePixelToImage = (frame, x, y) => ({
    x: frame.x + x / frame.scale,
    y: frame.y + y / frame.scale
  });
  var FEATURE_TYPES = [
    "space",
    "wall",
    "wallThick",
    "stairs",
    "node",
    "routePoint",
    "door",
    "poi"
  ];
  var MIN_POINTS = {
    space: 3,
    wall: 2,
    wallThick: 2,
    stairs: 2,
    node: 1,
    routePoint: 1,
    door: 1,
    poi: 1
  };
  var isSinglePoint = (type) => type === "node" || type === "routePoint" || type === "door" || type === "poi";
  var openRing = (points) => {
    const ring = [...points];
    while (ring.length > 1 && ring[0].lat === ring[ring.length - 1].lat && ring[0].lng === ring[ring.length - 1].lng) {
      ring.pop();
    }
    return ring;
  };
  var ringAreaSquareMeters = (points) => {
    if (points.length < 3) return 0;
    const origin = points[0];
    const local = points.map((point) => metersFrom(origin, point));
    let twice = 0;
    for (let index = 0; index < local.length; index += 1) {
      const a = local[index];
      const b = local[(index + 1) % local.length];
      twice += a.east * b.north - b.east * a.north;
    }
    return Math.abs(twice) / 2;
  };
  var cross = (o, a, b) => (a.east - o.east) * (b.north - o.north) - (a.north - o.north) * (b.east - o.east);
  var segmentsCross = (a1, a2, b1, b2, epsilon) => {
    const d1 = cross(b1, b2, a1);
    const d2 = cross(b1, b2, a2);
    const d3 = cross(a1, a2, b1);
    const d4 = cross(a1, a2, b2);
    return (d1 > epsilon && d2 < -epsilon || d1 < -epsilon && d2 > epsilon) && (d3 > epsilon && d4 < -epsilon || d3 < -epsilon && d4 > epsilon);
  };
  var distanceToSegment = (p, a, b) => {
    const dx = b.east - a.east;
    const dy = b.north - a.north;
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.east - a.east) * dx + (p.north - a.north) * dy) / length));
    return Math.hypot(p.east - (a.east + t * dx), p.north - (a.north + t * dy));
  };
  var strictlyInside = (p, ring, margin) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const a = ring[i];
      const b = ring[j];
      if (distanceToSegment(p, a, b) <= margin) return false;
      if (a.north > p.north !== b.north > p.north && p.east < (b.east - a.east) * (p.north - a.north) / (b.north - a.north) + a.east) {
        inside = !inside;
      }
    }
    return inside;
  };
  var ringsOverlap = (first, second, marginMeters = 0.05) => {
    if (first.length < 3 || second.length < 3) return false;
    const origin = first[0];
    const a = first.map((point) => metersFrom(origin, point));
    const b = second.map((point) => metersFrom(origin, point));
    const epsilon = 1e-9;
    for (let i = 0; i < a.length; i += 1) {
      for (let j = 0; j < b.length; j += 1) {
        if (segmentsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length], epsilon)) {
          return true;
        }
      }
    }
    const centroid = (ring) => ({
      east: ring.reduce((sum, p) => sum + p.east, 0) / ring.length,
      north: ring.reduce((sum, p) => sum + p.north, 0) / ring.length
    });
    return a.some((p) => strictlyInside(p, b, marginMeters)) || b.some((p) => strictlyInside(p, a, marginMeters)) || strictlyInside(centroid(a), b, marginMeters) || strictlyInside(centroid(b), a, marginMeters);
  };
  var pointInRing = (point, ring) => {
    if (ring.length < 3) return false;
    const origin = ring[0];
    const p = metersFrom(origin, point);
    const local = ring.map((vertex) => metersFrom(origin, vertex));
    for (let i = 0, j = local.length - 1; i < local.length; j = i, i += 1) {
      if (distanceToSegment(p, local[i], local[j]) <= 0.05) return true;
    }
    return strictlyInside(p, local, 0);
  };

  // server/layoutPreview.ts
  var TOLERANCE_DEG = 2e-7;
  var sameType = (type) => type === "wall" ? "wallThick" : type === "route_point" ? "routePoint" : type;
  var toPoints = (points) => Array.isArray(points) ? points.map((point) => ({ lat: Number(point?.lat), lng: Number(point?.lng) })) : [];
  var drawnPoints = (feature) => {
    const centerline = feature.tags?.["mapvx:centerline"];
    if (feature.type === "wallThick" && centerline) {
      try {
        const line = toPoints(JSON.parse(centerline));
        if (line.length >= 2) return line;
      } catch {
      }
    }
    const points = toPoints(feature.points);
    return feature.type === "space" ? openRing(points) : points;
  };
  var near = (a, b) => Math.abs(a.lat - b.lat) <= TOLERANCE_DEG && Math.abs(a.lng - b.lng) <= TOLERANCE_DEG;
  var sameShape = (a, b) => a.length === b.length && a.every((point) => b.some((other) => near(point, other)));
  var contentOf = (item) => {
    const { connectedIds: _connected, ...feature } = item;
    return JSON.stringify(feature);
  };
  var arcContentOf = (edge) => {
    const { id: _id, ...arc } = edge;
    return JSON.stringify(arc);
  };
  var dropSaved = (preview, before, after) => {
    const known = new Map(before.features.map((feature) => [feature.id, feature]));
    const taken = /* @__PURE__ */ new Set();
    const savedIds = /* @__PURE__ */ new Map();
    const isSaved = (draft) => {
      const match = after.features.find((feature) => {
        if (taken.has(feature.id) || sameType(feature.type) !== sameType(draft.type)) return false;
        const previous = known.get(feature.id);
        if (draft.existing ? feature.id !== draft.id : previous) return false;
        if (previous && contentOf(previous) === contentOf(feature)) return false;
        return sameShape(draft.points, drawnPoints(feature));
      });
      if (!match) return false;
      taken.add(match.id);
      savedIds.set(draft.id, match.id);
      return true;
    };
    const features = preview.features.filter((draft) => !isSaved(draft));
    const owner = /* @__PURE__ */ new Map();
    for (const feature of after.features)
      for (const point of feature.points ?? []) if (point.id) owner.set(point.id, feature.id);
    const endsOf = ({ a, b }) => [a, b].map((id) => owner.get(id) ?? id).sort().join(" ");
    const arcsOf = (floor) => new Map(floor.edges.map((edge) => [endsOf(edge), arcContentOf(edge)]));
    const arcsBefore = arcsOf(before);
    const arcsAfter = arcsOf(after);
    const edges = preview.edges.map((edge) => ({
      ...edge,
      a: savedIds.get(edge.a) ?? edge.a,
      b: savedIds.get(edge.b) ?? edge.b
    })).filter((edge) => {
      const saved = arcsAfter.get(endsOf(edge));
      return saved === void 0 || saved === arcsBefore.get(endsOf(edge));
    });
    if (features.length === 0 && edges.length === 0) return null;
    return { floorId: preview.floorId, features, edges };
  };
  return __toCommonJS(layout_geometry_exports);
})();
