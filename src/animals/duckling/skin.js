import {addPupil, projectedEye} from '../../engine/render/matte-eye.js';
import {coatPalette} from '../coat-colors.js';
import {addBall, addOval} from '../../engine/render/surface.js';
import {packRGBA, velvet32} from '../../engine/render/color.js';
import {drawSleepEffect} from '../../engine/render/sleep.js';
import {drawPetCall} from '../../engine/render/pet-call.js';
import {drawSoftGroundShadow} from '../../engine/render/ground-shadow.js';
import {TAU, mix, smoothstep, ramp, add3, lerp3, turnAxes} from '../../engine/math.js';

const BODY = 1, HEAD = 2, BILL = 3, EYE = 4, WING = 5, FOOT = 6, MOUTH = 7;
function build(s, rig, bird) {
  const {joints: j, axes: a} = rig, p=rig.channels??rig.pose;
  const [rx,ry,rz]=bird?.body??[17,15,21];
  addOval(s, j.body, a.body, rx,ry,rz, BODY);
  const bodyBalls = [];
  for (let i = 0; i <= 6; i++) {
    const c = lerp3(j.body, j.head, i / 6);
    addBall(s, c, 10, BODY);
    bodyBalls.push({c, r: 10});
    if (!bird?.tail) addBall(s, lerp3(j.tail, j.tailTip, i / 6), 8 - 0.85 * i, BODY);
  }
  addOval(s, j.head, a.head, 21, 19, 18, HEAD);
  rig.neckGeom = {
    headOvals: [{cy: 0, cz: 0, rx: 21, ry: 19, rz: 18}],
    bodyBalls,
    bodyOvals: [{c: j.body, axes: a.body, rx,ry,rz}]
  };
  if (bird) bird.features(s,rig);
  else duckBill(s,j,a,p);
  for (const side of ['left', 'right']) {
    const blink = p.face.blink;
    const eyeCenter = j[side + 'Eye'], rx = (bird?.eye??2.5) + blink * 0.9, ry = (bird?.eye??2.5)+0.15 - 1.98 * blink;
    if (blink < 0.9) addPupil(s,rig,side==='left'?1:-1,eyeCenter,a.head,rx,ry,2.5,EYE,0.95);
    else addOval(s,eyeCenter,a.head,rx,bird?0.67:ry,2.5,EYE);
    buildWingAndFoot(s,j,a,p,side,bird);
  }
}
function duckBill(s,j,a,p) {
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
}
function buildWingAndFoot(s,j,a,p,side,bird) {
    const wing = side + 'Wing';
    const tip = side + 'Tip';
    const spread = Math.abs(p[tip].x);
    const center = lerp3(j[wing], j[tip], 0.48);
    addOval(s, center, a[wing], (bird?.wing??11) + 0.52 * spread, 5, bird?.wingDepth??9, WING);
    // The trailing edge fans out with the wing, following the same shoulder axes.
    if (spread > 0.1) {
      const fan = add3(center, a[wing].nose, -0.72 * spread);
      addOval(s, fan, a[wing], 9 + 0.27 * spread, 4.2, 6.2, WING);
    }
    if (p.water.amount > 0.5) return;
    const foot = j[side + 'Foot'], hip = j[side + 'Hip'];
    const tuck = p.feet.tucked;
    const ankle = add3(foot, a.root.up, mix(2.8, 1.2, tuck));
    if (tuck < 0.92) {
      const radius = 2.3 * (1 - smoothstep(0.48, 0.92, tuck));
      const hock = j[side + 'Hock'];
      if (hock && (bird || p.fx.bicycle)) {
        for (let i = 0; i <= 6; i++) {
          addBall(s, lerp3(hip, hock, i / 6), radius, FOOT);
          addBall(s, lerp3(hock, ankle, i / 6), radius * (bird ? .78 : mix(1,.78,p.fx.bicycle.weight)), FOOT);
        }
      } else {
        for (let i = 0; i <= 8; i++) addBall(s, lerp3(hip, ankle, i / 8), radius, FOOT);
      }
    }
    const ax = turnAxes(a.root, 0, p[side + 'Foot'].pitch, 0);
    if (bird) return bird.foot(s,ankle,ax,tuck);
    addOval(s, add3(ankle, ax.nose, mix(4, 2.1, tuck)), ax,
      mix(6, 5.35, tuck), mix(2.8, 1.65, tuck), mix(8.5, 6.3, tuck), FOOT);
}

export function createDuckSkin(plumage, palette = coatPalette('duckling'), bird) {
  const colors = [0, palette[0], palette[1], packRGBA(254, 145, 57), 0,
    palette[2], packRGBA(244, 139, 51), packRGBA(121, 55, 40)];
  return {
    build:(s,rig)=>build(s,rig,bird),
    material: {
      castsCrease: id => id === HEAD || id === WING || id === BILL,
      creaseWeight: (id, other, dz) => ramp(dz, 2, 6),
      samePlushGroup: (a, b) => a === b,
      prepare(rig) {
        if (!plumage) return (id, x, y, z, shade, rim) =>
          id === EYE ? projectedEye(rig,x,y,z) : velvet32(colors[id], shade, rim);
        const h0 = rig.joints.head, ha = rig.axes.head;
        const b0 = rig.joints.body, ba = rig.axes.body;
        const footCol = plumage.foot ?? colors[FOOT];
        const mouthCol = plumage.mouth ?? colors[MOUTH];
        return (id, x, y, z, shade, rim) => {
          let col;
          if (id===8 && bird) col=bird.crest;
          else if (id === HEAD || id === BILL) {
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
          else if (id === EYE) return projectedEye(rig,x,y,z);
          else col = mouthCol;
          return velvet32(col, shade, rim);
        };
      }
    },
    shadow(c, rig, p) {
      p=rig.channels??p;
      const {amount, wave} = p.water;
      const size = Math.max(0.2, 1 - p.root.y / 110);
      if (amount > 0.5) {
        c.fillStyle = '#9dd9dcaa';
        c.beginPath(); c.ellipse(0, 0, 24 * size + amount * (13 + wave), 7 * size + 5 * amount, 0, 0, TAU); c.fill();
        return;
      }
      drawSoftGroundShadow(c, -2.5, 1.5, 32 * size, 11 * size, 0.42 * size);
    },
    effects(c, rig, p) {
      p=rig.channels??p;
      drawSleepEffect(c, rig.joints.head, p.fx.zzz, p.fx.phase, '#64504c');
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
      drawPetCall(c, rig.joints.head, p.fx.quack, bird?.call??'嘎～');
    }
  };
}

export const duckSkin = createDuckSkin();
