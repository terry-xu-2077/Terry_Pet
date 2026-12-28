import {clamp, follow, mix, smoothstep, TAU} from '../engine/math.js';
import {inPetGrabArea, petGrabArea} from './pet-grab.js';

export function createFrogPetting() {
  let charge = 0;
  let lean = 0;
  let reaction = -1;
  let elapsed = 0;
  let blend = 0;

  function advance(dt, actor, cursor, scale, allowed) {
    const area = petGrabArea(actor, scale, '青蛙');
    const overHead = inPetGrabArea(cursor.x, cursor.y, area);
    const stroking = allowed && overHead && cursor.speed >= 15 && cursor.speed <= 505;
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
    const sway = Math.sin(time * TAU * 1.9);
    const flutter = 0.5 + 0.5 * Math.sin(time * TAU * 4.4);
    // Squish comfortably down, lean into the petting hand, squint happily, and puff the throat.
    pose.body.y -= 2.3 * ease;
    pose.body.roll += (lean * 0.14 + (reaction === 1 ? sway * 0.08 : 0)) * ease;
    pose.head.roll += (lean * 0.20 + (reaction === 0 ? 0.06 : 0)) * ease;
    pose.head.pitch -= (0.14 + 0.03 * sway) * ease;
    pose.head.y += 1.4 * ease;
    pose.face.blink = Math.max(pose.face.blink, ease * (reaction === 0 ? 0.94 : 0.72));
    pose.face.puff = Math.max(pose.face.puff, ease * (0.28 + (reaction === 1 ? 0.42 : 0.20) * flutter));
    if (reaction === 2) {
      const chirp = smoothstep(0.04, 0.18, elapsed) * (1 - smoothstep(0.32, 0.58, elapsed)) * ease;
      pose.face.open = Math.max(pose.face.open, chirp * 0.55);
      pose.face.puff = Math.max(pose.face.puff, chirp * 0.85);
      pose.fx.croak = Math.max(pose.fx.croak, chirp);
    }
  }

  return {advance, apply};
}
