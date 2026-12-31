import {frame} from '../../accessories/geometry.js';
import {clamp,follow,mix} from '../../engine/math.js';

const {sin,cos}=Math;
const profiles={
  corgi:       {length:5,  rise:0.39, curl:0.34, lag:0.35, wag:0.85},
  shiba:       {length:49, rise:0.38, curl:4.18, lag:0.68, wag:0.53},
  husky:       {length:46, rise:0.39, curl:3.38, lag:0.84, wag:0.62},
  dachshund:   {length:35, rise:0.12, curl:0.73, lag:1.22, wag:0.93},
  retriever:   {length:44, rise:0.16, curl:0.82, lag:1.38, wag:1.12},
  beagle:      {length:32, rise:0.58, curl:0.91, lag:0.82, wag:0.81},
  dalmatian:   {length:39, rise:0.13, curl:0.9,  lag:1.15, wag:0.96},
  borderCollie:{length:42, rise:0.04, curl:0.98, lag:1.32, wag:1.04},
  poodle:      {length:29, rise:0.51, curl:1.0,  lag:0.95, wag:0.89}
};

export const dogTailSegments=id=>id==='corgi'?1:6;

export function addDogWag(tail,phase,amount) {
  tail.wagSin+=amount*sin(phase);
  tail.wagCos+=amount*cos(phase);
}

export function solveDogTail(rig,id) {
  const {length,rise,curl,lag,wag}=profiles[id];
  const count=dogTailSegments(id), step=length/count;
  const {tail,fx}=rig.pose;
  const rear=frame(rig.hips,rig.bodyAxes);
  let x=0,y=id==='corgi'?3:5,z=id==='corgi'?-13:-12;
  const tuck=fx.tuck??0;
  z+=4*tuck;
  const points=[rear.at(x,y,z)];
  for(let i=0;i<count;i++) {
    const t=i/Math.max(1,count-1), delay=lag*t;
    const swing=tail.wagSin*cos(delay)-tail.wagCos*sin(delay);
    const side=clamp(tail.side+wag*mix(0.63,1,t)*swing+(tail.flexSide?.[i]??0),-1.25,1.25);
    const liftWave=(tail.wagCos*cos(delay)+tail.wagSin*sin(delay))*0.22*t;
    const pitch=rise+curl*(i+0.5)/count+liftWave+(tail.flexUp?.[i]??0)-0.26*fx.zzz;
    // Blend tangent vectors so a curled tail stays curved during the tuck.
    const bend=1.38+(i+.5)*step/17;
    const dx=mix(sin(side)*cos(pitch),sin(bend),tuck);
    const dy=mix(sin(pitch),.13,tuck);
    const dz=mix(-cos(side)*cos(pitch),-cos(bend),tuck);
    const span=step/Math.max(.001,Math.hypot(dx,dy,dz));
    x+=dx*span;y+=dy*span;z+=dz*span;
    points.push(rear.at(x,y,z));
  }
  return points;
}

// Let turn and acceleration impulses travel from the hip to the tip.
export function updateDogTail(state,dt,scale) {
  const acceleration=(state.speed-state.prevSpeed)/Math.max(dt,0.008);
  state.prevSpeed=state.speed;
  const side=state.tailChainSide, up=state.tailChainUp;
  const turn=clamp(-state.turnRate*0.11,-0.52,0.52);
  const lift=clamp(-acceleration/(1350*Math.max(scale,0.4)),-0.32,0.32);
  for(let i=side.length-1;i>=0;i--) {
    const amount=follow(mix(24,14,i/(side.length-1)),dt);
    side[i]=mix(side[i],i?side[i-1]:turn,amount);
    up[i]=mix(up[i],i?up[i-1]:lift,amount);
  }
}
