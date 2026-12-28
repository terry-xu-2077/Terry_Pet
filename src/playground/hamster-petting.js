import {clamp, follow, mix, smoothstep, TAU} from '../engine/math.js';
import {inPetGrabArea, petGrabArea} from './pet-grab.js';

export function createHamsterPetting() {
  let charge = 0;
  let lean = 0;
  let reaction = -1;
  let elapsed = 0;
  let blend = 0;

  function advance(dt, actor, cursor, scale, allowed) {
    const area = petGrabArea(actor, scale, '仓鼠');
    const overHead = inPetGrabArea(cursor.x, cursor.y, area);
    const stroking = allowed && overHead && cursor.speed >= 15 && cursor.speed <= 520;
    charge = allowed ? clamp(charge + dt * (stroking ? 3.5 : overHead ? -0.85 : -2.4)) : 0;
    const enjoying = charge > 0.34;
    if (enjoying && blend === 0) {
      reaction = (reaction + 1) % 3;
      elapsed = 0;
    } else if (blend > 0) {
      elapsed += dt;
    }
    blend = clamp(blend + dt / 0.28 * (enjoying ? 1 : -1));
    lean = mix(lean, stroking ? clamp((cursor.x - area.x) / area.rx, -1, 1) : 0, follow(7, dt));
    return enjoying;
  }

  function apply(pose, time) {
    if (blend === 0) return;
    const ease = smoothstep(0, 1, blend);
    const sway = Math.sin(time * TAU * 2.0);
    // Melt slightly down into a cozy ball, squint happily, puff cheeks & blush!
    pose.root.squash = (pose.root.squash ?? 1) - 0.06 * ease;
    pose.pelvis.y -= 1.4 * ease;
    pose.chest.y -= 2.2 * ease;
    pose.head.y -= 2.4 * ease;
    pose.chest.roll += (lean * 0.14 + (reaction === 1 ? sway * 0.08 : 0)) * ease;
    pose.head.roll += (lean * 0.18 + (reaction === 0 ? 0.06 : 0)) * ease;
    pose.head.pitch -= (0.12 + 0.03 * sway) * ease;
    pose.face.blink = Math.max(pose.face.blink, ease * (reaction === 0 ? 0.94 : 0.78));
    pose.face.puff = Math.max(pose.face.puff, ease * (0.35 + (reaction === 1 ? 0.35 : 0.18) * (0.5 + 0.5 * sway)));
    pose.face.blush = Math.max(pose.face.blush ?? 0.45, 0.85 * ease);
    pose.face.earFold = Math.max(pose.face.earFold ?? 0, 0.30 * ease);
    if (reaction === 2) {
      const chirp = smoothstep(0.04, 0.16, elapsed) * (1 - smoothstep(0.30, 0.54, elapsed)) * ease;
      pose.face.open = Math.max(pose.face.open, chirp * 0.65);
      pose.fx.squeak = Math.max(pose.fx.squeak, chirp);
    }
  }

  return {advance, apply};
}
