import {TAU,smoothstep,mix} from '../engine/math.js';

// Fold before the first quarter-turn, open after the feet come back under
// the body. Use the same travel curve as the ground displacement.
export const rollTravel=q=>smoothstep(.06,.96,q);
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
