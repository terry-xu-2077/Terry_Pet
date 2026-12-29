import {add3, clamp, lerp3, mix, V3} from '../../engine/math.js';
import {frogBodyScale} from '../body-scale.js';

export const ballReach = 68;

// Ball positions use screen coordinates, unlike the rig's unprojected feet.
export function aimTongue(pose, actor, ball, scale) {
  const t = pose.tongue;
  if (t?.extend && ball) {
    const modelScale = scale * frogBodyScale;
    t.x = (ball.x - actor.x) / modelScale;
    t.y = (ball.y - actor.y) / modelScale;
    t.aimed = 1;
  }
  return pose;
}

export function frogBite(rig) {
  const nose = rig.axes.head.nose;
  const point = add3(rig.joints.mouth, nose, 9);
  return {...point, y:point.y + 9, behind:nose.z < -0.1};
}

export function tongueTip(rig, mouth = rig.joints.mouth) {
  const {tongue:t, root} = rig.pose;
  const x = t.aimed ? t.x : Math.sin(root.yaw) * ballReach;
  const y = t.aimed ? t.y : Math.cos(root.yaw) * ballReach;
  const bite = frogBite(rig);
  const dx = mix(x, bite.x, t.grip) - mouth.x, dy = mix(y, bite.y, t.grip) - mouth.y;
  // Touch the near side of the ball. Keep the tip inside the raster even
  // on a miss or when the ball is already travelling away after contact.
  const length = Math.hypot(dx, dy);
  const travel = Math.min(104, Math.max(length * 0.46, length - mix(10, 6, t.grip)));
  const k = travel / Math.max(0.01, length);
  const end = V3(clamp(mouth.x + dx*k, -99, 99), clamp(mouth.y + dy*k, -126, 73),
    mouth.z + rig.axes.head.nose.z * travel * 0.62);
  return lerp3(mouth, end, t.extend);
}
