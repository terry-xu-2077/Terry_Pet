import {addOval, addBall} from '../../engine/render/surface.js';
import {blend32, packRGBA, velvet32} from '../../engine/render/color.js';
import {drawSleepEffect} from '../../engine/render/sleep.js';
import {V3, add3, xfAxesXYZ, lerp3, turnAxes, smoothstep, mix, sinC, TAU, sub3, len3} from '../../engine/math.js';
import {coatPalette} from '../coat-colors.js';
import {sides} from './clips.js';
import {tongueTip} from './tongue.js';

const BODY = 1, HEAD = 2, BROW = 3, EYE = 4, RIM = 5, BELLY = 6, ARM = 7, LEG = 8;
const dark = packRGBA(33, 24, 19), pink = packRGBA(230, 130, 120);
const TONGUE = 9, rose = packRGBA(249, 111, 135);
const at = (origin, axes, x, y, z) => add3(origin, xfAxesXYZ(axes, x, y, z));
const eyeRadius = 4.25;
const browX = 13, browY = 13.2;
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

function limb(surface, start, end, r1, r2, part) {
  for (let i = 0; i <= 6; i++) {
    addBall(surface, lerp3(start, end, i / 6), mix(r1, r2, i / 6), part);
  }
}

function build(surface, rig) {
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
      addOval(surface, at(eye, gaze, d * 0.23, 0.55, 0.25), gaze, 5.05, 5.4 - 5 * blink, 1.6, RIM);
      addOval(surface, at(eye, gaze, 0, 0, 1.15), gaze, eyeRadius, 4.4 - 4 * blink, 2.25 - blink, EYE);
    } else {
      for (let i = -3; i <= 3; i++) {
        addBall(surface, at(eye, gaze, i, i * i * 0.105 - 0.4, 1.5 - i*i*0.055), 0.93, EYE);
      }
    }

    const hand = j[side+'Hand'], knee = j[side+'Knee'], foot = j[side+'Foot'];
    const wrist = at(hand, a.root, 0, 3.6, -1);
    limb(surface, j[side+'Shoulder'], wrist, 8.2, 4.5, ARM);
    limb(surface, j[side+'Hip'], knee, 10.3 - 3 * extend, 10 - 5 * extend, LEG);
    limb(surface, knee, at(foot, a.root, 0, 3.6, 0), 6.1, 3.6, LEG);
    for (let i = -1; i <= 1; i++) {
      addOval(surface, at(hand, a.root, i * 3.85, 1.85, 3.2 - Math.abs(i) * 1.55), a.root, 1.85, 1.85, 3.7, ARM);
      addOval(surface, at(foot, a.root, d * (2.3 + i * 2.6), 2.15, 1 - 4 * extend - d*i),
        a.root, 2.05, 2.15, 3.8, LEG);
    }
  }

  // Lift the brim with the raised face during swimming and croaking.
  const lift = Math.max(0, -p.head.pitch - 0.39);
  rig.hat = {origin:at(j.body, a.body, 0, 10 - flat * 3, -1), axes:a.body, width:28,
    brimPitch:-0.305 - 0.61 * lift, brimRise:0.6 + 15 * lift - Math.max(0, p.head.pitch) * 5,
    brimForward:5, strawRoll:0.05};
  rig.collar = {origin:at(j.body, a.body, 0, 9.1 - 1.5 * flat, 12), axes:a.body, solids};
}

// Keep the lower rim clear of the smile without changing frame size or eye spacing.
const wideSmile = {lip:2.8, smile:17.3, curve:0.0045};
const shortSmile = {lip:-0.4, smile:9.6, curve:0.011};
const mouth = rig => rig.glasses ? shortSmile : wideSmile;

function material([green, cream, blush, stripe]) {
  const rimColor = blend32(cream, green, 0.15);
  return {
    castsCrease: id => id === ARM || id === LEG,
    samePlushGroup: (id, nb) => id === nb || (id <= BROW && nb <= BROW),
    creaseWeight: (id, nb, dz) => 0.74 * smoothstep(3, 9, dz),
    prepare(rig) {
      const {head} = rig.joints;
      const {side, up, nose} = rig.axes.head;
      const open = rig.pose.face.open;
      const {lip, smile, curve} = mouth(rig);
      const b = rig.joints.body, axis = rig.axes.body;
      return (id, x, y, z, light, rim) => {
        if (id === EYE) return dark;
        if (id === TONGUE) return velvet32(rose, light, rim);
        let color = id === BELLY ? cream : id === RIM ? rimColor : green;
        if (id === HEAD || id === BODY) {
          const dx = x-head.x, dy = y-head.y, dz = z-head.z;
          const u = Math.abs(dx * side.x + dy * side.y + dz * side.z);
          const v = dx * up.x + dy * up.y + dz * up.z;
          const w = dx * nose.x + dy * nose.y + dz * nose.z;
          if (id === BODY) {
            const bx = x-b.x, by = y-b.y, bz = z-b.z;
            const h = bx*axis.up.x + by*axis.up.y + bz*axis.up.z;
            const across = Math.abs(bx*axis.side.x + by*axis.side.y + bz*axis.side.z);
            const along = bx*axis.nose.x + by*axis.nose.y + bz*axis.nose.z;
            // Three tapered arcs follow the back, bending towards the flanks.
            const band = along + 0.009 * across * across;
            const width = 3.0 * smoothstep(-2, 13, h);
            const dist = Math.min(Math.abs(band - 2), Math.abs(band + 8), Math.abs(band + 18));
            color = blend32(green, stripe, smoothstep(1.25, -0.38, dist - width) * smoothstep(0, 1, width));
            const front = smoothstep(-4, 4, w) * smoothstep(23, 10, u) * smoothstep(-4, -13, v);
            color = blend32(color, cream, Math.max(front, smoothstep(-5, -16, h)));
          } else if (w > -8) {
            const line = v - lip - curve * u*u;
            const edge = u - 16.7 - 0.12 * Math.min(0, line);
            const tip = Math.min(u - 2.35, Math.abs(u - 6.1) - 1.5);
            const taper = smoothstep(u < 3.8 ? 9.5 : 12.5, 16.6, v);
            color = blend32(green, stripe, smoothstep(0.8, -0.55, tip + 1.5 * (1 - taper)) * taper * smoothstep(-8, 4, w));
            if (w <= 1) return velvet32(color, light, rim);
            color = blend32(color, cream, smoothstep(6, -6, edge) * smoothstep(2.8, -2.8, line));
            const patch = ((u-20.3) / 5.3) ** 2 + ((v-5.65) / 3.35) ** 2;
            color = blend32(color, blush, 0.84 * smoothstep(1.15, 0.14, patch));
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

function shadow(ctx, rig, p) {
  if (p.fx.ripple) {
    ctx.strokeStyle = '#85cfd9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 43 + 3*sinC(p.fx.phase), 17, 0, 0, TAU);
    ctx.stroke();
    return;
  }
  const air = smoothstep(0, 60, p.root.y);
  ctx.fillStyle = 'rgba(68,46,25,' + (0.15 - 0.10 * air) + ')';
  ctx.beginPath();
  ctx.ellipse(0, 1, 28 - air * 9, 10 - air * 3, 0, 0, TAU);
  ctx.fill();
}

export function createSkin(colors) {
  const palette = coatPalette('frog', colors);
  return {build, material:material(palette), shadow, gpuSpec:{kind:'frog', palette, mouth},
    effects(ctx, rig, p) { drawSleepEffect(ctx, rig.joints.head, p.fx.zzz, p.fx.phase, '#64504c'); }};
}
