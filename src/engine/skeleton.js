import {
  clamp, smoothstep, V3, add3, sub3, len3, nrm3, lerp3, reject3, CAM_AXES, xfAxes,
  xfAxesXYZ, turnAxes
} from './math.js';
const {sqrt} = Math;

// Model axes: +Y up, +Z forward. Joint positions are projected only once.
function rootFrame(rt) {
  const squish = clamp(rt.squash == null ? 1 : rt.squash, 0.70, 1.32);
  const wide = 1 / sqrt(squish);
  const piv = rt.pivotY || 0;

  // Note: pose.root.yaw=0 faces +Z (viewer/down), yaw=+90deg faces right (+X).
  // In CAM_AXES.Turn, positive yaw turns +nose toward +side (+X), matching our convention!
  const bodyAxes = turnAxes(CAM_AXES, rt.yaw, -rt.pitch, -rt.roll);
  const center0 = xfAxes(CAM_AXES, V3(rt.x, rt.y + piv, rt.z));
  const place0 = q => add3(center0, xfAxesXYZ(bodyAxes, q.x * wide, (q.y - piv) * squish, q.z * wide));
  return {rt, squish, wide, piv, bodyAxes, center0, place0};
}

// Continuous two-segment bend for extensible limbs, even at full reach.
export function softKnee(start, end, pole, fallback, span, amount) {
  const ray = sub3(end, start);
  const axis = nrm3(ray, V3(0, -1, 0));
  const slack = clamp((span - len3(ray)) / span);
  const bend = nrm3(reject3(pole, axis), fallback);
  return add3(lerp3(start, end, 0.5), bend, amount * smoothstep(0, 0.85, slack));
}

// Fixed-length two-link chain with a pole that defines the bend plane.
export function jointBetween(start,end,pole,upper,lower) {
  const ray=sub3(end,start);
  const axis=nrm3(ray,CAM_AXES.up);
  const reach=clamp(len3(ray),Math.abs(upper-lower)+.01,upper+lower-.01);
  const along=(upper*upper-lower*lower+reach*reach)/(2*reach);
  const perpendicular=nrm3(reject3(pole,axis),CAM_AXES.side);
  return {
    bend:add3(add3(start,axis,along),perpendicular,sqrt(Math.max(0,upper*upper-along*along))),
    end:add3(start,axis,reach)
  };
}

// Ordered parent-local transforms. A constraint may supply a projected point or
// frame for any joint; ordinary descendants still inherit its transform.
export function compileSkeleton({bones, constrain, channels}, rest) {
  if (!rest.root) throw Error('Missing root channel');
  const localRest = channels ? channels(rest) : rest;
  const seen = new Set(['root']);
  const contacts = new Set();
  for (const {id, parent, channel, contact, limits} of bones) {
    if (!id || seen.has(id) || !seen.has(parent)) throw Error('Invalid joint or parent: ' + id);
    if (channel && !Object.hasOwn(localRest, channel)) throw Error('Unknown pose channel: ' + channel);
    if (contact) {
      const target = rest[contact];
      if (!target || contacts.has(contact) || ![target.x, target.y, target.z].every(Number.isFinite)) {
        throw Error('Invalid foot target: ' + contact);
      }
      contacts.add(contact);
    }
    if (limits) {
      for (const [field, [lo, hi]] of Object.entries(limits)) {
        if (!Number.isFinite(localRest[channel]?.[field]) || !Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi) {
          throw Error('Invalid joint limit: ' + id + '.' + field);
        }
      }
    }
    seen.add(id);
  }

  function angle(local, key, limits) {
    const value = local[key] ?? 0;
    const range = limits?.[key];
    return range ? clamp(value, range[0], range[1]) : value;
  }

  return pose => {
    const root = rootFrame(pose.root);
    const locals = channels ? channels(pose) : pose;
    const rig = constrain?.(locals, root) ?? {};
    if (channels) rig.channels = locals;
    const joints = Object.create(null), axes = Object.create(null);
    joints.root = rig.center ?? root.place0(V3());
    axes.root = root.bodyAxes;
    for (const bone of bones) {
      const {id, parent, channel, offset, point, frame, limits} = bone;
      const local = channel && locals[channel];
      const base = axes[parent];
      if (point) {
        joints[id] = point(rig, joints, axes);
      } else {
        const delta = xfAxesXYZ(base,
          (offset?.x ?? 0) + (local?.x ?? 0),
          (offset?.y ?? 0) + (local?.y ?? 0),
          (offset?.z ?? 0) + (local?.z ?? 0));
        joints[id] = add3(joints[parent], delta);
      }
      axes[id] = frame ? frame(rig) : local
        ? turnAxes(base, angle(local, 'yaw', limits), angle(local, 'pitch', limits), angle(local, 'roll', limits))
        : base;
    }
    return Object.assign(rig, {pose, joints, axes, bones});
  };
}
