import { MODEL_X0, MODEL_Y0, OUTLINE_R_MODEL } from './surface.js';
import { COL_INK, blend32 } from './color.js';
import { clamp, mix, smoothstep } from '../math.js';
const {abs, min, max, sqrt, round} = Math;

export function shadeSurfaceAndOutline(s, rig, material) {
  const {samples, w, h, parts, depth, outAlpha, creaseAlpha, pix32, kOffsets, cOffsets, kRad, softD} = s;
  const k = 1 / samples;
  const {samePlushGroup, creaseWeight, castsCrease} = material;
  const pixel = material.prepare(rig, 0.65 * k);
  const nStep = max(2, round(2.2 * samples));
  const nStepW = nStep * w;
  const invStepModel = samples / nStep;

  // Pass A1: Stamp exact Euclidean anti-aliased outer outline first (also records silhouette proximity in outAlpha!)
  const y0 = s.yMin, y1 = s.yMax, x0 = s.xMin, x1 = s.xMax;
  const kLen = kOffsets.length;
  const outlined = kLen > 0;
  const cLen = cOffsets.length;
  const inv256 = 1 / 256;
  for (let y = y0; outlined && y <= y1; y++) {
    const row = y * w;
    for (let x = x0, idx = row + x0; x <= x1; x++, idx++) {
      const id = parts[idx];
      if (id === 0 || id >= 144) continue;
      if (parts[idx - 1] === 0 || parts[idx - 1] >= 144 || parts[idx + 1] === 0 || parts[idx + 1] >= 144 ||
          parts[idx - w] === 0 || parts[idx - w] >= 144 || parts[idx + w] === 0 || parts[idx + w] >= 144) {
        for (let m = 0; m < kLen; m += 2) {
          const dst = idx + kOffsets[m];
          const av = kOffsets[m + 1];
          if (av > outAlpha[dst]) outAlpha[dst] = av;
        }
      }
    }
  }

  // Pass A2: Stamp outward-cast foreground->background interior creases onto occluded background pixels!
  // Uses outAlpha[dst] to fillet stroke width smoothly from OUTLINE_R_MODEL (2.65) at Y-junctions into CREASE_R_MODEL (1.80)!
  for (let y = y0; outlined && y <= y1; y++) {
    const row = y * w;
    for (let x = x0, idx = row + x0; x <= x1; x++, idx++) {
      const id = parts[idx];
      if (id === 0 || !castsCrease(id)) continue;
      const pL = parts[idx - 1], pR = parts[idx + 1], pU = parts[idx - w], pD = parts[idx + w];
      if (pL === id && pR === id && pU === id && pD === id) continue;
      const qz = depth[idx];
      let cw = 0, t;
      if (pL !== 0 && pL !== id) { t = creaseWeight(id, pL, qz - depth[idx - 1]); if (t > cw) cw = t; }
      if (pR !== 0 && pR !== id) { t = creaseWeight(id, pR, qz - depth[idx + 1]); if (t > cw) cw = t; }
      if (pU !== 0 && pU !== id) { t = creaseWeight(id, pU, qz - depth[idx - w]); if (t > cw) cw = t; }
      if (pD !== 0 && pD !== id) { t = creaseWeight(id, pD, qz - depth[idx + w]); if (t > cw) cw = t; }
      if (cw <= 0.02) continue;
      const baseR = 1.80 * (0.48 + 0.52 * cw);
      const maxDistQ = ((mix(baseR, OUTLINE_R_MODEL, cw) + 0.5 * k) * 256 + 1) | 0;
      const baseCutQ = ((baseR + 0.5 * k) * 256 + 1) | 0;
      for (let m = 0; m < cLen; m += 2) {
        const distQ = cOffsets[m + 1];
        if (distQ > maxDistQ) break;
        const dst = idx + cOffsets[m];
        const dp = parts[dst];
        if (dp === 0 || dp === id) continue;
        const oa = outAlpha[dst];
        if (oa === 0 && distQ > baseCutQ) continue;
        const zDiff = qz - depth[dst];
        if (zDiff <= 1.0) continue;
        const bgFade = smoothstep(1.0, 3.0, zDiff);
        const edgeProx = oa * (1 / 255);
        const rLocal = mix(baseR, OUTLINE_R_MODEL, edgeProx * cw);
        const distM = distQ * inv256;
        const a = clamp((rLocal - distM) * samples + 0.5, 0, 1) * mix(cw, 1, edgeProx * cw) * bgFade;
        if (a > 0.01) {
          const av = (a * 255 + 0.5) | 0;
          if (av > creaseAlpha[dst]) creaseAlpha[dst] = av;
        }
      }
    }
  }

  // Write outer outline pixels into bounding box expanded by kRad
  const ox0 = max(1, x0 - kRad - 1), ox1 = min(w - 2, x1 + kRad + 1);
  const oy0 = max(1, y0 - kRad - 1), oy1 = min(h - 2, y1 + kRad + 1);
  const inkRGB = COL_INK & 0x00FFFFFF;
  for (let y = oy0; outlined && y <= oy1; y++) {
    const row = y * w;
    for (let x = ox0, idx = row + ox0; x <= ox1; x++, idx++) {
      const a = outAlpha[idx];
      if (a > 0) pix32[idx] = ((a << 24) | inkRGB) >>> 0;
    }
  }

  // Pass B: Surface normals, per-character material and edge antialiasing
  for (let y = y0; y <= y1; y++) {
    const qy = (y + 0.5) * k - MODEL_Y0;
    const row = y * w;
    let qx = (x0 + 0.5) * k - MODEL_X0;
    for (let x = x0, idx = row + x0; x <= x1; x++, qx += k, idx++) {
      const id = parts[idx];
      if (id === 0) continue;
      const qz = depth[idx];

      // Reconstruct silky-smooth 3D plush surface normal within same plush group (prevents cross-part ghost shadow rings!)
      const lOk = samePlushGroup(id, parts[idx - nStep])  && abs(depth[idx - nStep] - qz) < 6.5;
      const rOk = samePlushGroup(id, parts[idx + nStep])  && abs(depth[idx + nStep] - qz) < 6.5;
      const uOk = samePlushGroup(id, parts[idx - nStepW]) && abs(depth[idx - nStepW] - qz) < 6.5;
      const dOk = samePlushGroup(id, parts[idx + nStepW]) && abs(depth[idx + nStepW] - qz) < 6.5;
      const dzx = invStepModel * ((rOk ? depth[idx + nStep] - qz : 0) + (lOk ? qz - depth[idx - nStep] : 0)) / max(1, (rOk ? 1 : 0) + (lOk ? 1 : 0));
      const dzy = invStepModel * ((dOk ? depth[idx + nStepW] - qz : 0) + (uOk ? qz - depth[idx - nStepW] : 0)) / max(1, (dOk ? 1 : 0) + (uOk ? 1 : 0));
      const invN = 1 / sqrt(dzx * dzx + dzy * dzy + 1);
      // Warm top-left-front studio key light + subtle plush velvet rim backlight
      const dotNL = (0.26 * dzx + 0.63 * dzy + 0.73) * invN;
      const shade = dotNL - 0.56;
      const rimT = 1 - invN;
      const rim = rimT > 0 ? rimT * rimT * clamp(0.25 + 0.85 * dotNL, 0, 1) * 0.22 : 0;

      let col = pixel(id, qx, qy, qz, shade, rim);

      // Apply outward-cast 3D depth-jump interior crease onto occluded background pixels (#2E231D)
      const ca = outlined ? creaseAlpha[idx] : 0;
      if (ca > 0) {
        col = blend32(col, COL_INK, ca * (1 / 255));
      }

      // Smooth 1px inner-edge anti-aliasing against the dark outline ring behind the silhouette
      const isEdge = outlined && id < 144 &&
        (parts[idx - 1] === 0 || parts[idx + 1] === 0 || parts[idx - w] === 0 || parts[idx + w] === 0);
      pix32[idx] = isEdge ? blend32(COL_INK, col, 0.65) : col;
    }
  }

  const pad = kRad + softD + 3;
  s.dirtyX0 = x0 - pad; s.dirtyX1 = x1 + pad;
  s.dirtyY0 = y0 - pad; s.dirtyY1 = y1 + pad;
}
