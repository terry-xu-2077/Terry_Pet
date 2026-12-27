import { softKnee } from '../../engine/skeleton.js';
import {
  clamp, mix, smoothstep, ramp, V3, add3, sub3, mul3, dot3, len3, nrm3, lerp3, cross3,
  reject3, CAM_AXES, makeAxes, xfAxes, xfAxesXYZ, invAxes, turnAxes
} from '../../engine/math.js';
const {sin, cos, sqrt, abs, min, max, PI, hypot} = Math;

export const TAIL_BONES = 6;
export const TAIL_SEGS  = 28; // Render/material samples along the Catmull-Rom tail spline
const TAIL_LEN          = 48.0;

export const limbs = [
  {name: 'legFL', front: true, sign: 1}, {name: 'legFR', front: true, sign: -1},
  {name: 'legBL', front: false, sign: 1}, {name: 'legBR', front: false, sign: -1}
];

export const felineSkeleton = {
  constrain: constrainCat,
  bones: [
    {id: 'pelvis', parent: 'root', point: r => r.pelvis},
    {id: 'spine', parent: 'pelvis', point: r => r.spine},
    {id: 'chest', parent: 'spine', point: r => r.chest},
    {id: 'neck', parent: 'chest', point: r => r.neck},
    {id: 'head', parent: 'neck', point: r => r.head, frame: r => r.faceAxes},
    ...['earL', 'earR'].map(id => ({id, parent: 'head', point: r => r[id].tip, color: '#d96b38'})),
    ...limbs.flatMap(({name, front}) => [
      {id: name, parent: front ? 'chest' : 'pelvis', point: r => r.legs[name].hip},
      {id: name + 'Knee', parent: name, point: r => r.legs[name].knee},
      {id: name + 'Paw', parent: name + 'Knee', point: r => r.legs[name].paw},
      {id: name + 'Toe', parent: name + 'Paw', point: r => r.legs[name].foot, frame: r => r.pawAxes[r.legs[name].idx]},
      {id: name + 'Floor', parent: name + 'Paw', point: r => r.legs[name].floor, contact: name, markerOnly: true}
    ]),
    ...Array.from({length: TAIL_BONES + 1}, (_, i) => ({
      id: 'tail' + i, parent: i ? 'tail' + (i - 1) : 'pelvis', point: r => r.tail[i],
      color: '#9b59b6', markerOnly: i === 0
    }))
  ]
};

function constrainCat(pose, {rt, squish, wide, piv, bodyAxes, center0, place0}) {
  let hips = place0(pose.pelvis);
  let chest = place0(pose.chest);
  const rolled = ramp(abs(rt.roll), 0.45, 1.45);
  const floorMin = 8.5 + 5.0 * rolled;
  const minH = min(dot3(hips, CAM_AXES.up), dot3(chest, CAM_AXES.up));
  const lift = max(0, floorMin + rt.y - minH);
  const liftVec = mul3(CAM_AXES.up, lift);
  const center = add3(center0, liftVec);
  hips = add3(hips, liftVec);
  chest = add3(chest, liftVec);
  const place = q => add3(center, xfAxesXYZ(bodyAxes, q.x * wide, (q.y - piv) * squish, q.z * wide));

  const dSpan = sub3(pose.chest, pose.pelvis);
  const spanLen = max(1, len3(dSpan));
  const forward = nrm3(dSpan, V3(0, 0, 1));
  const stand = ramp(forward.y, 0.08, 0.84);
  const flat = nrm3(V3(dSpan.x, 0, max(dSpan.z, 9 + 5 * stand)), V3(0, 0, 1));
  const across = cross3(V3(0, 1, 0), flat);
  const back = nrm3(cross3(forward, across), V3(0, 1, 0));

  const arch = mix(clamp(1.5 + 0.16 * (27 - spanLen), -0.8, 3.8), -2.4, rolled);
  const spineLocal = add3(lerp3(pose.pelvis, pose.chest, 0.5), back, arch);
  const spine = place(spineLocal);

  // Head axes & big plush onigiri/mochi head placement
  const hd = pose.head;
  const faceAxes = turnAxes(bodyAxes, hd.yaw, hd.pitch, -hd.roll);
  const headSize = 1.06;
  let head = place(lerp3(pose.chest, V3(hd.x, hd.y, hd.z), 0.86));
  const headAlt = dot3(head, CAM_AXES.up) - rt.y;
  const rSide = dot3(faceAxes.side, CAM_AXES.up) * 23.0;
  const rNose = dot3(faceAxes.nose, CAM_AXES.up) * 18.6;
  const rUp   = dot3(faceAxes.up,   CAM_AXES.up) * 17.6;
  const headBottom = hypot(rSide, rNose, rUp) * headSize * 0.90;
  if (headAlt < headBottom) {
    head = add3(head, CAM_AXES.up, headBottom - headAlt);
  }

  const legs = {};
  const mounts = [], knees = [], paws = [], pawCenters = [], pawAxes = [], curls = [], footTargets = [];

  for (const [idx, {name, front: isFront, sign}] of limbs.entries()) {
    const targetFoot = pose[name];
    const twist = isFront ? (pose.chest.roll || 0) : (pose.pelvis.roll || 0);
    const widthL = sign * (isFront ? 8.2 : 8.8 + 1.8 * stand);
    const dropL  = isFront ? 4.4 + 0.8 * stand : 4.2 - 3.4 * stand;
    const baseJ  = isFront ? pose.chest : pose.pelvis;
    const jointL = add3(
      add3(
        add3(baseJ, flat, isFront ? 1.5 + 8.5 * stand : -2.4 + 3.0 * stand),
        across, widthL * cos(twist) + dropL * sin(twist)
      ),
      V3(0, 1, 0), widthL * sin(twist) - dropL * cos(twist)
    );
    const ankleL = V3(targetFoot.x, targetFoot.y + 4.2, targetFoot.z);
    const ray = sub3(ankleL, jointL);
    const axis = nrm3(ray, V3(0, -1, 0));
    const fullSpan = isFront ? 17.2 : 17.8;
    const horiz = dot3(axis, across);
    const bend = add3(
      add3(mul3(flat, isFront ? -1 : mix(-0.65, 0.35, rolled)), across, sign * (0.26 + 0.22 * rolled)),
      V3(0, 1, 0), (isFront ? -1 : 1) * 0.65 * horiz * horiz
    );
    const mountP = place(jointL);
    const kneeP = place(softKnee(jointL, ankleL, bend, mul3(across, sign), fullSpan, isFront ? 2.5 : 1.7));
    const pawP   = place(ankleL);

    const curl = clamp(targetFoot.curl || 0, 0, 1);
    const ahead = xfAxes(bodyAxes, cross3(across, V3(0, 1, 0)));
    const swingAir = ramp(targetFoot.y, 2.0, 12.0);
    const softDroop = nrm3(add3(ahead, bodyAxes.up, -0.56), ahead);
    const deepTuck  = nrm3(add3(mul3(bodyAxes.up, -1), ahead, 0.24), ahead);
    let dir = nrm3(lerp3(ahead, softDroop, clamp(curl * 1.10 + swingAir * 0.20, 0, 0.82)), ahead);
    if (curl > 0.48) {
      dir = nrm3(lerp3(dir, deepTuck, ramp(curl, 0.48, 0.95) * 0.76), dir);
    }
    const px = nrm3(cross3(bodyAxes.up, dir), bodyAxes.side);
    const py = nrm3(cross3(dir, px), bodyAxes.up);
    const pCenter = add3(add3(pawP, dir, 1.5), bodyAxes.up, -0.2);
    const pFrame = makeAxes(px, py, dir);

    mounts[idx] = mountP;
    knees[idx] = kneeP;
    paws[idx] = pawP;
    pawCenters[idx] = pCenter;
    pawAxes[idx] = pFrame;
    curls[idx] = curl;
    footTargets[idx] = targetFoot;

    legs[name] = {
      name, idx, side: sign, isFront,
      hip: mountP, knee: kneeP, paw: pawP, foot: pCenter,
      floor: place(V3(targetFoot.x, targetFoot.y, targetFoot.z))
    };
  }

  // Parallel-transported 3D tail with smooth floor gliding (zero kinking!)
  const tl = pose.tail;
  const heading = -(tl.side || 0);
  const rise = tl.lift || 0;
  const steady = tl.steady || 0;
  const tailFlat = nrm3(lerp3(flat, V3(0, 0, 1), steady));
  const tailRear = mul3(tailFlat, -1);
  const tailAcross = cross3(V3(0, 1, 0), tailFlat);
  const tailForward = nrm3(lerp3(forward, V3(0, 0.56, 0.83), steady));
  const tailBack = nrm3(cross3(tailForward, tailAcross));
  const tailStand = mix(stand, 0.56, steady);
  const course = add3(mul3(tailAcross, sin(heading)), tailFlat, -cos(heading));
  let right = add3(mul3(tailAcross, cos(heading)), tailFlat, sin(heading));
  let aim = add3(mul3(course, cos(rise)), V3(0, 1, 0), sin(rise));
  let up = add3(mul3(V3(0, 1, 0), cos(rise)), course, -sin(rise));
  const tailRootL = add3(
    add3(add3(pose.pelvis, tailFlat, -(2.5 + 6.5 * tailStand)), tailForward, -(8.5 + tailStand)),
    tailBack, 2.5 * (1 - tailStand)
  );
  let pt = place(tailRootL);
  const groundW = clamp(tl.ground == null ? 1 : tl.ground, 0, 1);
  const floor0 = 3.2 + rt.y;
  const alt0 = dot3(pt, CAM_AXES.up);
  if (groundW > 0 && alt0 < floor0) {
    pt = add3(pt, CAM_AXES.up, groundW * (floor0 - alt0));
  }
  const tailPts = [pt];
  const subPerBone = 4;
  const totalSteps = TAIL_BONES * subPerBone;
  const step = TAIL_LEN / totalSteps;
  const flexUp = tl.flexUp;
  const flexSide = tl.flexSide;
  let flatMotion = nrm3(reject3(xfAxes(bodyAxes, aim), CAM_AXES.up), mul3(bodyAxes.nose, -1));

  for (let b = 0; b < TAIL_BONES; b++) {
    const bFlexUp = flexUp ? (flexUp[b] || 0) : 0;
    const bFlexSide = flexSide ? (flexSide[b] || 0) : 0;
    for (let s = 0; s < subPerBone; s++) {
      const j = b * subPerBone + s + 1;
      const u = (j - 0.5) / totalSteps;
      // S-curve support: lower half bends upward (+tipUp), upper tip inflects outward (-sHook) to form a true S-silhouette!
      const riseAt   = tl.riseAt == null ? 0.10 : tl.riseAt;
      const riseBell = sin(PI * clamp((u - riseAt) / max(0.2, 0.86 - riseAt), 0, 1));
      const hookOut  = smoothstep(mix(0.56, 0.80, riseAt), 0.98, u);
      const sPitch   = (tl.tipUp || 0) * riseBell * 1.65 - (tl.sHook || 0) * hookOut * 2.15;
      const upRate   = ((tl.curlUp || 0) + sPitch) / totalSteps + bFlexUp / subPerBone;
      const waveTurn = (-(tl.curlSide || 0) + 3.4 * (tl.wave || 0) * cos((tl.phase || 0) - u * 3.6)) / totalSteps + bFlexSide / subPerBone;
      let next = nrm3(add3(add3(aim, up, upRate), right, waveTurn), aim);
      let direction = nrm3(lerp3(aim, next, 1.45), aim);
      if (tl.rearward > 0) {
        const rear = dot3(direction, tailRear);
        const limit = mix(-1, 0.28, tl.rearward);
        if (rear < limit) {
          const side = nrm3(reject3(direction, tailRear), right);
          direction = add3(mul3(side, sqrt(1 - limit * limit)), tailRear, limit);
          next = direction;
        }
      }
      let move = xfAxes(bodyAxes, direction);
      const vUp = dot3(move, CAM_AXES.up);
      const curH = dot3(pt, CAM_AXES.up);
      const minY = rt.y + mix(3.1, 3.5, u);
      let hitFloor = false;
      if (groundW > 0 && curH + vUp * step < minY) {
        hitFloor = true;
        const dy = clamp((minY - curH) / step, -1, 1);
        let plane = nrm3(reject3(move, CAM_AXES.up), flatMotion);
        if (dot3(plane, flatMotion) < 0) plane = flatMotion;
        const glided = add3(mul3(plane, sqrt(max(0, 1 - dy * dy))), CAM_AXES.up, dy);
        move = nrm3(lerp3(move, glided, groundW), move);
        next = nrm3(invAxes(bodyAxes, move), aim);
      }
      flatMotion = nrm3(reject3(move, CAM_AXES.up), flatMotion);
      pt = add3(pt, move, step);
      if (hitFloor) {
        // Eliminate spherical holonomy roll on floor-resting tails so they curl flat along the ground without hooking up!
        const flatRight = nrm3(cross3(next, V3(0, 1, 0)), right);
        right = nrm3(lerp3(nrm3(reject3(right, next), right), flatRight, groundW), right);
      } else {
        right = nrm3(reject3(right, next), right);
      }
      up = nrm3(cross3(right, next), up);
      aim = next;
    }
    tailPts.push(pt);
  }

  // Ear tip positions for optional skeleton debug overlay
  const earTip = sign => {
    const ep = sign > 0 ? pose.earL : pose.earR;
    const fold = ep.pitch || 0, sp = ep.splay || 0;
    const eAx = turnAxes(faceAxes, 0, fold, -sp * sign);
    return add3(head, xfAxesXYZ(eAx, sign * 13.8 * headSize, 27.5 * headSize, -0.8 * headSize));
  };

  return {
    pose, center, hips, chest, spine, head,
    pelvis: hips, neck: lerp3(chest, head, 0.45),
    bodyAxes, faceAxes, forward, across, back,
    spanLen, stand, rolled, headSize,
    mounts, knees, paws, pawCenters, pawAxes, curls, footTargets,
    legs, tail: tailPts,
    earL: {tip: earTip(1)}, earR: {tip: earTip(-1)}
  };
}
