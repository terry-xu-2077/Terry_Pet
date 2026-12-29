import {addOval, addBall, addSpineSweep} from '../../engine/render/surface.js';
import {blend32, packRGBA, velvet32} from '../../engine/render/color.js';
import {COL_EYE, matteEye} from '../../engine/render/matte-eye.js';
import {drawSleepEffect} from '../../engine/render/sleep.js';
import {drawPetCall} from '../../engine/render/pet-call.js';
import {drawSoftGroundShadow} from '../../engine/render/ground-shadow.js';
import {softKnee} from '../../engine/skeleton.js';
import {
  V3, add3, sub3, mul3, dot3, nrm3, lerp3, cross3, xfAxesXYZ, turnAxes, smoothstep, mix
} from '../../engine/math.js';
import {HAMSTER_COAT_IDS} from '../../engine/render/gpu.js';
import {coatPalette} from '../coat-colors.js';
import {sides} from './clips.js';

const BODY = 1, HEAD = 2, EAR_OUT = 3, EAR_IN = 4, EYE = 5, NOSE = 6;
const ARM = 7, LEG = 8, PAW = 9, TAIL = 10, SEED_DARK = 11, SEED_LIGHT = 12;

const dark = packRGBA(28, 22, 18);
const seedShell = packRGBA(64, 58, 55);
const seedStripe = packRGBA(238, 224, 198);
const at = (origin, axes, x, y, z) => add3(origin, xfAxesXYZ(axes, x, y, z));

function constrainHamster(pose, {bodyAxes, place0}) {
  const pelvis = place0(pose.pelvis);
  const chest = place0(pose.chest);
  const head = place0(pose.head);

  // Compute flexible spine tangent & frame from pelvis -> chest (just like cat/skeleton.js!)
  const dSpan = sub3(pose.chest, pose.pelvis);
  const horiz = smoothstep(5, 16, dSpan.z); // 0 = upright pear sit, 1 = horizontal scurry
  const spineFwdLocal = nrm3(dSpan, V3(0, 1, 0));
  const flat = nrm3(V3(dSpan.x, 0, Math.max(dSpan.z, 8)), V3(0, 0, 1));
  const across = cross3(V3(0, 1, 0), flat);
  const back = nrm3(cross3(spineFwdLocal, across), V3(0, 1, 0));

  // Soft arched spine midpoint (gentle arch so the back forms one smooth circular arc!)
  const arch = mix(1.0, 2.2, horiz);
  const spineLocal = add3(lerp3(pose.pelvis, pose.chest, 0.5), back, arch);
  const spine = place0(spineLocal);

  // Body frame rotates smoothly from upright to horizontal as the spine unfolds!
  const spinePitch = Math.atan2(Math.max(0, dSpan.z - 4.1), Math.max(4, dSpan.y + 4)) * 0.72;
  const bodyFrame = turnAxes(bodyAxes, (pose.chest.yaw || 0) * 0.5, spinePitch + (pose.chest.pitch || 0) * 0.5,
    -((pose.pelvis.roll || 0) + (pose.chest.roll || 0)) * 0.5);
  const pelvisAxes = turnAxes(bodyAxes, pose.pelvis.yaw || 0, (pose.pelvis.pitch || 0) + spinePitch * 0.45, -(pose.pelvis.roll || 0));
  const chestAxes = turnAxes(bodyAxes, pose.chest.yaw || 0, (pose.chest.pitch || 0) + spinePitch * 0.55, -(pose.chest.roll || 0));
  const headAxes = turnAxes(bodyAxes, pose.head.yaw || 0, pose.head.pitch || 0, -(pose.head.roll || 0));

  // Tucked mammal shoulders & hips + 2-bone IK elbows & knees!
  const limbs = {};
  for (const [s, d] of sides) {
    const raising = (1 - horiz) * smoothstep(20, 24.5, pose[s + 'Hand'].y);
    const sh = at(chest, chestAxes, d * (9.2 + 2.2 * raising + 0.6 * horiz), -2.5 - 1.2 * horiz, 4.5 + 3.5 * raising + 1.5 * horiz);
    const hand = place0(pose[s + 'Hand']);
    const wrist = at(hand, bodyAxes, 0, 1.4, -1.8);
    // When holding a seed / washing / begging upright, bow elbows outward & forward so forearms read cleanly!
    const elbowPole = raising > 0.05
      ? add3(add3(mul3(chestAxes.side, d * 1.15), chestAxes.nose, 0.65), chestAxes.up, -0.55)
      : add3(mul3(chestAxes.nose, -1.0), chestAxes.side, d * 0.42);
    const elbow = softKnee(sh, wrist, elbowPole, mul3(chestAxes.side, d), 15.5, 4.2 + 2.4 * raising);

    const hip = at(pelvis, pelvisAxes, d * (9.6 - 0.6 * horiz), -3.5 - 1.0 * horiz, -1.2 - 1.5 * horiz);
    const foot = place0(pose[s + 'Foot']);
    const ankle = at(foot, bodyAxes, 0, 2.4, -1.6);
    const kneePole = add3(add3(mul3(pelvisAxes.nose, 0.9), pelvisAxes.up, 0.45), pelvisAxes.side, d * 0.25);
    const knee = softKnee(hip, ankle, kneePole, pelvisAxes.nose, 17.0, 5.2);

    limbs[s] = {sh, elbow, wrist, hand, hip, knee, ankle, foot};
  }

  return {pelvis, spine, chest, head, bodyFrame, pelvisAxes, chestAxes, headAxes, horiz, limbs};
}

export const skeleton = {
  constrain: constrainHamster,
  bones: [
    {id: 'pelvis', parent: 'root', point: r => r.pelvis, frame: r => r.pelvisAxes},
    {id: 'spine', parent: 'pelvis', point: r => r.spine, frame: r => r.bodyFrame},
    {id: 'body', parent: 'spine', point: r => r.spine, frame: r => r.bodyFrame},
    {id: 'chest', parent: 'spine', point: r => r.chest, frame: r => r.chestAxes},
    {id: 'head', parent: 'chest', point: r => r.head, frame: r => r.headAxes},
    {id: 'mouth', parent: 'head', offset: V3(0, -3.5, 21.0)},
    {id: 'tail', parent: 'pelvis', offset: V3(0, -5.5, -17.5)},
    ...sides.flatMap(([s, d]) => [
      {id: s + 'Eye', parent: 'head', offset: V3(d * 9.5, 2.6, 13.8),
        frame: r => turnAxes(r.headAxes, d * 0.34, -0.04, 0)},
      {id: s + 'Ear', parent: 'head', offset: V3(d * 12.6, 12.0, -0.5)},
      {id: s + 'Shoulder', parent: 'chest', point: r => r.limbs[s].sh},
      {id: s + 'Elbow', parent: s + 'Shoulder', point: r => r.limbs[s].elbow},
      {id: s + 'Hand', parent: s + 'Elbow', contact: s + 'Hand', point: r => r.limbs[s].hand},
      {id: s + 'Hip', parent: 'pelvis', point: r => r.limbs[s].hip},
      {id: s + 'Knee', parent: s + 'Hip', point: r => r.limbs[s].knee},
      {id: s + 'Foot', parent: s + 'Knee', contact: s + 'Foot', point: r => r.limbs[s].foot}
    ])
  ]
};

function seg(surface, start, end, r1, r2, part, steps = 3) {
  for (let i = 0; i <= steps; i++) {
    addBall(surface, lerp3(start, end, i / steps), mix(r1, r2, i / steps), part);
  }
}

const eyeRadius = 3.15;
const eyeHeight = blink => 3.25 * (1 - 0.88 * blink);

// Each pair of planes projects a surface point onto the same oval used by the mesh.
function eyePlanes(rig, out = new Float32Array(16)) {
  function plane(offset, axis, center, radius) {
    out[offset] = axis.x / radius;
    out[offset+1] = axis.y / radius;
    out[offset+2] = axis.z / radius;
    out[offset+3] = -dot3(axis,center) / radius;
  }
  for (const [side, sign] of sides) {
    const key = side + 'Eye', offset = sign > 0 ? 0 : 8;
    plane(offset, rig.axes[key].side, rig.joints[key], eyeRadius);
    plane(offset+4, rig.axes[key].up, rig.joints[key], eyeHeight(rig.pose.face.blink));
  }
  return out;
}

function build(surface, rig) {
  const {pose: p, joints: j, axes: a, horiz, limbs} = rig;
  const puff = p.face.puff || 0;
  const earFold = p.face.earFold || 0;
  const solids = [];

  function torso(part, c, axes, rx, ry, rz) {
    addOval(surface, c, axes, rx, ry, rz, part);
    solids.push({c, axes, rx, ry, rz});
  }

  // Continuous Bezier-swept mammal torso (shared engine rule for all soft-spined animals)
  const r0 = [21.2 - 2.4 * horiz, 17.4 - 2.0 * horiz, 19.2 + 0.8 * horiz];
  const r1 = [20.6 - 1.8 * horiz, 17.2 - 1.5 * horiz, 18.8 + 1.4 * horiz];
  const r2 = [17.4 - 1.4 * horiz, 14.4 - 1.0 * horiz, 16.0 + 0.8 * horiz];
  addSpineSweep(surface, j.pelvis, j.spine, j.chest, a.body, r0, r1, r2, BODY, 14, solids);
  // Smooth plush neck bridge blending shoulders seamlessly into the head
  for (const t of [0.35, 0.68]) {
    const c = lerp3(j.chest, j.head, t);
    addOval(surface, c, a.body, mix(r2[0], 16.2, t), mix(r2[1], 13.8, t), mix(r2[2], 15.0, t), BODY);
  }

  // Cute tiny stubby hamster puff-tail anchored to pelvis!
  addOval(surface, j.tail, a.pelvis, 3.8, 3.6, 4.4, TAIL);

  // Cranium + puffy cheeks + cute pointed snout (Ref 4 & Ref 5)
  torso(HEAD, j.head, a.head, 17.4, 14.6, 15.8);
  for (const [, d] of sides) {
    addOval(surface, at(j.head, a.head, d * (10.3 + 1.6 * puff), -3.2, 6.2), a.head,
      9.3 + 3.4 * puff, 8.3 + 2.2 * puff, 9.1 + 2.4 * puff, HEAD);
  }
  addOval(surface, at(j.head, a.head, 0, -2.2, 12.8), a.head, 9.4, 7.3, 8.5, HEAD);
  addOval(surface, at(j.head, a.head, 0, -2.0, 18.1), a.head, 5.3, 4.5, 5.3, HEAD);
  addOval(surface, at(j.head, a.head, 0, -1.0, 22.6), a.head, 2.6, 2.0, 2.1, NOSE);

  for (const [side, d] of sides) {
    // Round compact ears with pink inner pad (Ref 4 & Ref 5)
    const earPos = j[side + 'Ear'];
    const earAxes = turnAxes(a.head, d * 0.24, -0.14 - 0.35 * earFold, -d * (0.42 + 0.16 * earFold));
    addOval(surface, earPos, earAxes, 6.8, 7.5, 3.1, EAR_OUT);
    addOval(surface, at(earPos, earAxes, 0, -0.35, 1.35), earAxes, 4.6, 5.2, 2.3, EAR_IN);

    // Matte eyes flatten into a plain lid when closed.
    const eyePos = j[side + 'Eye'];
    const gaze = a[side + 'Eye'];
    const blink = p.face.blink;
    if (blink < 0.9) {
      addOval(surface, eyePos, gaze, eyeRadius, eyeHeight(blink), 2.05, EYE);
    } else {
      for (let i = -2; i <= 2; i++) {
        addBall(surface, at(eyePos, gaze, i * 1.15, -0.25 - i * i * 0.14, 0.85 - i * i * 0.06), 0.88, EYE);
      }
    }

    // 2-segment mammal forelimb: tuck arm inside chest when running, and always connect
    // the rosy-pink paw seamlessly into the chest with a pink wrist bridge!
    const L = limbs[side];
    if (horiz < 0.45) {
      seg(surface, L.sh, L.elbow, 4.6, 3.6, ARM, 2);
      seg(surface, L.elbow, lerp3(L.elbow, L.wrist, 0.55), 3.4, 2.5, ARM, 2);
    }
    const reachFwd = horiz * smoothstep(14, 26, p[side + 'Hand'].z);
    const handAxes = turnAxes(a.root, -d * (0.38 * (1 - horiz)), 0.25 * reachFwd, 0);
    const wristStart = lerp3(L.sh, L.hand, horiz < 0.45 ? 0.60 : 0.52);
    seg(surface, wristStart, at(L.hand, a.root, 0, 1.5, 0.4 + 0.8 * reachFwd), 2.7, 2.4, PAW, 3);
    addOval(surface, at(L.hand, a.root, 0, 1.5, 0.6 + 1.0 * reachFwd), handAxes, 2.9, 2.3, 3.2 + 0.8 * reachFwd, PAW);
    for (let i = -1; i <= 1; i++) {
      addOval(surface, at(L.hand, handAxes, i * 1.55, 1.05, 2.7 + 1.1 * reachFwd - Math.abs(i) * 0.5), handAxes,
        1.22, 1.22, 2.25, PAW);
    }

    // 2-segment mammal hindlimb: upper thigh stays tucked inside the plump rump (no white leg cuff),
    // and a rosy-pink ankle bridge always connects the foot seamlessly to the body (including when lifted/dangling!).
    if (horiz < 0.45) {
      seg(surface, L.hip, L.knee, 5.2, 3.8, LEG, 2);
    }
    const footYaw = d * (0.32 * (1 - horiz) + 0.10 * horiz);
    const kickBack = horiz * smoothstep(-10, -21, p[side + 'Foot'].z);
    const footAxes = turnAxes(a.root, footYaw, -0.35 * kickBack, 0);
    const ankleStart = lerp3(L.hip, L.foot, horiz < 0.45 ? 0.55 : 0.68);
    seg(surface, ankleStart, at(L.foot, footAxes, 0, 1.9, 0.2 - 0.5 * kickBack), 2.9, 2.5, PAW, 3);
    addOval(surface, at(L.foot, footAxes, 0, 1.9, 0.4 - 0.6 * kickBack), footAxes, 3.3, 2.2, 4.6, PAW);
    const toeDir = kickBack > 0.35 ? -1 : 1;
    for (let i = -1; i <= 1; i++) {
      addOval(surface, at(L.foot, footAxes, i * 1.95, 1.5, (0.4 - 0.6 * kickBack) + toeDir * (3.7 - Math.abs(i) * 0.7)),
        footAxes, 1.32, 1.4, 2.4, PAW);
    }
  }

  // Cute sunflower seed held between both pink hands when nibbling / eating
  if (p.fx.seed > 0.05) {
    const mid = lerp3(j.leftHand, j.rightHand, 0.5);
    const seedPos = at(mid, a.root, 0, 1.8, 3.2);
    const seedAxes = turnAxes(a.head, 0, 0.18, 0.08);
    addOval(surface, seedPos, seedAxes, 4.1, 5.9, 2.8, SEED_DARK);
    addOval(surface, at(seedPos, seedAxes, 0, 0, 0.65), seedAxes, 1.7, 5.2, 2.6, SEED_LIGHT);
  }

  rig.hat = {
    origin: at(j.head, a.head, 0, 1.0, -0.5),
    axes: a.head,
    width: 19.5,
    brimPitch: -0.16,
    brimRise: 0.5,
    brimForward: 0.5,
    strawRoll: 0.12
  };
  rig.collar = {
    origin: at(j.chest, a.chest, 0, 5.0 - 1.5 * horiz, 4.0),
    axes: a.chest,
    solids
  };
}

function material(palette, variant = 0) {
  const [c0, c1, c2, c3] = palette;
  const silver = variant === 1;
  const grey = variant === 2;
  const earOuterCol = silver ? c2 : grey ? blend32(c0, packRGBA(72, 72, 72), 0.30) : blend32(c1, c3, 0.28);
  const blushCol = (silver || grey) ? blend32(c3, c2, 0.22) : c2;
  const mouthPink = blend32(c3, packRGBA(215, 95, 105), 0.45);

  const sameLimb = (id, nb) => ((id === ARM || id === LEG) && nb === PAW) || (id === PAW && (nb === ARM || nb === LEG));
  const sameEar = (id, nb) => (id === EAR_OUT && nb === EAR_IN) || (id === EAR_IN && nb === EAR_OUT);

  return {
    castsCrease: id => id === ARM || id === LEG || id === PAW || id === EAR_OUT || id === TAIL || id === SEED_DARK,
    samePlushGroup: (id, nb) => id === nb || (id <= HEAD && nb <= HEAD) || sameLimb(id, nb) || sameEar(id, nb),
    creaseWeight: (id, nb, dz) => (sameLimb(id, nb) || sameEar(id, nb)) ? 0 : 0.72 * smoothstep(2.6, 8.2, dz),
    prepare(rig) {
      const {head, body} = rig.joints;
      const ha = rig.axes.head, ba = rig.axes.body;
      const planes = rig.pose.face.blink < 0.9 ? eyePlanes(rig) : null;
      const open = rig.pose.face.open || 0;
      const blushAmt = rig.pose.face.blush ?? 0.45;

      return (id, x, y, z, light, rim) => {
        if (id === EYE) {
          if (!planes) return COL_EYE;
          const side = (x-head.x)*ha.side.x + (y-head.y)*ha.side.y + (z-head.z)*ha.side.z;
          const i = side >= 0 ? 0 : 8;
          const u = planes[i]*x + planes[i+1]*y + planes[i+2]*z + planes[i+3];
          const v = planes[i+4]*x + planes[i+5]*y + planes[i+6]*z + planes[i+7];
          return matteEye(u,v);
        }
        if (id === NOSE || id === PAW || id === EAR_IN) return velvet32(c3, light, rim);
        if (id === EAR_OUT) return velvet32(earOuterCol, light, rim);
        if (id === SEED_DARK) return velvet32(seedShell, light, rim);
        if (id === SEED_LIGHT) return velvet32(seedStripe, light, rim);
        if (id === TAIL || id === ARM || id === LEG) return velvet32(silver ? c0 : c1, light, rim);

        let color = c0;
        const dx = x - head.x, dy = y - head.y, dz = z - head.z;
        const u = Math.abs(dx * ha.side.x + dy * ha.side.y + dz * ha.side.z);
        const v = dx * ha.up.x + dy * ha.up.y + dz * ha.up.z;
        const w = dx * ha.nose.x + dy * ha.nose.y + dz * ha.nose.z;

        if (id === BODY) {
          const bx = x - body.x, by = y - body.y, bz = z - body.z;
          const bu = Math.abs(bx * ba.side.x + by * ba.side.y + bz * ba.side.z);
          const bv = bx * ba.up.x + by * ba.up.y + bz * ba.up.z;
          const bw = bx * ba.nose.x + by * ba.nose.y + bz * ba.nose.z;
          if (!silver) {
            const bellyFront = smoothstep(-2.5, 5.5, bw) * smoothstep(20.5, 11.0, bu);
            const lowerWhite = smoothstep(5.5, -5.5, bv);
            const capeMask = Math.max(bellyFront, lowerWhite * smoothstep(-10.0, 2.0, bw));
            color = blend32(c0, c1, capeMask);
          } else {
            const dorsal = smoothstep(4.8, 1.5, bu) * smoothstep(2.0, -6.5, bw) * smoothstep(-16.0, -4.5, bv);
            color = blend32(c0, c1, dorsal * 0.86);
          }
        } else if (id === HEAD) {
          if (grey) {
            const muzzle = smoothstep(8.5, 14.5, w) * smoothstep(2.5, -3.0, v) * smoothstep(13.0, 6.5, u);
            const blazeW = 4.6 * smoothstep(11.0, 1.0, v) + 1.4;
            const blaze = smoothstep(blazeW + 1.8, Math.max(0.5, blazeW - 1.6), u) * smoothstep(9.0, 14.0, w)
              * smoothstep(-2.0, 1.5, v) * smoothstep(12.5, 7.5, v);
            const chin = smoothstep(-4.5, -10.5, v) * smoothstep(-2.0, 6.0, w);
            color = blend32(c0, c2, Math.max(muzzle, blaze, chin));
          } else if (!silver) {
            const muzzle = smoothstep(10.5, 16.0, w) * smoothstep(1.2, -3.8, v) * smoothstep(11.5, 5.5, u);
            const chin = smoothstep(-5.0, -10.5, v) * smoothstep(-2.0, 6.0, w);
            color = blend32(c0, c1, Math.max(muzzle, chin));
          } else {
            const stripeW = w < 0 ? 4.2 : 4.0 * smoothstep(-1.0, 12.0, v);
            const frontCrown = smoothstep(1.5, 9.0, v) * smoothstep(14.0, 5.0, w);
            const backNape = smoothstep(2.0, -5.0, w) * smoothstep(-14.0, -4.0, v);
            const crownStripe = smoothstep(stripeW + 1.8, Math.max(0.4, stripeW - 1.2), u) * Math.max(frontCrown, backNape);
            color = blend32(c0, c1, crownStripe * 0.86);
          }

          if (w > 4.0 && blushAmt > 0.02) {
            const cheek = ((u - 11.4) / 3.8) ** 2 + ((v + 1.8) / 2.6) ** 2;
            color = blend32(color, blushCol, 0.58 * blushAmt * smoothstep(1.15, 0.15, cheek));
          }

          if (w > 14.5) {
            const mCenterV = -4.2;
            const arch = mCenterV - 0.36 * u + 0.075 * u * u;
            const stem = smoothstep(0.95, 0.25, u) * smoothstep(-2.0, -2.8, v) * smoothstep(-4.8, -3.9, v);
            const lipDist = Math.abs(v - arch);
            const lipMask = smoothstep(0.95, 0.25, lipDist) * smoothstep(4.6, 3.2, u);
            const mouthLine = Math.max(stem, lipMask);
            color = blend32(color, dark, mouthLine);
            if (open > 0.05) {
              const cavity = ((u / (2.4 * open + 0.5)) ** 2 + ((v - (mCenterV - 1.1)) / (2.2 * open + 0.4)) ** 2);
              color = blend32(color, mouthPink, smoothstep(1.1, 0.25, cavity) * smoothstep(0.05, 0.25, open));
            }
          }
        }
        return velvet32(color, light, rim);
      };
    }
  };
}

function shadow(ctx, rig, p) {
  const air = smoothstep(0, 50, p.root.y);
  const horiz = rig.horiz || 0;
  drawSoftGroundShadow(ctx, 0, 1, 22 + 5 * horiz - air * 7, 9 - air * 3, 0.42 - 0.28 * air);
}

export function createSkin(colors, id = 'goldenHamster') {
  const palette = coatPalette(id, colors);
  const variant = HAMSTER_COAT_IDS[id] ?? 0;
  return {
    build,
    material: material(palette, variant),
    shadow,
    gpuSpec: {kind: 'hamster', variant, palette, eyePlanes},
    effects(ctx, rig, p) {
      drawSleepEffect(ctx, rig.joints.head, p.fx.zzz, p.fx.phase, '#64504c');
      drawPetCall(ctx, rig.joints.head, p.fx.squeak, '吱～');
    }
  };
}
