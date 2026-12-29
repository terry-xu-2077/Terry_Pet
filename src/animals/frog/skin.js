import {addOval, addBall} from '../../engine/render/surface.js';
import {blend32, packRGBA, velvet32} from '../../engine/render/color.js';
import {drawSleepEffect} from '../../engine/render/sleep.js';
import {drawPetCall} from '../../engine/render/pet-call.js';
import {drawSoftGroundShadow} from '../../engine/render/ground-shadow.js';
import {V3, add3, xfAxesXYZ, lerp3, turnAxes, smoothstep, mix, sinC, TAU, sub3, len3} from '../../engine/math.js';
import {FROG_COAT_IDS} from '../../engine/render/gpu.js';
import {coatPalette} from '../coat-colors.js';
import {sides} from './clips.js';
import {tongueTip} from './tongue.js';

const BODY = 1, HEAD = 2, BROW = 3, EYE = 4, RIM = 5, BELLY = 6, ARM = 7, LEG = 8;
const dark = packRGBA(33, 24, 19), pink = packRGBA(230, 130, 120), white = packRGBA(252, 250, 244);
const amberIris = packRGBA(236, 192, 92);
const TONGUE = 9, PAW = 10, rose = packRGBA(249, 111, 135);
const at = (origin, axes, x, y, z) => add3(origin, xfAxesXYZ(axes, x, y, z));
const browX = 13, browY = 13.2;
// All three frog types share one eye proportion (compact sclera with a clear outer ring).
// Orange frog uses a horizontal slit pupil inside the same eye socket.
const PUPIL_STYLES = [
  {rx: 3.30, ry: 3.45, rz: 2.05, tilt: 0},
  {rx: 3.30, ry: 3.45, rz: 2.05, tilt: 0},
  {rx: 3.55, ry: 1.40, rz: 2.00, tilt: 0.14}
];
export const skeleton = {
  bones: [
    {id:'body', parent:'root', channel:'body'},
    {id:'head', parent:'body', channel:'head', limits:{yaw:[-0.45, 0.45], pitch:[-0.77, 0.32]}},
    {id:'mouth', parent:'head', offset:V3(0, 2.8, 21.5)},
    ...sides.flatMap(([s, d]) => [
      {id:s+'Brow', parent:'head', offset:V3(d * browX, browY, 8)},
      {id:s+'Eye', parent:s+'Brow', offset:V3(d * 1.95, -1.7, 8.35)},
      {id:s+'Shoulder', parent:'body', offset:V3(d * 19, -4, 15)},
      {id:s+'Hand', parent:s+'Shoulder', contact:s+'Hand', point:rig => rig.target(s+'Hand')},
      {id:s+'Hip', parent:'body', offset:V3(d * 16, -1, -9)},
      {id:s+'Knee', parent:s+'Hip', point:(rig, j, a) => {
        const {extend, tuck, crawl} = rig.pose.legs;
        const step = crawl * (rig.pose[s+'Foot'].z + 14);
        return at(j[s+'Hip'], a.body, d * (6 - 6 * extend - 3 * tuck), -6, 10 - 28 * extend + 0.48 * step);
      }},
      {id:s+'Foot', parent:s+'Knee', contact:s+'Foot', point:rig => rig.target(s+'Foot')}
    ])
  ],
  constrain(pose, {place0}) {
    return {target:key => place0(pose[key]), pose};
  }
};

function limb(surface, start, end, r1, r2, part, tipPart = part) {
  for (let i = 0; i <= 6; i++) {
    addBall(surface, lerp3(start, end, i / 6), mix(r1, r2, i / 6), i === 6 ? tipPart : part);
  }
}

function buildFor(variant) {
  const pupil = PUPIL_STYLES[variant] ?? PUPIL_STYLES[0];
  return function build(surface, rig) {
  const {pose:p, joints:j, axes:a} = rig;
  const {extend} = p.legs;
  const flat = smoothstep(17, 12, p.body.y);
  const puff = p.face.puff;
  const solids = [];
  function torso(part, c, axes, rx, ry, rz) {
    addOval(surface, c, axes, rx, ry, rz, part);
    solids.push({c, axes, rx, ry, rz});
  }
  torso(BODY, j.body, a.body, 29 + flat, 18 - 4 * flat, 27);
  torso(HEAD, j.head, a.head, 27.5, 16.6 - 2 * flat, 22);
  torso(BELLY, at(j.head, a.head, 0, -7 - 3 * puff, 5 + 6 * puff), a.head,
    15.4, 7 - flat + puff * 5, 10 + 7 * puff);

  if (p.tongue.extend > 0.01) {
    const start = at(j.head, a.head, 0, mouth(rig).lip, 21.5);
    const tip = tongueTip(rig, start);
    const length = len3(sub3(tip, start));
    const segments = Math.max(2, Math.ceil(length / 1.45));
    const size = Math.max(0.01, smoothstep(0, 4, length));
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const point = lerp3(start, tip, t);
      point.y += Math.sin(Math.PI*t) * length * (0.12 - 0.09 * p.tongue.extend);
      const radius = 2.55 - 0.65*t + 1.8 * smoothstep(0.78, 1, t);
      addBall(surface, point, radius * size, TONGUE);
    }
  }

  for (const [side, d] of sides) {
    // Independent domes rise above the crown even with the eyes shut.
    const brow = j[side+'Brow'], eye = j[side+'Eye'];
    addOval(surface, brow, a.head, 10.1, 9.1, 9.25, BROW);
    const gaze = turnAxes(a.head, d * 0.44, 0.02, 0);
    const blink = p.face.blink;
    if (blink < 0.9) {
      addOval(surface, at(eye, gaze, d * 0.10, 0.20, 0.3), gaze, 4.45, 4.60 - 4.25 * blink, 1.75, RIM);
      const pupilAxes = pupil.tilt ? turnAxes(gaze, 0, 0, d * pupil.tilt) : gaze;
      addOval(surface, at(eye, gaze, 0, 0, 1.30), pupilAxes, pupil.rx,
        pupil.ry * (1 - 0.9 * blink), pupil.rz - 0.9 * blink, EYE);
    } else {
      for (let i = -3; i <= 3; i++) {
        addBall(surface, at(eye, gaze, i, i * i * 0.105 - 0.4, 1.5 - i*i*0.055), 0.93, EYE);
      }
    }

    const hand = j[side+'Hand'], knee = j[side+'Knee'], foot = j[side+'Foot'];
    const wrist = at(hand, a.root, 0, 3.6, -1);
    limb(surface, j[side+'Shoulder'], wrist, 8.2, 4.5, ARM, PAW);
    limb(surface, j[side+'Hip'], knee, 10.3 - 3 * extend, 10 - 5 * extend, LEG);
    limb(surface, knee, at(foot, a.root, 0, 3.6, 0), 6.1, 3.6, LEG, PAW);
    for (let i = -1; i <= 1; i++) {
      addOval(surface, at(hand, a.root, i * 3.85, 1.85, 3.2 - Math.abs(i) * 1.55), a.root, 1.85, 1.85, 3.7, PAW);
      addOval(surface, at(foot, a.root, d * (2.3 + i * 2.6), 2.15, 1 - 4 * extend - d*i),
        a.root, 2.05, 2.15, 3.8, PAW);
    }
  }

  // Lift the brim with the raised face during swimming and croaking.
  const lift = Math.max(0, -p.head.pitch - 0.39);
  rig.hat = {origin:at(j.body, a.body, 0, 10 - flat * 3, -1), axes:a.body, width:28,
    brimPitch:-0.305 - 0.61 * lift, brimRise:0.6 + 15 * lift - Math.max(0, p.head.pitch) * 5,
    brimForward:5, strawRoll:0.05};
  rig.collar = {origin:at(j.body, a.body, 0, 9.1 - 1.5 * flat, 12), axes:a.body, solids};
  };
}

// Keep the lower rim clear of the smile without changing frame size or eye spacing.
const wideSmile = {lip:2.8, smile:17.3, curve:0.0045};
const shortSmile = {lip:-0.4, smile:9.6, curve:0.011};
const mouth = rig => rig.glasses ? shortSmile : wideSmile;

function material([green, cream, blush, stripe], variant = 0) {
  const naiwa = variant === 1, orange = variant === 2;
  const rimColor = naiwa ? blend32(stripe, white, 0.35)
    : orange ? blend32(amberIris, cream, 0.22)
    : blend32(white, cream, 0.18);
  const sameLimb = (id, nb) => ((id === ARM || id === LEG) && nb === PAW) || (id === PAW && (nb === ARM || nb === LEG));
  return {
    castsCrease: id => id === ARM || id === LEG || id === PAW,
    samePlushGroup: (id, nb) => id === nb || (id <= BROW && nb <= BROW) || sameLimb(id, nb),
    creaseWeight: (id, nb, dz) => sameLimb(id, nb) ? 0 : 0.74 * smoothstep(3, 9, dz),
    prepare(rig) {
      const {head} = rig.joints;
      const {side, up, nose} = rig.axes.head;
      const open = rig.pose.face.open;
      const {lip, smile, curve} = mouth(rig);
      const b = rig.joints.body, axis = rig.axes.body;
      return (id, x, y, z, light, rim) => {
        if (id === EYE) return dark;
        if (id === TONGUE) return velvet32(rose, light, rim);
        let color = id === BELLY ? cream : id === RIM ? rimColor : id === PAW ? (naiwa ? blush : green) : green;
        if (id === HEAD || id === BODY) {
          const dx = x-head.x, dy = y-head.y, dz = z-head.z;
          const u = Math.abs(dx * side.x + dy * side.y + dz * side.z);
          const v = dx * up.x + dy * up.y + dz * up.z;
          const w = dx * nose.x + dy * nose.y + dz * nose.z;
          if (id === BODY) {
            const bx = x-b.x, by = y-b.y, bz = z-b.z;
            const h = bx*axis.up.x + by*axis.up.y + bz*axis.up.z;
            if (!naiwa) {
              const across = Math.abs(bx*axis.side.x + by*axis.side.y + bz*axis.side.z);
              const along = bx*axis.nose.x + by*axis.nose.y + bz*axis.nose.z;
              // Three tapered arcs follow the back, bending towards the flanks.
              const band = along + 0.009 * across * across;
              const width = 3.0 * smoothstep(-2, 13, h);
              const dist = Math.min(Math.abs(band - 2), Math.abs(band + 8), Math.abs(band + 18));
              color = blend32(green, stripe, smoothstep(1.25, -0.38, dist - width) * smoothstep(0, 1, width));
            }
            const front = smoothstep(-4, 4, w) * smoothstep(23, 10, u) * smoothstep(-4, -13, v);
            color = blend32(color, cream, Math.max(front, smoothstep(-5, -16, h)));
          } else if (w > -8) {
            const line = v - lip - curve * u*u;
            const edge = u - 16.7 - 0.12 * Math.min(0, line);
            if (!naiwa) {
              const tip = Math.min(u - 2.35, Math.abs(u - 6.1) - 1.5);
              const taper = smoothstep(u < 3.8 ? 9.5 : 12.5, 16.6, v);
              color = blend32(green, stripe, smoothstep(0.8, -0.55, tip + 1.5 * (1 - taper)) * taper * smoothstep(-8, 4, w));
            }
            if (w <= 1) return velvet32(color, light, rim);
            color = blend32(color, cream, smoothstep(6, -6, edge) * smoothstep(2.8, -2.8, line));
            if (!naiwa) {
              const patch = ((u-20.3) / 5.3) ** 2 + ((v-5.65) / 3.35) ** 2;
              color = blend32(color, blush, 0.84 * smoothstep(1.15, 0.14, patch));
            }
            const gap = open * 3 * smoothstep(smile - 3.3, 0, u);
            const dist = Math.abs(line) - gap;
            color = blend32(color, dark, smoothstep(1.18, 0.27, dist) * smoothstep(smile, smile - 1.4, u));
            color = blend32(color, pink, smoothstep(-0.1, -1.1, dist));
          }
        }
        return velvet32(color, light, rim);
      };
    }
  };
}

function traceLilyPad(ctx, cx, cy, rx, ry, notchA, notchB, notchTipX, notchTipY) {
  ctx.beginPath();
  ctx.moveTo(notchTipX, notchTipY);
  ctx.lineTo(cx + Math.cos(notchB) * rx, cy + Math.sin(notchB) * ry);
  ctx.ellipse(cx, cy, rx, ry, 0, notchB, notchA + TAU);
  ctx.closePath();
}

export function drawSleepLilyPad(ctx, p, alpha) {
  const air = smoothstep(0, 45, p.root.y);
  const vis = alpha * (1 - air);
  if (vis <= 0.01) return;
  const breath = sinC(p.fx.phase || 0);
  const rx = 47 + breath * 0.6;
  const ry = 19.5 + breath * 0.25;
  const cx = 0, cy = 2;
  // Classic V-shaped lily pad notch on the front-left rim (matches reference).
  const notchA = 2.14, notchB = 2.52;
  const notchTipX = cx - 9, notchTipY = cy + 2;

  ctx.save();
  ctx.globalAlpha = vis;
  const scale = 0.90 + 0.10 * vis;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  // Soft water shadow underneath the lily pad
  ctx.fillStyle = 'rgba(56, 86, 62, 0.16)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 5.5, rx + 3, ry + 1.5, 0, 0, TAU);
  ctx.fill();

  // Gentle pale-teal water ripple arcs around the outer edge
  ctx.strokeStyle = 'rgba(133, 196, 206, 0.52)';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  const rOff = 4.5 + 1.4 * breath;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2.5, rx + rOff, ry + 2.6 + 0.4 * breath, 0, 2.45, 3.05);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2.5, rx + rOff, ry + 2.6 + 0.4 * breath, 0, 0.18, 0.78);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy + 3.5, rx + rOff + 3.5, ry + 4.0 + 0.5 * breath, 0, 2.55, 2.95);
  ctx.stroke();

  // Pale-mint thick lower floating rim
  traceLilyPad(ctx, cx, cy + 3.4, rx, ry, notchA, notchB, notchTipX, notchTipY + 2.6);
  ctx.fillStyle = '#ddece0';
  ctx.fill();
  ctx.strokeStyle = '#9bb89e';
  ctx.lineWidth = 1.2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Main lush green lily pad top surface
  traceLilyPad(ctx, cx, cy, rx, ry, notchA, notchB, notchTipX, notchTipY);
  const grad = ctx.createRadialGradient(cx - 2, cy - 2, 4, cx, cy, rx);
  grad.addColorStop(0, '#5a9430');
  grad.addColorStop(0.55, '#72af40');
  grad.addColorStop(1, '#8bc554');
  ctx.fillStyle = grad;
  ctx.fill();

  // Radiating leaf veins inside the pad
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(58, 102, 30, 0.42)';
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  const veinAngles = [-2.55, -1.85, -1.05, -0.35, 0.35, 1.05, 1.72, 2.92];
  for (const a of veinAngles) {
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy);
    ctx.quadraticCurveTo(
      cx + Math.cos(a + 0.08) * rx * 0.45,
      cy + Math.sin(a + 0.08) * ry * 0.45,
      cx + Math.cos(a) * rx * 0.88,
      cy + Math.sin(a) * ry * 0.88
    );
    ctx.stroke();
  }

  // Tiny glistening dewdrop on the left lobe
  ctx.fillStyle = 'rgba(244, 252, 240, 0.68)';
  ctx.beginPath();
  ctx.ellipse(cx - 31, cy + 3.2, 3.6, 2.0, -0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.beginPath();
  ctx.arc(cx - 32.1, cy + 2.6, 1.0, 0, TAU);
  ctx.fill();

  // Soft contact shadow right under the sleeping frog
  ctx.fillStyle = 'rgba(38, 66, 22, 0.24)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 0.5, 26, 9.5, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Crisp hand-drawn dark forest-green outline
  traceLilyPad(ctx, cx, cy, rx, ry, notchA, notchB, notchTipX, notchTipY);
  ctx.strokeStyle = '#2c4a1d';
  ctx.lineWidth = 2.0;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

function shadow(ctx, rig, p) {
  if (p.fx.ripple) {
    ctx.strokeStyle = '#85cfd9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 43 + 3*sinC(p.fx.phase), 17, 0, 0, TAU);
    ctx.stroke();
    return;
  }
  const sleepPad = smoothstep(0.02, 0.55, p.fx.zzz || 0);
  if (sleepPad > 0.01) {
    drawSleepLilyPad(ctx, p, sleepPad);
    if (sleepPad > 0.92) return;
  }
  const air = smoothstep(0, 60, p.root.y);
  drawSoftGroundShadow(ctx, 0, 1, 28 - air * 9, 10 - air * 3, (0.42 - 0.28 * air) * (1 - sleepPad));
}

export function createSkin(colors, id = 'frog') {
  const palette = coatPalette(id, colors);
  const variant = FROG_COAT_IDS[id] ?? 0;
  return {build:buildFor(variant), material:material(palette, variant), shadow, gpuSpec:{kind:'frog', variant, palette, mouth},
    effects(ctx, rig, p) {
      drawSleepEffect(ctx, rig.joints.head, p.fx.zzz, p.fx.phase, '#64504c');
      drawPetCall(ctx, rig.joints.head, p.fx.croak, '呱～');
    }};
}
