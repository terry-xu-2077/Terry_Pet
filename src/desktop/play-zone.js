import {clamp} from '../engine/math.js';

function perpDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq);
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

function rdp(points, epsilon) {
  if (points.length <= 2) return points;
  let maxDist = 0, index = 0;
  const first = points[0], last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDistance(points[i], first, last);
    if (d > maxDist) { maxDist = d; index = i; }
  }
  if (maxDist <= epsilon) return [first, last];
  const left = rdp(points.slice(0, index + 1), epsilon);
  const right = rdp(points.slice(index), epsilon);
  return [...left.slice(0, -1), ...right];
}

export function simplifyClosed(points, epsilon = 10) {
  if (!points || points.length < 3) return [];
  // Split the closed loop at the farthest pair of vertices for symmetric RDP simplification.
  let split = 1, best = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i].x - points[0].x, points[i].y - points[0].y);
    if (d > best) { best = d; split = i; }
  }
  const firstHalf = rdp(points.slice(0, split + 1), epsilon);
  const secondHalf = rdp([...points.slice(split), points[0]], epsilon);
  return [...firstHalf.slice(0, -1), ...secondHalf.slice(0, -1)];
}

export function smoothClosed(points, iterations = 2) {
  let poly = points;
  for (let iter = 0; iter < iterations; iter++) {
    if (poly.length < 3) return poly;
    const next = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      next.push(
        {x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y},
        {x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y}
      );
    }
    poly = next;
  }
  return poly;
}

export function polygonArea(poly) {
  if (!poly || poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    sum += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
  }
  return Math.abs(sum) * 0.5;
}

export function polygonBounds(poly) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of poly) {
    if (p.x < left) left = p.x;
    if (p.x > right) right = p.x;
    if (p.y < top) top = p.y;
    if (p.y > bottom) bottom = p.y;
  }
  return {left, top, right, bottom};
}

export function buildControlPoints(rawPoints, {epsilon = 22, minSpan = 48, minGap = 32} = {}) {
  if (!Array.isArray(rawPoints) || rawPoints.length < 3) return null;
  const cleaned = [rawPoints[0]];
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = cleaned[cleaned.length - 1], cur = rawPoints[i];
    if (Math.hypot(cur.x - prev.x, cur.y - prev.y) >= 3) cleaned.push(cur);
  }
  if (cleaned.length < 3) return null;
  let controls = simplifyClosed(cleaned, epsilon);
  if (controls.length < 3) return null;
  // Thin overly close adjacent vertices so control handles stay sparse and easy to grab.
  const sparse = [controls[0]];
  for (let i = 1; i < controls.length; i++) {
    const prev = sparse[sparse.length - 1], cur = controls[i];
    if (Math.hypot(cur.x - prev.x, cur.y - prev.y) >= minGap) sparse.push(cur);
  }
  if (sparse.length > 3) {
    const first = sparse[0], last = sparse[sparse.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < minGap) sparse.pop();
  }
  if (sparse.length >= 3) controls = sparse;
  const rounded = controls.map(p => ({x: Math.round(p.x), y: Math.round(p.y)}));
  const poly = zoneFromControls(rounded);
  const b = polygonBounds(poly);
  if (b.right - b.left < minSpan || b.bottom - b.top < minSpan || polygonArea(poly) < minSpan * minSpan * 0.5) {
    return null;
  }
  return rounded;
}

export function zoneFromControls(controls, iterations = 2) {
  if (!Array.isArray(controls) || controls.length < 3) return null;
  return smoothClosed(controls, iterations).map(p => ({x: Math.round(p.x), y: Math.round(p.y)}));
}

export function buildPlayZone(rawPoints, {epsilon = 22, iterations = 2, minSpan = 48, minGap = 32} = {}) {
  const controls = buildControlPoints(rawPoints, {epsilon, minSpan, minGap});
  return controls ? zoneFromControls(controls, iterations) : null;
}

export function hitControlPoint(x, y, controls, radius = 12) {
  if (!Array.isArray(controls)) return -1;
  let best = -1, bestDist = radius;
  for (let i = 0; i < controls.length; i++) {
    const d = Math.hypot(x - controls[i].x, y - controls[i].y);
    if (d <= bestDist) { bestDist = d; best = i; }
  }
  return best;
}

export function insertControlPoint(controls, x, y) {
  if (!Array.isArray(controls) || controls.length < 3) return controls;
  let bestEdge = 0, bestDist = Infinity;
  const n = controls.length;
  for (let i = 0; i < n; i++) {
    const d = perpDistance({x, y}, controls[i], controls[(i + 1) % n]);
    if (d < bestDist) { bestDist = d; bestEdge = i; }
  }
  const next = controls.slice();
  next.splice(bestEdge + 1, 0, {x: Math.round(x), y: Math.round(y)});
  return next;
}

export function removeControlPoint(controls, index) {
  if (!Array.isArray(controls) || controls.length <= 3 || index < 0 || index >= controls.length) return null;
  const next = controls.slice();
  next.splice(index, 1);
  return next;
}

export function pointInPolygon(x, y, poly) {
  if (!poly || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function nearestEdgeInfo(x, y, poly) {
  let bestDist = Infinity;
  let best = poly[0], bestAx = 0, bestAy = 0, bestBx = 0, bestBy = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-6 ? clamp(((x - a.x) * dx + (y - a.y) * dy) / lenSq) : 0;
    const px = a.x + dx * t, py = a.y + dy * t;
    const dist = Math.hypot(x - px, y - py);
    if (dist < bestDist) {
      bestDist = dist;
      best = {x: px, y: py};
      bestAx = a.x; bestAy = a.y; bestBx = b.x; bestBy = b.y;
    }
  }
  // Compute an inward-pointing unit normal at the closest boundary point.
  let nx = 0, ny = 0;
  const ex = bestBx - bestAx, ey = bestBy - bestAy;
  const elen = Math.hypot(ex, ey);
  if (elen > 1e-6) {
    const ux = -ey / elen, uy = ex / elen;
    if (pointInPolygon(best.x + ux * 1.5, best.y + uy * 1.5, poly)) {
      nx = ux; ny = uy;
    } else if (pointInPolygon(best.x - ux * 1.5, best.y - uy * 1.5, poly)) {
      nx = -ux; ny = -uy;
    }
  }
  if (nx === 0 && ny === 0) {
    const center = playZoneCenter(poly);
    const cx = (center?.x ?? best.x) - best.x;
    const cy = (center?.y ?? best.y) - best.y;
    const clen = Math.hypot(cx, cy);
    if (clen > 1e-6) { nx = cx / clen; ny = cy / clen; }
  }
  return {x: best.x, y: best.y, dist: bestDist, nx, ny};
}

export function nearestPointOnPolygon(x, y, poly) {
  const info = nearestEdgeInfo(x, y, poly);
  return {x: info.x, y: info.y};
}

export function distanceToPolygonEdge(x, y, poly) {
  if (!poly || poly.length < 3) return Infinity;
  return nearestEdgeInfo(x, y, poly).dist;
}

export function clampToPlayZone(x, y, poly, inset = 0) {
  if (!poly || poly.length < 3) return {x, y};
  const inside = pointInPolygon(x, y, poly);
  if (inside && inset <= 0) return {x, y};
  const edge = nearestEdgeInfo(x, y, poly);
  if (inside && edge.dist >= inset) return {x, y};
  const margin = Math.max(inset, 1.5);
  for (const k of [1, 0.7, 0.45, 0.25, 0.12]) {
    const step = margin * k;
    if (step < 1) continue;
    const cx = edge.x + edge.nx * step;
    const cy = edge.y + edge.ny * step;
    if (pointInPolygon(cx, cy, poly)) return {x: cx, y: cy};
  }
  if (edge.nx || edge.ny) {
    const cx = edge.x + edge.nx * 1.5;
    const cy = edge.y + edge.ny * 1.5;
    if (pointInPolygon(cx, cy, poly)) return {x: cx, y: cy};
  }
  const center = playZoneCenter(poly);
  if (center) {
    const dx = center.x - edge.x, dy = center.y - edge.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1e-4) {
      for (const step of [Math.min(margin, dist), Math.min(margin * 0.5, dist), Math.min(2, dist)]) {
        const cx = edge.x + (dx / dist) * step;
        const cy = edge.y + (dy / dist) * step;
        if (pointInPolygon(cx, cy, poly)) return {x: cx, y: cy};
      }
    }
    return center;
  }
  return {x: edge.x, y: edge.y};
}

export function segmentInPolygon(a, b, poly, samples = 6) {
  if (!poly || poly.length < 3) return true;
  for (let i = 1; i <= samples; i++) {
    const t = i / (samples + 1);
    if (!pointInPolygon(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, poly)) return false;
  }
  return true;
}

// Keep a rolling ball inside the play zone and reflect its velocity off the boundary.
export function bounceBallInPlayZone(toy, poly) {
  if (!poly || poly.length < 3 || pointInPolygon(toy.x, toy.y, poly)) return false;
  const edge = nearestEdgeInfo(toy.x, toy.y, poly);
  const clamped = clampToPlayZone(toy.x, toy.y, poly, 1.5);
  toy.x = clamped.x;
  toy.y = clamped.y;
  const ux = edge.nx, uy = edge.ny;
  if (ux || uy) {
    const dot = toy.vx * ux + toy.vy * uy;
    if (dot < 0) {
      toy.vx = (toy.vx - 2 * dot * ux) * 0.78;
      toy.vy = (toy.vy - 2 * dot * uy) * 0.78;
    }
  }
  return true;
}

export function playZoneCenter(poly) {
  if (!poly || poly.length < 3) return null;
  let sx = 0, sy = 0;
  for (const p of poly) { sx += p.x; sy += p.y; }
  const cx = sx / poly.length, cy = sy / poly.length;
  if (pointInPolygon(cx, cy, poly)) return {x: cx, y: cy};
  // Concave fallback: midpoint of the longest horizontal scanline inside the polygon.
  const b = polygonBounds(poly);
  let bestSpan = -1, bestPoint = {x: cx, y: cy};
  for (let k = 1; k <= 7; k++) {
    const y = b.top + (b.bottom - b.top) * (k / 8);
    const xs = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j], c = poly[i];
      if ((a.y > y) !== (c.y > y)) xs.push(a.x + (y - a.y) * (c.x - a.x) / (c.y - a.y));
    }
    xs.sort((a, c) => a - c);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const span = xs[i + 1] - xs[i];
      if (span > bestSpan) {
        bestSpan = span;
        bestPoint = {x: (xs[i] + xs[i + 1]) * 0.5, y};
      }
    }
  }
  return bestPoint;
}

export function randomPointInPlayZone(poly, random = Math.random, inset = 0, from = null) {
  if (!poly || poly.length < 3) return null;
  const b = polygonBounds(poly);
  let fallback = null;
  for (let i = 0; i < 32; i++) {
    const x = b.left + random() * (b.right - b.left);
    const y = b.top + random() * (b.bottom - b.top);
    if (!pointInPolygon(x, y, poly)) continue;
    const pt = inset > 0 ? clampToPlayZone(x, y, poly, inset) : {x, y};
    if (!fallback) fallback = pt;
    if (from && !segmentInPolygon(from, pt, poly)) continue;
    if (inset > 0 && distanceToPolygonEdge(pt.x, pt.y, poly) < inset * 0.6) continue;
    return pt;
  }
  return fallback ?? playZoneCenter(poly);
}
