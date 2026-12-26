import { PAL } from './palette.js';
import { TAU, clamp, smoothstep, frac, dot3, SE, CAM_AXES } from '../../engine/math.js';
const {sin, cos, abs, min, max, PI, round} = Math;

function softEllipse(c, x, y, rx, ry, alpha) {
  if (rx < 1 || ry < 1 || alpha <= 0.005) return;
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(54, 34, 18, ${alpha.toFixed(3)})`);
  g.addColorStop(0.55, `rgba(54, 34, 18, ${(alpha * 0.56).toFixed(3)})`);
  g.addColorStop(1, 'rgba(54, 34, 18, 0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, 1, 0, TAU);
  c.fill();
  c.restore();
}

export function drawGroundShadow(c, rig, pose) {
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
  softEllipse(c, cx, cy, max(6, rx), max(3, ry), baseA);
  // Soft per-paw ground contact shadows for planted paws
  for (let k = 0; k < 4; k++) {
    const ft = rig.pawCenters[k];
    const fh = dot3(ft, CAM_AXES.up) - pose.root.y;
    if (fh > 12) continue;
    const kw = 1 - clamp((fh - 3) / 9, 0, 1);
    const fx = ft.x - 1, fy = SE * dot3(ft, CAM_AXES.nose) + 1.0;
    softEllipse(c, fx, fy, 9.5 * kw, 4.2 * kw, baseA * 0.68);
  }
}

export function drawFX(c, rig, pose) {
  const fx = pose.fx;
  const hx = rig.head.x, hy = rig.head.y;
  if (fx.zzz > 0.04) {
    c.save();
    c.fillStyle = PAL.maskHex;
    for (let i = 0; i < 3; i++) {
      const t = frac((fx.phase || 0) + i / 3);
      c.globalAlpha = fx.zzz * sin(PI * t);
      c.font = `700 ${round(10 + 8 * t)}px "Trebuchet MS",sans-serif`;
      c.fillText('Z', hx + 18 + 15 * t + sin(t * TAU) * 2.5, hy - 18 - 32 * t);
    }
    c.restore();
  }
  if (fx.meow > 0.04) {
    c.save();
    const pop = 0.88 + 0.12 * smoothstep(0, 0.35, fx.meow);
    c.globalAlpha = clamp(fx.meow * 1.15);
    c.translate(clamp(hx + 26, -65, 65), hy - 38);
    c.scale(pop, pop);
    c.fillStyle = '#FFFDF9';
    c.strokeStyle = PAL.inkHex;
    c.lineWidth = 2.0;
    c.beginPath();
    c.roundRect(-24, -12, 48, 24, 12);
    c.fill(); c.stroke();
    c.fillStyle = PAL.inkHex;
    c.font = '700 12px "Microsoft YaHei",sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('喵～', 0, 0);
    c.restore();
  }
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
