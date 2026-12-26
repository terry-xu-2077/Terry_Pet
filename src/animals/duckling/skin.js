import {addBall, addOval} from '../../engine/render/surface.js';
import {packRGBA, velvet32} from '../../engine/render/color.js';
import {TAU, clamp, smoothstep, ramp, add3, lerp3, turnAxes} from '../../engine/math.js';

const BODY = 1, HEAD = 2, BILL = 3, EYE = 4, WING = 5, FOOT = 6, MOUTH = 7;
const colors = [0, packRGBA(255, 213, 91), packRGBA(255, 226, 119), packRGBA(254, 145, 57),
  packRGBA(43, 33, 26), packRGBA(255, 236, 153), packRGBA(244, 139, 51), packRGBA(121, 55, 40)];

function build(s, rig) {
  const {joints: j, axes: a, pose: p} = rig;
  addOval(s, j.body, a.body, 17, 15, 21, BODY);
  const bodyBalls = [];
  for (let i = 0; i <= 6; i++) {
    const c = lerp3(j.body, j.head, i / 6);
    addBall(s, c, 10, BODY);
    bodyBalls.push({c, r: 10});
    addBall(s, lerp3(j.tail, j.tailTip, i / 6), 8 - 0.85 * i, BODY);
  }
  addOval(s, j.head, a.head, 21, 19, 18, HEAD);
  rig.neckGeom = {
    headOvals: [{cy: 0, cz: 0, rx: 21, ry: 19, rz: 18}],
    bodyBalls,
    bodyOvals: [{c: j.body, axes: a.body, rx: 17, ry: 15, rz: 21}]
  };
  const gap = p.face.open * 6;
  addOval(s, add3(j.bill, a.head.up, 1), a.head, 9, 3.2, 7, BILL);
  if (gap > 0.1) addOval(s, add3(j.bill, a.head.up, -gap / 2), a.head, 7.8, gap / 2 + 1, 5.9, MOUTH);
  addOval(s, add3(j.bill, a.head.up, -gap - 1.4), a.head, 8, 2, 6, BILL);
  for (const side of ['left', 'right']) {
    const blink = p.face.blink;
    addOval(s, j[side + 'Eye'], a.head, 2.5 + blink * 0.9, 2.65 - 1.98 * blink, 2.5, EYE);
    const wing = side + 'Wing';
    const tip = side + 'Tip';
    const spread = Math.abs(p[tip].x);
    const center = lerp3(j[wing], j[tip], 0.48);
    addOval(s, center, a[wing], 11 + 0.52 * spread, 5, 9, WING);
    // The trailing edge fans out with the wing, following the same shoulder axes.
    if (spread > 0.1) {
      const fan = add3(center, a[wing].nose, -0.72 * spread);
      addOval(s, fan, a[wing], 9 + 0.27 * spread, 4.2, 6.2, WING);
    }
    if (p.water.amount > 0.5) continue;
    const foot = j[side + 'Foot'], hip = j[side + 'Hip'];
    const ankle = add3(foot, a.root.up, 2.8);
    for (let i = 0; i <= 8; i++) addBall(s, lerp3(hip, ankle, i / 8), 2.3, FOOT);
    const ax = turnAxes(a.root, 0, p[side + 'Foot'].pitch, 0);
    addOval(s, add3(ankle, ax.nose, 4), ax, 6, 2.8, 8.5, FOOT);
  }
}

export const duckSkin = {
  build,
  material: {
    castsCrease: id => id === HEAD || id === WING || id === BILL,
    creaseWeight: (id, other, dz) => ramp(dz, 2, 6),
    samePlushGroup: (a, b) => a === b,
    prepare: () => (id, x, y, z, shade, rim) => velvet32(colors[id], shade, rim)
  },
  shadow(c, rig, p) {
    const {amount, wave} = p.water;
    const size = 1 - p.root.y / 110;
    c.fillStyle = amount > 0.5 ? '#9dd9dcaa' : '#65433320';
    c.beginPath(); c.ellipse(0, 0, 24 * size + amount * (13 + wave), 7 * size + 5 * amount, 0, 0, TAU); c.fill();
  },
  effects(c, rig, p) {
    const {amount, wave} = p.water;
    if (amount >= 0.01) {
      c.globalAlpha = amount;
      c.lineCap = 'round';
      for (const d of [-1, 1]) {
        c.strokeStyle = '#68b8c4';
        c.lineWidth = 1.8;
        c.beginPath();
        c.ellipse(0, 0, 41 + d * wave * 3, 16, 0, d > 0 ? -0.55 : 2.6, d > 0 ? 0.55 : 3.7);
        c.stroke();
      }
      c.strokeStyle = '#d2fbfc';
      c.lineWidth = 3;
      c.beginPath(); c.ellipse(0, 0, 27, 9 + wave, 0, 0.5, 2.6); c.stroke();
      c.globalAlpha = 1;
    }
    const qk = p.fx?.quack || 0;
    if (qk > 0.04) {
      const hx = rig.joints.head.x, hy = rig.joints.head.y;
      c.save();
      const pop = 0.88 + 0.12 * smoothstep(0, 0.35, qk);
      c.globalAlpha = clamp(qk * 1.15);
      c.translate(clamp(hx + 24, -65, 65), hy - 34);
      c.scale(pop, pop);
      c.fillStyle = '#FFFDF9';
      c.strokeStyle = '#2E231D';
      c.lineWidth = 2.0;
      c.beginPath();
      c.roundRect(-24, -12, 48, 24, 12);
      c.fill(); c.stroke();
      c.fillStyle = '#2E231D';
      c.font = '700 12px "Microsoft YaHei",sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('嘎～', 0, 0);
      c.restore();
    }
  }
};
