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

export function nearestPointOnPolygon(x, y, poly) {
  let bestDist = Infinity;
  let best = poly[0];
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
    }
  }
  return best;
}

export function clampToPlayZone(x, y, poly) {
  if (!poly || poly.length < 3 || pointInPolygon(x, y, poly)) return {x, y};
  return nearestPointOnPolygon(x, y, poly);
}

// Keep a rolling ball inside the play zone and reflect its velocity off the boundary.
export function bounceBallInPlayZone(toy, poly) {
  if (!poly || poly.length < 3 || pointInPolygon(toy.x, toy.y, poly)) return false;
  const clamped = nearestPointOnPolygon(toy.x, toy.y, poly);
  const nx = clamped.x - toy.x, ny = clamped.y - toy.y;
  const len = Math.hypot(nx, ny);
  toy.x = clamped.x;
  toy.y = clamped.y;
  if (len > 1e-4) {
    const ux = nx / len, uy = ny / len;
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

export function randomPointInPlayZone(poly, random = Math.random) {
  if (!poly || poly.length < 3) return null;
  const b = polygonBounds(poly);
  for (let i = 0; i < 24; i++) {
    const x = b.left + random() * (b.right - b.left);
    const y = b.top + random() * (b.bottom - b.top);
    if (pointInPolygon(x, y, poly)) return {x, y};
  }
  return playZoneCenter(poly);
}
