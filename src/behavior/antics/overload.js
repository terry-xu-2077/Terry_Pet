import {clamp, mix, smoothstep} from '../../engine/math.js';
import {antics} from './journal.js';

// Count only the time spent actually keeping up at the keyboard. The native
// cadence is a rolling count over one second, never the keys themselves.
export function createTypingLoad(journal) {
  let fatigue = 0, tried = false, ticket, elapsed = 0;
  function reset() {
    ticket?.cancel();
    ticket = null;
    elapsed = fatigue = 0;
    tried = false;
  }
  function advance(dt,active,rate,endurance,pet) {
    if (ticket) {
      if (!active) { reset(); return null; }
      elapsed += dt;
      if (elapsed >= antics.typingOverload.duration) {
        ticket.complete();
        ticket = null;
        fatigue = 0.32;
        return null;
      }
      return elapsed;
    }
    const stamina = Number.isFinite(endurance) ? clamp(endurance) : 0.5;
    const effort = active && rate >= 5 ? clamp(rate / 7,0.7,1.6) : 0;
    fatigue = clamp(fatigue + dt * (effort ? effort / mix(5,16,stamina) : -(0.24 + stamina*0.18)));
    if (fatigue <= 0.18) tried = false;
    if (fatigue < 1 || tried) return null;
    tried = true;
    ticket = journal.begin('typingOverload',[pet]);
    elapsed = 0;
    return ticket ? 0 : null;
  }
  return {advance,reset,get fatigue() { return fatigue; }};
}

export function tiredTyping(animal, pose, t) {
  if (t == null) return pose;
  const slump = smoothstep(0.60,0.96,t) * (1-smoothstep(1.77,2.41,t));
  const pant = Math.sin(t*12);
  const stress = smoothstep(0,0.17,t) * (1-smoothstep(1.7,2.3,t));
  const cat = Boolean(pose.eyes);
  const frog = animal.species === '青蛙';
  const duck = animal.species === '鸭';
  const rest = animal.sample(cat ? 'sit' : 'idle',t/3,pose.root.yaw);
  pose = animal.pose.lerp(pose,rest,slump);
  // The keyboard slides forward under the pet's weight.
  pose.fx.keyboardSlide = (cat ? 15 : 7)*slump;
  pose.fx.sweat = stress;
  pose.fx.sweatTime = t;
  pose.head.roll += 0.10 * Math.sin(24*t) * stress * (1-slump) + 0.21 * slump;
  pose.head.pitch += (frog ? 0.63 : 0.48) * slump;
  pose.head.y += stress*pant - (cat ? 36 : duck ? 15 : frog ? 3 : 21)*slump;
  pose.head.z += (cat ? 19 : duck ? 16 : frog ? 6 : 18) * slump;
  const torso = pose.chest ?? pose.body;
  torso.y -= (cat ? 18 : frog ? 5 : 9)*slump;
  torso.z += 6*slump;
  if ('pitch' in torso) torso.pitch += 0.25*slump;
  if (cat) {
    pose.eyes.open *= 1 - slump;
    pose.earL.pitch -= slump*0.45;
    pose.earR.pitch -= slump*0.45;
  } else pose.face.blink = Math.max(pose.face.blink,slump);
  for (const limb of [pose.leftHand,pose.rightHand,pose.legFL,pose.legFR]) {
    if (!limb) continue;
    limb.y = mix(limb.y,4,slump);
    limb.z = mix(limb.z,cat ? 22 : 30,slump);
  }
  return pose;
}
