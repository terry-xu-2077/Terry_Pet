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
  // Sculpted kawaii duckbill: domed central bridge + broad smiling flange + tapered rounded tip.
  const gap = p.face.open * 6;
  const billAx = turnAxes(a.head, 0, 0.24, 0);
  const billBase = add3(j.bill, a.head.nose, 0.8);
  addOval(s, add3(billBase, a.head.up, 0.4), a.head, 9.6, 2.15, 7.2, BILL);
  addOval(s, add3(add3(billBase, a.head.up, 2.3), a.head.nose, -1.2), billAx, 4.7, 2.95, 5.4, BILL);
  addOval(s, add3(add3(billBase, a.head.up, 0.25), a.head.nose, 4.4), a.head, 5.6, 1.75, 5.2, BILL);
  if (gap > 0.1) addOval(s, add3(billBase, a.head.up, -gap / 2), a.head, 7.6, gap / 2 + 1, 5.8, MOUTH);
  addOval(s, add3(add3(billBase, a.head.up, -gap - 1.15), a.head.nose, 0.4), a.head, 7.8, 1.8, 6.4, BILL);
  addOval(s, add3(add3(billBase, a.head.up, -gap - 1.05), a.head.nose, 3.6), a.head, 4.6, 1.35, 4.2, BILL);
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

export function createDuckSkin(plumage = null) {
  return {
    build,
    material: {
      castsCrease: id => id === HEAD || id === WING || id === BILL,
      creaseWeight: (id, other, dz) => ramp(dz, 2, 6),
      samePlushGroup: (a, b) => a === b,
      prepare(rig) {
        if (!plumage) return (id, x, y, z, shade, rim) => velvet32(colors[id], shade, rim);
        const h0 = rig.joints.head, ha = rig.axes.head;
        const b0 = rig.joints.body, ba = rig.axes.body;
        const footCol = plumage.foot ?? colors[FOOT];
        const eyeCol = plumage.eye ?? colors[EYE];
        const mouthCol = plumage.mouth ?? colors[MOUTH];
        return (id, x, y, z, shade, rim) => {
          let col;
          if (id === HEAD || id === BILL) {
            const dx = x - h0.x, dy = y - h0.y, dz = z - h0.z;
            const hx = dx * ha.side.x + dy * ha.side.y + dz * ha.side.z;
            const hy = dx * ha.up.x   + dy * ha.up.y   + dz * ha.up.z;
            const hz = dx * ha.nose.x + dy * ha.nose.y + dz * ha.nose.z;
            col = id === HEAD ? plumage.head(hx, hy, hz) : plumage.bill(hx, hy, hz);
          } else if (id === BODY || id === WING) {
            const dx = x - b0.x, dy = y - b0.y, dz = z - b0.z;
            const bx = dx * ba.side.x + dy * ba.side.y + dz * ba.side.z;
            const by = dx * ba.up.x   + dy * ba.up.y   + dz * ba.up.z;
            const bz = dx * ba.nose.x + dy * ba.nose.y + dz * ba.nose.z;
            col = id === BODY ? plumage.body(bx, by, bz) : plumage.wing(bx, by, bz);
          } else if (id === FOOT) col = footCol;
          else if (id === EYE) col = eyeCol;
          else col = mouthCol;
          return velvet32(col, shade, rim);
        };
      }
    },
    shadow(c, rig, p) {
      const {amount, wave} = p.water;
      const size = Math.max(0.2, 1 - p.root.y / 110);
      if (amount > 0.5) {
        c.fillStyle = '#9dd9dcaa';
        c.beginPath(); c.ellipse(0, 0, 24 * size + amount * (13 + wave), 7 * size + 5 * amount, 0, 0, TAU); c.fill();
        return;
      }
      const rx = 32 * size, ry = 11 * size;
      const a = 0.42 * size;
      c.save();
      c.translate(-2.5, 1.5);
      c.scale(rx, ry);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(54, 34, 18, ${a.toFixed(3)})`);
      g.addColorStop(0.55, `rgba(54, 34, 18, ${(a * 0.56).toFixed(3)})`);
      g.addColorStop(1, 'rgba(54, 34, 18, 0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill();
      c.restore();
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
}

export const duckSkin = createDuckSkin();
