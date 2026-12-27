import {clamp, mix} from './math.js';

export const ballReactionDelay = agility => Number.isFinite(agility) ? mix(0.28, 0.055, clamp(agility)) : 0;

export const ballAimSpreadFactor = agility => Number.isFinite(agility) ? mix(1.4, 0.48, clamp(agility)) : 1;

export function ballIsApproaching(pet, ball, scale) {
  return Math.hypot(ball.vx, ball.vy) > 38 * scale &&
    (pet.x - ball.x) * ball.vx + (pet.y - ball.y) * ball.vy > 0;
}

export function advanceRunFatigue(state, dt, running, endurance) {
  if (!Number.isFinite(endurance)) {
    state.runFatigue = 0;
    state.runTired = false;
    return;
  }
  const runSeconds = mix(3.2, 12, clamp(endurance));
  state.runFatigue = clamp(state.runFatigue + dt * (running ? 1 / runSeconds : -0.19));
  state.runTired = state.runTired ? state.runFatigue > 0.42 : state.runFatigue >= 1;
}
