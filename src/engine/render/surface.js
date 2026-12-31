import { CAM_AXES, dot3, cross3, clamp, add3, mul3, lerp3, bez3, mix } from '../math.js';
const {sqrt, min, max, hypot, floor, ceil, round} = Math;

export const MODEL_W = 216;
export const MODEL_H = 224; // Room below the feet for a forward tongue strike.
export const MODEL_X0 = 108;
export const MODEL_Y0 = 142;
export const OUTLINE_R_MODEL = 2.65; // Crisp kawaii sticker outline (~3.8% of head width)
const SOFTEN_R_MODEL  = 1.75; // Plush morphological inner-corner rounding
const pools = new WeakMap();
const outlineKernels = new Map();

export function getSurface(samples, owner, outlineRadius = OUTLINE_R_MODEL) {
  let surfacePool = pools.get(owner);
  if (!surfacePool) {
    surfacePool = new Map();
    pools.set(owner, surfacePool);
  }
  let s = surfacePool.get(samples);
  if (!s) {
    s = createSurface(samples, owner);
    surfacePool.set(samples, s);
  }
  const key = `${samples}:${outlineRadius}`;
  let kernel = outlineKernels.get(key);
  if (!kernel) {
    const outR = outlineRadius * samples;
    const kRad = ceil(max(OUTLINE_R_MODEL * samples, outR) + 0.75);
    const kOffsets = [];
    if (outR > 0) {
      for (let dy = -kRad; dy <= kRad; dy++) {
        for (let dx = -kRad; dx <= kRad; dx++) {
          const a = clamp(outR + 0.5 - hypot(dx, dy), 0, 1);
          const av = (a * 255 + 0.5) | 0;
          if (av > 0) kOffsets.push(dy * s.w + dx, av);
        }
      }
    }
    kernel = {kRad, kOffsets: new Int32Array(kOffsets)};
    outlineKernels.set(key, kernel);
  }
  return Object.assign(s, kernel);
}

function createSurface(samples, owner) {
  const w = MODEL_W * samples;
  const h = MODEL_H * samples;
  const canvas = owner.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx2d = canvas.getContext('2d');
  const imgData = ctx2d.createImageData(w, h);
  const pix32 = new Uint32Array(imgData.data.buffer);
  const depth = new Float32Array(w * h);
  const parts = new Uint8Array(w * h);
  const integral = new Int32Array(w * h);
  const outAlpha = new Uint8Array(w * h);
  const creaseAlpha = new Uint8Array(w * h);

  // Precomputed outward Euclidean disk kernel sorted by distance so Pass A2 can early-break once dist > maxR!
  const cRad = ceil(OUTLINE_R_MODEL * samples + 0.75);
  const cList = [];
  for (let dy = -cRad; dy <= cRad; dy++) {
    for (let dx = -cRad; dx <= cRad; dx++) {
      const distModel = hypot(dx, dy) / samples;
      if (distModel <= OUTLINE_R_MODEL + 0.6 / samples) {
        cList.push([dy * w + dx, (distModel * 256 + 0.5) | 0]);
      }
    }
  }
  cList.sort((a, b) => a[1] - b[1]);
  const cOffsets = new Int32Array(cList.length * 2);
  for (let i = 0; i < cList.length; i++) {
    cOffsets[i * 2] = cList[i][0];
    cOffsets[i * 2 + 1] = cList[i][1];
  }

  const softD = max(1, round(SOFTEN_R_MODEL * samples));
  return {
    samples, w, h, canvas, ctx2d, imgData, pix32, depth, parts, integral, outAlpha, creaseAlpha,
    cOffsets, softD,
    dirtyX0: 0, dirtyX1: -1, dirtyY0: 0, dirtyY1: -1,
    xMin: w, xMax: 0, yMin: h, yMax: 0
  };
}

export function clearSurface(s) {
  const {w, h, parts, pix32, outAlpha, creaseAlpha} = s;
  if (s.dirtyX1 >= s.dirtyX0 && s.dirtyY1 >= s.dirtyY0) {
    const x0 = max(0, s.dirtyX0), x1 = min(w - 1, s.dirtyX1);
    const y0 = max(0, s.dirtyY0), y1 = min(h - 1, s.dirtyY1);
    for (let y = y0; y <= y1; y++) {
      const a = y * w + x0, b = y * w + x1 + 1;
      parts.fill(0, a, b);
      pix32.fill(0, a, b);
      outAlpha.fill(0, a, b);
      creaseAlpha.fill(0, a, b);
    }
  }
  s.xMin = w; s.yMin = h; s.xMax = 0; s.yMax = 0;
}

function rasterSpan(s, center, r, part, xx, yy, xy, zx, zy, zz, fusion, clip) {
  if (s.gpu) {
    const idx = s.count * 12;
    if (idx + 12 > s.prims.length) return;
    const p = s.prims;
    p[idx] = center.x; p[idx + 1] = center.y; p[idx + 2] = center.z; p[idx + 3] = r;
    p[idx + 4] = xx; p[idx + 5] = yy; p[idx + 6] = xy; p[idx + 7] = zx;
    p[idx + 8] = zy; p[idx + 9] = zz; p[idx + 10] = part; p[idx + 11] = clip ? 1 : 0;
    if (clip) s.clipPlane = clip;
    s.count++;
    const mx = center.x + MODEL_X0, my = center.y + MODEL_Y0;
    if (mx - r < s.xMin) s.xMin = mx - r;
    if (mx + r > s.xMax) s.xMax = mx + r;
    if (my - r < s.yMin) s.yMin = my - r;
    if (my + r > s.yMax) s.yMax = my + r;
    return;
  }
  const {samples, w, h, kRad, softD, parts, depth} = s;
  const margin = kRad + softD + 3;
  const cx = (center.x + MODEL_X0) * samples - 0.5;
  const cy = (center.y + MODEL_Y0) * samples - 0.5;
  const radPx = r * samples;
  const x0 = max(margin, (cx - radPx) | 0);
  const x1 = min(w - margin - 1, (cx + radPx + 1) | 0);
  const y0 = max(margin, (cy - radPx) | 0);
  const y1 = min(h - margin - 1, (cy + radPx + 1) | 0);
  if (x0 > x1 || y0 > y1) return;
  if (x0 < s.xMin) s.xMin = x0;
  if (x1 > s.xMax) s.xMax = x1;
  if (y0 < s.yMin) s.yMin = y0;
  if (y1 > s.yMax) s.yMax = y1;

  const k = 1 / samples;
  const rZ = sqrt(zz);
  const cz = center.z;
  const inv2xx = 0.5 / xx;
  const fourXX = 4 * xx;

  if (!fusion) {
    for (let y = y0; y <= y1; y++) {
      const dy = (y - cy) * k;
      const line = 1 - yy * dy * dy;
      const skew = dy * xy;
      const disc = skew * skew + fourXX * line;
      if (disc <= 0) continue;
      const half = sqrt(disc) * inv2xx;
      const mid = -skew * inv2xx;
      let rx0 = ceil(cx + (mid - half) * samples);
      let rx1 = floor(cx + (mid + half) * samples);
      if (rx0 < x0) rx0 = x0;
      if (rx1 > x1) rx1 = x1;
      if (rx0 > rx1) continue;

      const z0 = cz + dy * zy;
      let idx = y * w + rx0;
      let dx = (rx0 - cx) * k;
      for (let x = rx0; x <= rx1; x++, dx += k, idx++) {
        const inside = line - dx * (xx * dx + skew);
        if (inside <= 0) continue;
        const zBase = z0 + dx * zx;
        const old = parts[idx];
        if (old !== 0 && zBase + rZ <= depth[idx]) continue;
        const z = zBase + sqrt(inside * zz);
        if (old !== 0 && z <= depth[idx]) continue;
        if (clip && clip.x * (center.x + dx) + clip.y * (center.y + dy) + clip.z * z < clip.min) continue;
        parts[idx] = part;
        depth[idx] = z;
      }
    }
  } else {
    const {radius: fuseK, accepts} = fusion;
    const invFuseK = 1 / fuseK;
    for (let y = y0; y <= y1; y++) {
      const dy = (y - cy) * k;
      const line = 1 - yy * dy * dy;
      const skew = dy * xy;
      const disc = skew * skew + fourXX * line;
      if (disc <= 0) continue;
      const half = sqrt(disc) * inv2xx;
      const mid = -skew * inv2xx;
      let rx0 = ceil(cx + (mid - half) * samples);
      let rx1 = floor(cx + (mid + half) * samples);
      if (rx0 < x0) rx0 = x0;
      if (rx1 > x1) rx1 = x1;
      if (rx0 > rx1) continue;

      const z0 = cz + dy * zy;
      let idx = y * w + rx0;
      let dx = (rx0 - cx) * k;
      for (let x = rx0; x <= rx1; x++, dx += k, idx++) {
        const inside = line - dx * (xx * dx + skew);
        if (inside <= 0) continue;
        const zBase = z0 + dx * zx;
        const old = parts[idx];
        if (old !== 0) {
          const zOld = depth[idx];
          const canFuse = accepts(old);
          if (zBase + rZ <= (canFuse ? zOld - fuseK : zOld)) continue;
          const z = zBase + sqrt(inside * zz);
          if (canFuse) {
            const diff = z - zOld;
            const adiff = diff < 0 ? -diff : diff;
            if (adiff < fuseK) {
              const f = (fuseK - adiff) * invFuseK;
              depth[idx] = (diff > 0 ? z : zOld) + f * f * (fuseK * 0.25);
              if (diff > 0) parts[idx] = part;
              continue;
            }
          }
          if (z <= zOld) continue;
          parts[idx] = part;
          depth[idx] = z;
        } else {
          parts[idx] = part;
          depth[idx] = zBase + sqrt(inside * zz);
        }
      }
    }
  }
}

// A curled animal bears weight on a changing part of its silhouette.
export function lowestPoint(skin,rig) {
  const bounds={floor:Infinity};
  skin.build(bounds,rig);
  return bounds.floor;
}

export function addBall(s, center, r, part, fusion = null) {
  if(s.floor!==undefined){
    s.floor=min(s.floor,dot3(center,CAM_AXES.up)-r);
    return;
  }
  const k = r * r;
  rasterSpan(s, center, r, part, 1 / k, 1 / k, 0, 0, 0, k, fusion);
}

export function addOval(s, center, axes, a, b, c, part, fusion = null, clip = null) {
  if(s.floor!==undefined){
    const {up}=CAM_AXES;
    const radius=hypot(a*dot3(axes.side,up),b*dot3(axes.up,up),c*dot3(axes.nose,up));
    s.floor=min(s.floor,dot3(center,up)-radius);
    return;
  }
  const ia = 1 / a, ib = 1 / b, ic = 1 / c;
  const ux = axes.side.x * ia, uy = axes.side.y * ia, uz = axes.side.z * ia;
  const vx = axes.up.x   * ib, vy = axes.up.y   * ib, vz = axes.up.z   * ib;
  const qx = axes.nose.x * ic, qy = axes.nose.y * ic, qz = axes.nose.z * ic;
  const xx = ux * ux + vx * vx + qx * qx;
  const yy = uy * uy + vy * vy + qy * qy;
  const zz = uz * uz + vz * vz + qz * qz;
  const izz = 1 / zz;
  const xy = ux * uy + vx * vy + qx * qy;
  const xz = ux * uz + vx * vz + qx * qz;
  const yz = uy * uz + vy * vz + qy * qz;
  rasterSpan(
    s, center, max(a, b, c), part,
    xx - xz * xz * izz,
    yy - yz * yz * izz,
    2 * (xy - xz * yz * izz),
    -xz * izz, -yz * izz, izz,
    fusion, clip
  );
}

// General affine ellipsoid {center + a*basis.side*x + b*basis.up*y + c*basis.nose*z : |p| <= 1}.
export function addTransformedOval(s, center, basis, a, b, c, part, fusion = null, clip = null) {
  const e1 = mul3(basis.side, a), e2 = mul3(basis.up, b), e3 = mul3(basis.nose, c);
  if (s.floor !== undefined) {
    const {up} = CAM_AXES;
    const radius = hypot(dot3(e1, up), dot3(e2, up), dot3(e3, up));
    s.floor = min(s.floor, dot3(center, up) - radius);
    return;
  }
  const c1 = cross3(e2, e3), c2 = cross3(e3, e1), c3 = cross3(e1, e2);
  const det = dot3(e1, c1);
  if (Math.abs(det) < 1e-12) return;
  const inv = 1 / det;
  const ux = c1.x * inv, uy = c1.y * inv, uz = c1.z * inv;
  const vx = c2.x * inv, vy = c2.y * inv, vz = c2.z * inv;
  const qx = c3.x * inv, qy = c3.y * inv, qz = c3.z * inv;
  const xx = ux * ux + vx * vx + qx * qx;
  const yy = uy * uy + vy * vy + qy * qy;
  const zz = uz * uz + vz * vz + qz * qz;
  const izz = 1 / zz;
  const xy = ux * uy + vx * vy + qx * qy;
  const xz = ux * uz + vx * vz + qx * qz;
  const yz = uy * uz + vy * vz + qy * qz;
  const r = max(hypot(e1.x, e2.x, e3.x), hypot(e1.y, e2.y, e3.y));
  rasterSpan(
    s, center, r, part,
    xx - xz * xz * izz,
    yy - yz * yz * izz,
    2 * (xy - xz * yz * izz),
    -xz * izz, -yz * izz, izz,
    fusion, clip
  );
}

// Default torso builder for soft-spined animals: sweeps overlapping ellipsoids along the
// quadratic Bezier curve passing through pelvis -> spine -> chest so the back stays one
// continuous, smooth circular arc without double-humps or notches in any pose.
export function addSpineSweep(s, pelvis, spine, chest, axes, r0, r1, r2, part, steps = 14, solids = null) {
  const ctrl = add3(mul3(spine, 2), lerp3(pelvis, chest, 0.5), -1);
  const midStep = steps >> 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = bez3(pelvis, ctrl, chest, t);
    const rx = mix(mix(r0[0], r1[0], t), mix(r1[0], r2[0], t), t);
    const ry = mix(mix(r0[1], r1[1], t), mix(r1[1], r2[1], t), t);
    const rz = mix(mix(r0[2], r1[2], t), mix(r1[2], r2[2], t), t);
    addOval(s, c, axes, rx, ry, rz, part);
    if (solids && (i === 0 || i === midStep || i === steps)) solids.push({c, axes, rx, ry, rz});
  }
}
// Integral-image morphological corner rounding (rounds ear roots, cheeks & tucked paws at model scale)
// Sample a rectangular patch in camera space, with exact shared edge samples.
export function addSurfacePatch(s,part,columns,rows,point) {
  const stride=columns+1;
  const positions=new Float32Array(stride*(rows+1)*3);
  const indices=new Uint16Array(columns*rows*6);
  let v=0,i=0;
  for(let row=0;row<=rows;row++) for(let col=0;col<=columns;col++) {
    const {x,y,z}=point(col/columns,row/rows);
    positions[v++]=x; positions[v++]=y; positions[v++]=z;
    if(col===columns||row===rows) continue;
    const n=row*stride+col;
    indices[i++]=n; indices[i++]=n+1; indices[i++]=n+stride;
    indices[i++]=n+1; indices[i++]=n+stride+1; indices[i++]=n+stride;
  }
  addMesh(s,positions,indices,part);
}

// Indexed triangles in the same camera space as addOval. Each mesh uses one part ID.
export function addMesh(s, positions, indices, part) {
  if (!indices.length) return;
  if(s.floor!==undefined){
    const {up}=CAM_AXES;
    for(let i=0;i<positions.length;i+=3)s.floor=min(s.floor,positions[i+1]*up.y+positions[i+2]*up.z);
    return;
  }
  if (s.gpu) {
    (s.meshes ??= []).push({positions, indices, part});
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] + MODEL_X0, y = positions[i + 1] + MODEL_Y0;
      s.xMin = min(s.xMin, x);
      s.yMin = min(s.yMin, y);
      s.xMax = max(s.xMax, x);
      s.yMax = max(s.yMax, y);
    }
    return;
  }

  const {samples, w, h, kRad, softD, depth, parts} = s;
  const margin = kRad + softD + 3;
  const xOffset = MODEL_X0 * samples - 0.5, yOffset = MODEL_Y0 * samples - 0.5;
  const edgeTolerance = 1e-7; // Include shared edges despite rounding in the barycentric weights.
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ax = positions[a] * samples + xOffset, ay = positions[a + 1] * samples + yOffset;
    const bx = positions[b] * samples + xOffset, by = positions[b + 1] * samples + yOffset;
    const cx = positions[c] * samples + xOffset, cy = positions[c + 1] * samples + yOffset;
    const abx = bx - ax, aby = by - ay, acx = cx - ax, acy = cy - ay;
    const area = abx * acy - aby * acx;
    if (Math.abs(area) < edgeTolerance) continue;
    const left = max(margin, floor(min(ax, bx, cx)));
    const right = min(w - margin - 1, ceil(max(ax, bx, cx)));
    const top = max(margin, floor(min(ay, by, cy)));
    const bottom = min(h - margin - 1, ceil(max(ay, by, cy)));
    if (left > right || top > bottom) continue;
    s.xMin = min(s.xMin, left);
    s.xMax = max(s.xMax, right);
    s.yMin = min(s.yMin, top);
    s.yMax = max(s.yMax, bottom);

    const invArea = 1 / area;
    const az = positions[a + 2], abz = positions[b + 2] - az, acz = positions[c + 2] - az;
    for (let y = top; y <= bottom; y++) {
      const dy = y - ay;
      for (let x = left, index = y * w + left; x <= right; x++, index++) {
        const dx = x - ax;
        const u = (dx * acy - dy * acx) * invArea;
        const v = (abx * dy - aby * dx) * invArea;
        if (u < -edgeTolerance || v < -edgeTolerance || u + v > 1 + edgeTolerance) continue;
        const z = az + u * abz + v * acz;
        if (parts[index] !== 0 && z <= depth[index]) continue;
        depth[index] = z;
        parts[index] = part;
      }
    }
  }
}

export function softenSurface(s) {
  const {w, softD: d, parts, depth, integral} = s;
  const left = s.xMin - d - 1, right = s.xMax + d;
  const top = s.yMin - d - 1, bottom = s.yMax + d;
  const fullArea = (2 * d + 1) * (2 * d + 1);
  const low = (0.468 * fullArea) | 0;
  const up = w * (d + 1), down = w * d;

  const topOff = top * w;
  for (let x = left; x <= right; x++) integral[topOff + x] = 0;
  for (let y = top + 1; y <= bottom; y++) {
    let sum = 0;
    const rowOff = y * w;
    const prevOff = rowOff - w;
    integral[rowOff + left] = 0;
    for (let x = left + 1; x <= right; x++) {
      if (parts[rowOff + x] !== 0) sum++;
      integral[rowOff + x] = sum + integral[prevOff + x];
    }
  }

  for (let y = s.yMin; y <= s.yMax; y++) {
    const row = y * w;
    for (let x = s.xMin, i = row + s.xMin; x <= s.xMax; x++, i++) {
      if (parts[i] >= 144) continue;
      const score = integral[i + down + d] - integral[i + down - d - 1] - integral[i - up + d] + integral[i - up - d - 1];
      if (score === fullArea && parts[i] !== 0) continue;
      if (score < low) { parts[i] = 0; continue; }
      if (parts[i] !== 0) continue;
      for (let n = 1; n <= d; n++) {
        const j = parts[i + n] !== 0 ? i + n
                : parts[i + w * n] !== 0 ? i + w * n
                : parts[i - n] !== 0 ? i - n
                : i - w * n;
        if (parts[j] === 0) continue;
        parts[i] = parts[j];
        depth[i] = depth[j];
        break;
      }
    }
  }
}
