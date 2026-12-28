import {clamp, follow, mix, smoothstep, TAU} from '../engine/math.js';
import {inPetGrabArea, petGrabArea} from './pet-grab.js';

export function createDuckPetting() {
  let charge = 0;
  let lean = 0;
  let reaction = -1;
  let elapsed = 0;
  let blend = 0;

  function advance(dt, actor, cursor, scale, allowed) {
    const area = petGrabArea(actor, scale, '鸭');
    const overHead = inPetGrabArea(cursor.x, cursor.y, area);
    const stroking = allowed && overHead && cursor.speed >= 15 && cursor.speed <= 505;
    charge = allowed ? clamp(charge + dt * (stroking ? 3.7 : overHead ? -0.85 : -2.5)) : 0;
    const enjoying = charge > 0.34;
    if (enjoying && blend === 0) {
      reaction = (reaction + 1) % 3;
      elapsed = 0;
    } else if (blend > 0) {
      elapsed += dt;
    }
    blend = clamp(blend + dt / 0.30 * (enjoying ? 1 : -1));
    lean = mix(lean, stroking ? clamp((cursor.x - area.x) / area.rx, -1, 1) : 0, follow(7, dt));
    return enjoying;
  }

  function apply(pose, time) {
    if (blend === 0) return;
    const ease = smoothstep(0, 1, blend);
    const wag = Math.sin(time * TAU * 2.2);
    pose.head.roll += (lean * 0.23 + (reaction === 0 ? 0.08 : 0)) * ease;
    pose.head.pitch -= (0.20 + 0.035 * wag) * ease;
    pose.head.y += 2.2 * ease;
    pose.body.y -= 1.8 * ease;
    pose.face.blink = Math.max(pose.face.blink, ease * (reaction === 0 ? 0.93 : 0.50));
    pose.tail.yaw += wag * (reaction === 1 ? 0.24 : 0.10) * ease;
    const wing = reaction === 1 ? (0.32 + 0.16 * wag) * ease : 0.12 * ease;
    pose.leftWing.roll += wing;
    pose.rightWing.roll -= wing;
    if (reaction === 2) {
      const chirp = smoothstep(0.02, 0.15, elapsed) * (1 - smoothstep(0.29, 0.53, elapsed)) * ease;
      pose.face.open = Math.max(pose.face.open, chirp * 0.58);
      pose.fx.quack = Math.max(pose.fx.quack, chirp);
    }
  }

  return {advance, apply};
}
