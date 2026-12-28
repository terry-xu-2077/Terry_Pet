import {clamp, wrapAngle} from '../engine/math.js';

export function createYarnCue() {
  let id = 0;
  let cue;
  let expires = 0;

  function emit(now, speed, striker = null) {
    cue = {id: ++id, speed, striker};
    expires = now + 2;
  }

  function read(now) {
    return now < expires ? cue : null;
  }

  return {emit, read};
}

export function visibleYarnCue(cue, actor, toy, scale, nearby, slot) {
  if (!cue || !nearby || cue.striker === slot) return null;
  const dx = toy.x - actor.x, dy = toy.y - actor.y;
  const angle = Math.abs(wrapAngle(Math.atan2(dx, dy) - actor.yaw));
  return angle <= (Math.hypot(dx, dy) < 80 * scale ? 2.1 : 1.65) ? cue : null;
}

export function createYarnInterest(random = Math.random) {
  let value = 0;
  let engaged = false;
  let restBeforeRecovery = 0;
  let lastSpeed = 0;
  let noticedCue = 0;

  function recoverAfterSleep(drive) {
    restBeforeRecovery = 0;
    if (random() < 0.55 + 0.35 * drive) {
      value = 1;
      engaged = true;
    }
  }

  function advance(dt, speed, threshold, drive = 0.5, {decay = 0.10, playing = false, seed = false, canRecover = false, approaching = false, cue = null, playful = drive} = {}) {
    const wasEngaged = engaged;
    restBeforeRecovery = Math.max(0, restBeforeRecovery - dt);
    const rebuilding = canRecover && speed === 0 && !engaged;
    if (seed) value = Math.max(value, 0.64 + 0.26 * drive);
    if (cue && cue.id !== noticedCue) {
      noticedCue = cue.id;
      const thrown = cue.striker == null;
      if (thrown || (!engaged && restBeforeRecovery === 0)) {
        const energy = clamp(cue.speed / 440);
        const interest = thrown
          ? threshold + 0.18 + 0.28 * playful + 0.16 * drive + 0.16 * energy
          : threshold + 0.08 + 0.16 * playful + 0.12 * drive + 0.08 * energy;
        value = Math.max(value, clamp(thrown && energy > 0.12 ? Math.max(0.76, interest) : interest));
        engaged = true;
      }
    }
    const accelerating = speed > lastSpeed * 1.002 + 0.01;
    lastSpeed = speed;
    if (speed > 0 && !playing && accelerating) {
      // A ball that is speeding up only gives a small lift in interest.
      const gain = (0.05 + Math.min(0.5, speed / 400)) * (0.52 + 0.96 * drive);
      value = Math.min(1, value + gain * dt);
    } else if (speed > 0 && !playing) {
      // Slowing ball: interest fades gently with the ball's speed.
      value = Math.max(0, value - decay * dt * (approaching ? 0.10 : 0.30));
    } else if (rebuilding && restBeforeRecovery === 0) {
      value = Math.min(1, value + (0.030 + 0.039 * drive) * dt);
    } else if (!rebuilding && !approaching) {
      value = Math.max(0, value - decay * dt * (playing ? 0.16 : 0.55));
    }
    const start = speed > 0 ? threshold : Math.max(threshold, 0.49 + 0.10 * drive);
    // At half interest or more the pet always keeps going for the toy.
    engaged = value >= 0.5 || (engaged ? value > threshold * 0.55 : value >= start);
    // When a pet initiates autonomous play on its own, launch with full excitement.
    if (rebuilding && !wasEngaged && engaged) value = 1;
    const expired = wasEngaged && !engaged;
    if (expired) restBeforeRecovery = 6 + 10 * (1 - drive) + 4 * random();
    return {engaged, gained: !wasEngaged && engaged, expired};
  }

  return {advance, recoverAfterSleep, get value() { return value; }};
}
