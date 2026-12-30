import {drawBicycle} from '../../engine/render/bicycle.js';
import { PAL } from './palette.js';
import { drawSleepEffect } from '../../engine/render/sleep.js';
import { drawPetCall } from '../../engine/render/pet-call.js';
import { drawSoftGroundShadow } from '../../engine/render/ground-shadow.js';
import { TAU, clamp, smoothstep, frac, dot3, SE, CAM_AXES } from '../../engine/math.js';
const {sin, cos, abs, min, max, PI, round} = Math;

export function drawGroundShadow(c, rig, pose) {
  if (pose.fx.bicycle) {
    drawBicycle(c,pose.root.yaw,pose.fx.bicycle);
    return;
  }
  const sh = pose.shadow || {alpha: 1, scale: 1};
  if (sh.alpha <= 0.02) return;
  const a = rig.hips, b = rig.chest;
  const la = dot3(a, CAM_AXES.up), lb = dot3(b, CAM_AXES.up);
  const x1 = a.x + la * 0.14, y1 = SE * (dot3(a, CAM_AXES.nose) + la * 0.06);
  const x2 = b.x + lb * 0.14, y2 = SE * (dot3(b, CAM_AXES.nose) + lb * 0.06);
  const alt = max(0, min(la, lb) - 20);
  const shrink = (sh.scale || 1) / (1 + alt * 0.012);
  const cx = (x1 + x2) * 0.5 - 3.5, cy = (y1 + y2) * 0.5 + 2.0;
  const rx = (abs(x1 - x2) * 0.5 + 26 * shrink);
  const ry = (abs(y1 - y2) * 0.5 + 10.5 * shrink);
  const baseA = 0.42 * (sh.alpha || 1) * shrink;
  drawSoftGroundShadow(c, cx, cy, max(6, rx), max(3, ry), baseA);
  if (rig.noFeet) return;
  // Soft per-paw ground contact shadows for planted paws
  for (let k = rig.hindContactsOnly ? 2 : 0; k < 4; k++) {
    const ft = rig.pawCenters[k];
    const fh = dot3(ft, CAM_AXES.up) - pose.root.y;
    if (fh > 12) continue;
    const kw = 1 - clamp((fh - 3) / 9, 0, 1);
    const fx = ft.x - 1, fy = SE * dot3(ft, CAM_AXES.nose) + 1.0;
    drawSoftGroundShadow(c, fx, fy, 9.5 * kw, 4.2 * kw, baseA * 0.68);
  }
}

export function drawFX(c, rig, pose, call = '喵～') {
  const fx = pose.fx;
  const hx = rig.head.x, hy = rig.head.y;
  drawSleepEffect(c, rig.head, fx.zzz, fx.phase || 0, PAL.maskHex);
  drawPetCall(c, rig.head, fx.meow, call);
  if (fx.hearts > 0.04) {
    c.save();
    c.fillStyle = '#F28B94';
    for (let i = 0; i < 3; i++) {
      const t = frac((fx.phase || 0) * 0.72 + i / 3);
      const fade = sin(PI * t);
      if (fade <= 0.18) continue;
      const side = i === 0 ? -18 : i === 1 ? 20 : 6;
      c.globalAlpha = fx.hearts * (fade - 0.18) * 1.15;
      c.font = `700 ${round((11 + 6 * fade) * 0.6)}px sans-serif`;
      c.fillText('♥', hx + side + sin(t * TAU + i) * 3, hy - 20 - 20 * t);
    }
    c.restore();
  }
  if (fx.stars > 0.04) {
    c.save();
    c.globalAlpha = fx.stars;
    c.fillStyle = '#E8A442';
    for (let i = 0; i < 4; i++) {
      const a = (fx.phase || 0) * TAU * 2.4 + i * PI * 0.5;
      c.font = '700 12px sans-serif';
      c.fillText('✦', hx + cos(a) * 24 - 5, hy - 24 + sin(a) * 7.5);
    }
    c.restore();
  }
  for (const [val, leg] of [[fx.impactL, rig.legs.legFL], [fx.impactR, rig.legs.legFR]]) {
    if (val > 0.04) {
      const fp = leg.floor;
      const spread = 1 - val;
      c.save();
      c.globalAlpha = clamp(val * 1.1) * 0.82;
      c.strokeStyle = PAL.inkHex;
      c.lineWidth = 2.0;
      c.lineCap = 'round';
      for (let k = 0; k < 5; k++) {
        const ang = (k / 4 - 0.5) * 2.2 + PI * 0.5;
        const r0 = 7 + spread * 6, r1 = r0 + 4.5 + 1.5 * val;
        c.beginPath();
        c.moveTo(fp.x + cos(ang) * r0, fp.y + sin(ang) * r0 * 0.45);
        c.lineTo(fp.x + cos(ang) * r1, fp.y + sin(ang) * r1 * 0.45);
        c.stroke();
      }
      c.restore();
    }
  }
}
