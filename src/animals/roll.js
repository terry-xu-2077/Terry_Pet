import {TAU,smoothstep,mix,wrapAngle} from '../engine/math.js';

// Fold before the first quarter-turn, open after the feet come back under
// the body. Use the same travel curve as the ground displacement.
export const rollTravel=q=>smoothstep(.06,.96,q);
export const isThrowing = actor => Boolean(actor.throwRoll &&
  (!actor.throwRoll.clip || actor.throwRoll.clip === actor.clip));

export const landingRollElapsed = (actor, dt) => actor.throwRoll?.clip === actor.clip ? 2 * dt : dt;

export function armLandingRoll(actor, fling) {
  actor.throwRoll = fling ? {yaw:Math.atan2(fling.vx, fling.vy),clip:null} : null;
  if (fling) actor.lift = Math.max(8, actor.lift);
}

export function landWithRoll(actor, selectMode) {
  if (!actor.throwRoll) return;
  const yaw = actor.throwRoll.yaw;
  const backwards = Math.abs(wrapAngle(yaw - actor.yaw)) > Math.PI / 2;
  actor.yaw = backwards ? wrapAngle(yaw + Math.PI) : yaw;
  actor.turnRate = 0;
  const clip = backwards ? 'roll' : 'rollForward';
  actor.throwRoll.clip = clip;
  selectMode(clip);
}
export function rollFrame(root,q,direction,radius) {
  const tuck=smoothstep(0,.2,q)*(1-smoothstep(.8,1,q));
  const turn=rollTravel(q);
  root.pivotY=radius*tuck;
  root.pitch=-direction*TAU*(turn>.5?turn-1:turn);
  root.y=mix(root.y,1.25*Math.sin(TAU*turn)**2,tuck);
  return tuck;
}

export function fold(part,target,tuck) {
  for(const key in target)part[key]=mix(part[key],target[key],tuck);
}
