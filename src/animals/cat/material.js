import { TAIL_SEGS } from './skeleton.js';
import { PART_TRUNK, PART_SKULL, PART_EAR_L, PART_EAR_R, PART_LEG, PART_TIP, PART_TAIL } from './parts.js';
import {
  COL_FUR, COL_SADDLE, COL_AIRBRUSH, COL_MASK, COL_MASK_DEEP, COL_TAIL_ROOT, COL_POINT,
  COL_EARIN, COL_EARIN_WARM, COL_EYE, COL_EYE_RIM, COL_EYE_MID, COL_EYE_MATTE, COL_PINK,
  COL_BLUSH, COL_PAD
} from './palette.js';
import { blend32, velvet32 } from '../../engine/render/color.js';
import { TAU, clamp, mix, smoothstep, ramp, V3, sub3, nrm3, CAM_AXES, xfAxes } from '../../engine/math.js';
const {cos, sqrt, abs, min, max, hypot, atan2, pow} = Math;

// Selective 3D depth-jump interior crease weight:
// Reproduces the exact hand-drawn line law of the 12-pose character sheet!
// - Smooth shoulder/hip/neck transitions (small dz) -> ZERO line!
// - Head overlapping torso in sit/loaf/sleep, front legs in front of haunches, wrapped tail -> crisp #2E231D line!
function creaseWeight(id, nb, dz) {
  if (nb === 0 || id === nb) return 0;
  if (id === PART_EAR_L || id === PART_EAR_R || nb === PART_EAR_L || nb === PART_EAR_R) return 0;
  if (id >= PART_TAIL && nb >= PART_TAIL) return 0;
  const idIsLeg = id >= PART_LEG && id < PART_TAIL;
  const nbIsLeg = nb >= PART_LEG && nb < PART_TAIL;
  if (idIsLeg && nbIsLeg && ((id - PART_LEG) & 3) === ((nb - PART_LEG) & 3)) return 0;
  if (id === PART_SKULL) return ramp(dz, 5.8, 9.2);
  if (id >= PART_LEG && id < PART_TIP && nb === PART_TRUNK) return ramp(dz, 11.8, 15.8);
  if (id >= PART_TIP && id < PART_TAIL && nb === PART_TRUNK) return ramp(dz, 8.2, 11.8);
  return ramp(dz, 5.0, 8.4);
}

function samePlushGroup(a, b) {
  if (a === b) return true;
  if (a >= PART_TAIL && b >= PART_TAIL) return true;
  const aBody = a === PART_TRUNK || (a >= PART_LEG && a < PART_TAIL);
  const bBody = b === PART_TRUNK || (b >= PART_LEG && b < PART_TAIL);
  return aBody && bBody;
}


function prepare(rig, aa, coat) {
  const p = rig.pose;
  const face = rig.faceAxes;
  const invHS = 1 / rig.headSize;
  const head = rig.head;

  // Eye & facial expression parameters
  const lookX = clamp(p.eyes.lookX || 0, -1, 1) * 1.1;
  const lookY = clamp(p.eyes.lookY || 0, -1, 1) * 0.9;
  const open = clamp(p.eyes.open == null ? 1 : p.eyes.open, 0, 1.15);
  const happy = clamp(p.eyes.happy || 0, 0, 1);
  const dizzy = clamp(p.eyes.dizzy || 0, 0, 1);
  const mOpen = clamp(p.mouth.open || 0, 0, 1);
  const blush = clamp(p.mouth.blush || 0, 0, 1);

  const legSole = [0, 1, 2, 3].map(i => -rig.pawAxes[i].up.z);
  // Upward limb axis per leg (from pawCenter -> hip/shoulder mount) so sock gradient never clips front toe tips!
  const legUp = [0, 1, 2, 3].map(i => nrm3(sub3(rig.mounts[i], rig.pawCenters[i]), CAM_AXES.up));
  const sitS = ramp(p.pelvis.y, 18.5, 13.5) * ramp(abs(p.root.roll), 0.6, 0.15);
  // Precomputed airbrushed tail segment gradient (warm cocoa root -> deep seal-chocolate tip)
  const tailCols = new Uint32Array(TAIL_SEGS + 1);
  for (let i = 0; i <= TAIL_SEGS; i++) {
    tailCols[i] = coat ? coat.tail(i / TAIL_SEGS) : blend32(COL_TAIL_ROOT, COL_POINT, smoothstep(0.0, 0.52, i / TAIL_SEGS));
  }
  const bodyFwd = xfAxes(rig.bodyAxes, rig.forward);
  const bodyBack = xfAxes(rig.bodyAxes, rig.back);
  const bodySide = xfAxes(rig.bodyAxes, rig.across);
  const invSpan = 1 / max(10, rig.spanLen);

  return (id, qx, qy, qz, shade, rim) => {
    let col = COL_FUR;
    let skipVelvet = false;

    if (id === PART_TRUNK) {
      // Soft airbrushed toasted-cream Siamese saddle across the upper mid-back
      const rx = qx - rig.hips.x, ry = qy - rig.hips.y, rz = qz - rig.hips.z;
      const uAlong = (rx * bodyFwd.x + ry * bodyFwd.y + rz * bodyFwd.z) * invSpan;
      const hBack  = rx * bodyBack.x + ry * bodyBack.y + rz * bodyBack.z;
      const saddle = smoothstep(-4.0, 13.5, hBack) * smoothstep(1.12, 0.28, uAlong) * smoothstep(-0.22, 0.22, uAlong);
      if (coat) {
        const across = rx * bodySide.x + ry * bodySide.y + rz * bodySide.z;
        col = coat.body(uAlong, hBack, across);
      } else if (saddle > 0.01) col = blend32(COL_FUR, COL_SADDLE, saddle * 0.42);
    } else if (id >= PART_TAIL) {
      col = tailCols[min(TAIL_SEGS, id - PART_TAIL)];
    } else if (id === PART_EAR_L || id === PART_EAR_R) {
      // Airbrushed chocolate ear (warming softly near skull root) + soft rose-taupe airbrushed inner ear
      const eIdx = id === PART_EAR_L ? 0 : 1;
      const eAxes = rig.earFrames[eIdx];
      const eBase = rig.earBases[eIdx];
      const sign = id === PART_EAR_L ? 1 : -1;
      const dx = (qx - eBase.x) * invHS, dy = (qy - eBase.y) * invHS, dz = (qz - eBase.z) * invHS;
      const ex = (dx * eAxes.side.x + dy * eAxes.side.y + dz * eAxes.side.z) * sign;
      const ey = (dx * eAxes.up.x   + dy * eAxes.up.y   + dz * eAxes.up.z);
      const ez = (dx * eAxes.nose.x + dy * eAxes.nose.y + dz * eAxes.nose.z);
      col = coat?.ear ?? blend32(COL_TAIL_ROOT, COL_POINT, smoothstep(-1.2, 5.2, ey));
      if (ez > 0.20 && ey > 0.6 && ey < 13.0) {
        const v = (12.6 - ey) / 11.2;
        if (v > 0 && v < 1.05) {
          const centerEx = 0.3 - 0.5 * v;
          const halfW = 4.0 * pow(clamp(v, 0, 1), 0.78);
          const dEdge = min(halfW - abs(ex - centerEx), (1.0 - v) * 6.2, v * 7.2);
          const fIn = smoothstep(-0.35, 0.55, dEdge) * smoothstep(0.15, 1.05, ez);
          if (fIn > 0.01) {
            const innerWarm = smoothstep(0.4, 2.3, dEdge) * smoothstep(0.15, 0.85, v);
            const inCol = coat?.inner ?? blend32(COL_EARIN, COL_EARIN_WARM, innerWarm * 0.58);
            col = blend32(col, inCol, fIn);
          }
        }
      }
    } else if (id === PART_SKULL) {
      // Transform surface point into 3D head-local space (tx, ty, tz)
      const dx = (qx - head.x) * invHS, dy = (qy - head.y) * invHS, dz = (qz - head.z) * invHS;
      const tx = dx * face.side.x + dy * face.side.y + dz * face.side.z;
      const ty = dx * face.up.x   + dy * face.up.y   + dz * face.up.z;
      const tz = dx * face.nose.x + dy * face.nose.y + dz * face.nose.z;

      const sideView = 1 - smoothstep(0.08, 0.72, abs(face.nose.z));

      // 1. Two-stage airbrushed Siamese face mask (soft milk-tea outer feather -> warm cocoa -> deep seal muzzle core)
      if (coat) {
        col = coat.head(tx, ty, tz);
      } else if (tz > 0.6) {
        const tym = ty + 0.9;
        const rxMask = mix(17.2, 90.0, sideView * sideView);
        const tzm = max(0, 14.2 - tz);
        const rMask = hypot(tx / rxMask, tym / 12.2, tzm / 11.6);
        const fHalo = smoothstep(1.26, 0.84, rMask) * smoothstep(0.6, 3.2, tz);
        if (fHalo > 0.005) {
          col = blend32(COL_FUR, COL_AIRBRUSH, fHalo * 0.82);
          const fCore = smoothstep(1.06, 0.76, rMask);
          col = blend32(col, COL_MASK, fCore);
          const rSnout = hypot(tx / mix(10.5, 45.0, sideView * sideView), (ty + 1.8) / 7.6, max(0, 15.6 - tz) / 8.5);
          const fDeep = smoothstep(1.15, 0.32, rSnout) * fCore;
          if (fDeep > 0.01) col = blend32(col, COL_MASK_DEEP, fDeep * 0.52);
        }
      }

      // Apply 3D plush velvet lighting to skull & mask BEFORE painting glossy 3D eyes & crisp mouth!
      col = velvet32(col, shade, rim);
      skipVelvet = true;

      if (tz > 2.8) {
        const ax = abs(tx);

        // 2. Subtle airbrushed rosy cheek warmth (gently visible normally, brighter when petted/happy!)
        const cheekAmt = 0.16 + blush * 0.56;
        if (ty < -0.6 && ty > -7.6 && ax > 8.0 && ax < 19.2) {
          const dB = hypot((ax - 12.8) / 3.2, (ty + 3.7) / 1.9);
          if (dB < 1) {
            const fB = (1 - dB * dB);
            col = blend32(col, COL_BLUSH, cheekAmt * fB * fB);
          }
        }

        // 3. Matte Frosted Black Plastic Bean Eyes (黑色磨砂塑料小豆眼):
        // No gemstone blue iris, no wet glass white catchlight — pure matte black bead with soft diffused 3D dome sheen!
        const eyeSide = tx >= 0 ? 1 : -1;
        const rEye = 2.58;
        const ex0 = eyeSide * mix(8.1, 17.6, sideView) + lookX;
        const ey0 = 1.25 + lookY;
        const ez0 = 19.7 * sqrt(max(0.08, 1 - (ex0 / 23.4) ** 2 - (ey0 / 16.4) ** 2));
        const eTanX = nrm3(V3(ez0, 0, -ex0 * (19.7 / 23.4)));
        const dtx = tx - ex0, dty = ty - ey0, dtz = tz - ez0;
        const u = dtx * eTanX.x + dtz * eTanX.z;
        const v = dty;
        if (abs(u) < 4.6 && abs(v) < 4.6) {
          if (dizzy > 0.25) {
            const d = hypot(u, v);
            if (d < 3.2) {
              const wave = cos(atan2(v, u) * eyeSide - d * 2.8 + (p.eyes.phase || 0) * TAU);
              const fE = smoothstep(-0.1, 0.25, wave) * smoothstep(3.2, 2.8, d);
              if (fE > 0.02) col = blend32(col, coat?.iris ?? COL_EYE, fE);
            }
          } else if (open < 0.30 || happy > 0.72) {
            const dirSign = happy > 0.45 ? 1 : -1;
            const spanW = rEye + 0.3;
            if (abs(u) < spanW + aa) {
              const un = clamp(u / spanW, -1, 1);
              const arcY = dirSign * (0.80 - 1.42 * un * un);
              const dArc = hypot(max(0, abs(u) - spanW), v - arcY);
              const fE = smoothstep(0.75 + aa, 0.75 - aa, dArc);
              if (fE > 0.02) col = blend32(col, coat?.iris ?? COL_EYE, fE);
            }
          } else {
            const openK = clamp(open, 0.35, 1.08);
            const ry = rEye * openK;
            const nu = u / rEye, nv = v / ry;
            const rNorm = hypot(nu, nv);
            const aaN = aa / rEye;
            // A narrow iris keeps the pupil readable on nearly black fur.
            if (coat?.iris) {
              const iris = smoothstep(1.36 + aaN, 1.36 - aaN, rNorm);
              col = blend32(col, coat.iris, iris);
            }
            if (rNorm < 1.0 + aaN * 1.3) {
              const fE = smoothstep(1.0 + aaN, 1.0 - aaN, rNorm);
              const nzEye = sqrt(max(0, 1 - min(1, rNorm * rNorm)));
              // Broad top-left-front studio light across matte spherical plastic dome
              const ndotl = clamp(-0.38 * nu + 0.52 * nv + 0.76 * nzEye, 0, 1);
              const rimDark = smoothstep(0.72, 0.98, rNorm);
              let eCol = blend32(COL_EYE, COL_EYE_MID, smoothstep(0.18, 0.92, ndotl) * (1 - rimDark * 0.7));
              // Soft diffused frosted-plastic broad lobe (no sharp specular dot!)
              const matteSheen = pow(ndotl, 4.0) * smoothstep(0.95, 0.48, rNorm);
              if (matteSheen > 0.01) {
                eCol = blend32(eCol, COL_EYE_MATTE, matteSheen * 0.86);
              }
              if (rimDark > 0.02) {
                eCol = blend32(eCol, COL_EYE_RIM, rimDark * 0.65);
              }
              if (fE > 0.01) col = blend32(col, eCol, fE);
            }
          }
        }

        // 4. High-set tiny oval nose & compact ':3' ('w') mouth
        const maxMouthX = mix(5.2, 9.2, sideView);
        if (ax < maxMouthX && ty < 0.2 && ty > -8.0 && tz > 12.0) {
          if (mOpen > 0.12) {
            const my = (ty + 4.1) / (1.8 * mOpen + 0.3);
            const mx = tx / 2.1;
            const dM = hypot(mx, my);
            if (dM < 1.0 + aa * 0.4) {
              const fM = smoothstep(1.0 + aa * 0.35, 1.0 - aa * 0.35, dM);
              col = blend32(col, COL_PINK, fM);
              const dRim = abs(dM - 1.0);
              const fR = smoothstep(0.32 + aa * 0.2, 0.32 - aa * 0.2, dRim);
              col = blend32(col, COL_EYE, fR);
            }
          }
          const wScale = mix(1.0, 1.55, sideView);
          const cxW = 1.48 * wScale, cyW = -2.05, rW = 1.48 * wScale;
          const dxW = ax - cxW, dyW = ty - cyW;
          if (dyW <= 0.35 && ax < cxW + rW + 0.8) {
            const radW = hypot(dxW, min(0, dyW));
            const dStroke = abs(radW - rW);
            const capEnd = dyW > 0 ? hypot(dxW - rW, dyW) : 99;
            const dMouth = dyW <= 0 ? dStroke : min(capEnd, ax < 0.55 ? hypot(ax, dyW) : 99);
            const fW = smoothstep(0.58 + aa, 0.58 - aa, dMouth);
            if (fW > 0.02) col = blend32(col, COL_EYE, fW);
          }
          const dNose = hypot(tx / (1.22 * wScale), (ty + 1.55) / 0.85);
          const fN = smoothstep(1.0 + aa * 0.7, 1.0 - aa * 0.7, dNose);
          if (fN > 0.02) col = blend32(col, coat?.nose ?? COL_EYE, fN);
        }
      }
    } else {
      // Leg or Paw Tip: measure sock height UPWARD along the limb axis from pawCenter -> mount!
      // Eliminates the spherical ankle-distance bug that previously left a bright cream spot on front toe tips!
      const legIdx = (id - PART_LEG) & 3;
      const pc = rig.pawCenters[legIdx];
      const lu = legUp[legIdx];
      const upDist = id >= PART_TIP
        ? 0
        : max(0, (qx - pc.x) * lu.x + (qy - pc.y) * lu.y + (qz - pc.z) * lu.z);
      const sockCore = legIdx < 2 ? mix(4.6, 5.0, sitS) : mix(4.8, 3.2, sitS);
      const sockFade = legIdx < 2 ? mix(10.8, 10.6, sitS) : mix(11.2, 7.6, sitS);
      const fMid  = smoothstep(sockFade, sockCore, upDist);
      const fDeep = smoothstep(sockCore + 2.4, sockCore - 0.8, upDist);
      col = blend32(COL_FUR, COL_AIRBRUSH, fMid * 0.85);
      col = coat ? coat.leg(upDist) : blend32(col, COL_POINT, fDeep);

      // Cute subtle paw pad + 3 toe beans when paw sole faces viewer (e.g. belly-up roll / paw raise)
      if (id >= PART_TIP && legSole[legIdx] > 0.20) {
        const pa = rig.pawAxes[legIdx];
        const px = qx - pc.x, py = qy - pc.y, pz = qz - pc.z;
        const ly = px * pa.up.x + py * pa.up.y + pz * pa.up.z;
        if (ly < -0.75) {
          const lx = px * pa.side.x + py * pa.side.y + pz * pa.side.z;
          const lz = px * pa.nose.x + py * pa.nose.y + pz * pa.nose.z;
          const mainP = (lx * lx) / 4.4 + ((lz + 0.5) * (lz + 0.5)) / 3.6;
          const toeC  = (lx * lx) / 1.2 + ((lz - 2.9) * (lz - 2.9)) / 1.3;
          const toeL  = ((lx - 2.1) * (lx - 2.1)) / 1.1 + ((lz - 1.9) * (lz - 1.9)) / 1.2;
          const toeR  = ((lx + 2.1) * (lx + 2.1)) / 1.1 + ((lz - 1.9) * (lz - 1.9)) / 1.2;
          const dPad  = min(mainP, toeC, toeL, toeR);
          if (dPad < 1.08) {
            const fPad = smoothstep(1.08, 0.82, dPad) * ramp(legSole[legIdx], 0.20, 0.52) * 0.88;
            col = blend32(col, COL_PAD, fPad);
          }
        }
      }
    }

    return skipVelvet ? col : velvet32(col, shade, rim);
  };
}

export function fur(coat) {
  return {
    prepare: (rig, aa) => prepare(rig, aa, coat), samePlushGroup, creaseWeight,
    castsCrease: id => id !== PART_TRUNK && id !== PART_EAR_L && id !== PART_EAR_R
  };
}
