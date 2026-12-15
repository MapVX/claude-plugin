var MapVXInlineGeometry = (() => {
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

  // inline-geometry.js
  var inline_geometry_exports = {};
  __export(inline_geometry_exports, {
    clipLine: () => clipLine,
    clipRing: () => clipRing
  });

  // widget/floorStyle.js
  var SIDES = [
    { inside: ([x], b) => x >= b.west, cross: (p, q, b) => atX(p, q, b.west) },
    { inside: ([x], b) => x <= b.east, cross: (p, q, b) => atX(p, q, b.east) },
    { inside: ([, y], b) => y >= b.south, cross: (p, q, b) => atY(p, q, b.south) },
    { inside: ([, y], b) => y <= b.north, cross: (p, q, b) => atY(p, q, b.north) }
  ];
  var atX = ([x1, y1], [x2, y2], x) => [x, y1 + (y2 - y1) * (x - x1) / (x2 - x1)];
  var atY = ([x1, y1], [x2, y2], y) => [x1 + (x2 - x1) * (y - y1) / (y2 - y1), y];
  var clipRing = (ring, bounds) => {
    let points = ring.slice(0, -1);
    for (const side of SIDES) {
      if (points.length === 0) break;
      const input = points;
      points = [];
      for (let i = 0; i < input.length; i += 1) {
        const current = input[i];
        const previous = input[(i + input.length - 1) % input.length];
        const currentIn = side.inside(current, bounds);
        const previousIn = side.inside(previous, bounds);
        if (currentIn) {
          if (!previousIn) points.push(side.cross(previous, current, bounds));
          points.push(current);
        } else if (previousIn) {
          points.push(side.cross(previous, current, bounds));
        }
      }
    }
    if (points.length < 3) return null;
    return [...points, points[0]];
  };
  var clipLine = (line, bounds) => {
    const pieces = [];
    let piece = null;
    for (let i = 0; i + 1 < line.length; i += 1) {
      const [x1, y1] = line[i];
      const [x2, y2] = line[i + 1];
      const dx = x2 - x1;
      const dy = y2 - y1;
      let t0 = 0;
      let t1 = 1;
      const edges = [
        [-dx, x1 - bounds.west],
        [dx, bounds.east - x1],
        [-dy, y1 - bounds.south],
        [dy, bounds.north - y1]
      ];
      let outside = false;
      for (const [p, q] of edges) {
        if (p === 0) {
          if (q < 0) outside = true;
        } else {
          const t = q / p;
          if (p < 0) t0 = Math.max(t0, t);
          else t1 = Math.min(t1, t);
        }
      }
      if (outside || t0 > t1) {
        piece = null;
        continue;
      }
      const start = t0 === 0 ? line[i] : [x1 + t0 * dx, y1 + t0 * dy];
      const end = t1 === 1 ? line[i + 1] : [x1 + t1 * dx, y1 + t1 * dy];
      if (!piece || t0 !== 0) {
        piece = [start];
        pieces.push(piece);
      }
      piece.push(end);
      if (t1 !== 1) piece = null;
    }
    return pieces.filter((part) => part.length > 1);
  };
  return __toCommonJS(inline_geometry_exports);
})();
