import {clamp, mix, smoothstep as ease, wrapAngle} from '../../engine/math.js';
import {stationTime} from './bicycle.js';
import {antics} from './catalog.js';
import {rollPose} from '../../animals/hamster/clips.js';

const {sin,cos,atan2,abs} = Math;
export const swallowAt = 0.6;
export const sootDurationRange = [30,60];
const fireRange = 176;
const progress = (a,b,t) => clamp((t-a)/(b-a));
const pulse = (a,b,c,d,t) => ease(a,b,t)*(1-ease(c,d,t));
const fireJet = t => ({
  jet:pulse(0.7,0.87,1.33,1.63,t),
  reach:(fireRange-35)*progress(0.74,1.18,t)
});
export const runningFireDuration = 1.63-0.7;

// A graph effect follows the final pose, without opening the jaw or steering the head.
export function applyFireEffect(p,elapsed) {
  Object.assign(p.fx,fireJet(elapsed+0.7),{jetTime:elapsed,jetYaw:p.root.yaw+p.head.yaw});
}

export function applyRunningFire(p, elapsed) {
  const {jet,reach}=fireJet(elapsed+0.7);
  p.head.yaw*=1-jet;
  p.head.pitch-=0.16*jet;
  p.mouth.open=mix(p.mouth.open,0.9,jet);
  Object.assign(p.fx,{jet,reach,jetTime:elapsed});
}

export function sceneDuration(scene) {
  if (scene.station) return scene.station.arrive+stationTime(scene.station)+1.02;
  if (scene.id === 'cheekPouch') return scene.spit_at + (scene.cast[1].species === '仓鼠' ? 2.3 : 1.25);
  if (scene.id === 'fireYawn' && scene.cast.length === 1) return 2.05;
  return antics[scene.id].duration;
}

// Measure the widening jet in desktop coordinates before either pet reacts.
export function fireExposure(a,p) {
  const x=(p.x-a.x)/a.scale, y=(p.y-a.y)/a.scale;
  const along=x*sin(a.yaw)+y*cos(a.yaw);
  if (along < 35 || along > fireRange) return null;
  const edge=abs(x*cos(a.yaw)-y*sin(a.yaw))/(22+0.14*along);
  if (edge > 1) return null;
  const reach=(along-35)/(fireRange-35);
  return {hit:0.74+0.44*reach, heat:clamp(1.18-0.78*reach-0.52*edge,0.22,1)};
}

function sootAmount(age, duration) {
  return age < 0 ? 0 : 1-ease(duration*0.8,duration,age);
}

export function applySinged(p, species, age, heat, duration) {
  const soot = sootAmount(age,duration);
  if (soot > 0) {
    Object.assign(p.fx,{eyeLift:species==='小恐龙'?5.6:0,soot,heat,age});
    const startled = soot * (1-ease(1.4,2.4,age));
    p.head.roll+=0.12*startled;
    p.head.yaw*=1-startled;
  }
  return p;
}

// A greeting yawn is played locally, outside of the coordinated fire event.
export function greetingFire(animal, actor, pose, scale, burst, clip = actor.clip, contact) {
  if (burst == null || animal.id !== 'dino' || !['yawn','fire'].includes(clip) ||
      !pose?.fx?.jet || !(pose.fx.reach > 0)) return null;
  const {mouthOrigin}=animal.solve(pose);
  const size=scale*animal.bodyScale;
  return {burst,...(contact?{contact}:{}),x:actor.x+mouthOrigin.x*size,y:actor.y+mouthOrigin.y*size,
    yaw:pose.fx.jetYaw ?? pose.root.yaw,reach:pose.fx.reach*size,width:26*size*pose.fx.jet};
}

export function createGreetingScorch(random = Math.random) {
  const lastHit=new Map();
  return function check(peers, animal, actor, pose, scale, time) {
    let targets;
    const size=scale*animal.bodyScale;
    for (const peer of peers) {
      const fire=peer.greeting_fire;
      const source=peer.pet_id ?? peer.slot;
      if (!fire || peer.hidden || lastHit.get(source)===fire.burst ||
          Math.hypot(fire.x-actor.x,fire.y-actor.y)>fire.reach+90*size) continue;
      if (!targets) {
        const {joints}=animal.solve(pose);
        targets=[joints.head,joints.chest ?? joints.body].filter(Boolean);
      }
      const dx=sin(fire.yaw), dy=cos(fire.yaw);
      for (const target of targets) {
        const x=actor.x+target.x*size-fire.x, y=actor.y+target.y*size-fire.y;
        const along=x*dx+y*dy;
        const radius=15*size;
        if (along<0 || along>fire.reach+radius) continue;
        const progress=clamp(along/fire.reach);
        const width=fire.width*mix(0.2,1,progress)+radius;
        const edge=abs(x*dy-y*dx)/width;
        if (edge>1) continue;
        lastHit.set(source,fire.burst);
        const contact={event:fire.contact?.event??'被熏黑',depth:fire.contact?.depth??1,from:source,x:fire.x,y:fire.y};
        return {since:time,contact,heat:clamp(1.18-0.78*progress-0.52*edge,0.22,1),
          duration:mix(...sootDurationRange,random())};
      }
    }
    return null;
  };
}

export function surpriseMotion(scene,i,r) {
  const {id,cast:[a,b],t}=scene;
  if (id==='fireYawn') {
    if (!i) {
      r.yawn=pulse(0.1,0.78,1.35,1.9,t);
      Object.assign(r,fireJet(t));
      r.depth=r.jet>0 ? 2 : 0;
    } else {
      const {hit,heat}=fireExposure(a,scene.cast[i]);
      const age=t-hit;
      const startled=pulse(0,0.09,0.14,0.45,age);
      const side=(r.x-a.x)*cos(a.yaw)-(r.y-a.y)*sin(a.yaw);
      const yaw=a.yaw+0.42*Math.sign(side || (i%2 ? 1 : -1));
      const escape=ease(0.2,1.33,age)*mix(88,124,heat)*(scene.escape_scale ?? 1);
      r.sootDuration=scene.cast[i].sootDuration ?? sootDurationRange[0];
      r.soot=sootAmount(age,r.sootDuration);
      r.heat=heat;
      r.since=age;
      r.lift=9*startled;
      r.shock=startled;
      r.wobble=sin(age*19)*startled;
      r.sweat=pulse(0.06,0.21,1.13,1.52,age);
      r.flap=r.sweat*startled;
      r.yaw+=wrapAngle(yaw-r.yaw)*ease(0.04,0.24,age);
      r.x+=sin(yaw)*escape*r.scale;
      r.y+=cos(yaw)*escape*r.scale;
      const running=pulse(0.16,0.31,1.17,1.41,age);
      if (running>0) Object.assign(r,{clip:'run',weight:running,escapeDistance:escape});
    }
    return;
  }
  const u=t-scene.spit_at;
  const yaw=atan2(b.x-a.x,b.y-a.y);
  const take=ease(0.19,swallowAt,t);
  const release=ease(0,0.39,u);
  if (!i) {
    r.yaw+=wrapAngle(yaw-a.yaw)*ease(0,0.23,t);
    r.yaw+=wrapAngle(-yaw)*ease(0.55,0.94,t)*(1-ease(0,0.15,u)); // face the viewer while holding
    r.holding=t>=swallowAt && u<0;
    r.cheeks=ease(0.4,0.64,t)*(1-ease(0,0.2,u))*(1+0.046*sin(12*t));
    r.gulp=pulse(0.11,0.32,0.48,0.63,t)+pulse(0,0.1,0.2,0.35,u);
    r.wobble=0.17*sin(9*t)*r.cheeks;
    return;
  }
  const hamster=b.species==='仓鼠';
  const roll=progress(0.4,1.37,u);
  const run=ease(1.33,2.26,u);
  const distance=36+55*release+(hamster ? 69*roll+106*run : 27*ease(0.48,1.1,u));
  r.x=mix(b.x,a.x+sin(yaw)*distance*a.scale,take);
  r.y=mix(b.y,a.y+cos(yaw)*distance*a.scale,take);
  r.yaw+=wrapAngle(yaw-b.yaw)*take;
  r.depth=1;
  r.hidden=t>=swallowAt && u<0.025;
  r.size=1-ease(0.28,swallowAt,t)+ease(0.025,0.28,u);
  r.lift=(a.species==='青蛙'?17:34)*take*(1-release)+14*4*release*(1-release);
  r.sweat=pulse(0.06,0.2,0.29,0.5,t)+pulse(hamster?1.27:0.28,hamster?1.45:0.43,hamster?1.99:0.87,hamster?2.28:1.22,u);
  r.since=Math.max(0,u);
  if (hamster && u>=0.4 && u<1.37) r.turns=roll*3;
  if (hamster && u>=1.33) Object.assign(r,{clip:'run',q:run*4%1,weight:pulse(1.33,1.45,2.09,2.28,u)});
  if (!hamster) r.lift+=9*pulse(0.4,0.65,0.68,0.95,u);
}

export function surprisePose(p,r) {
  if (r.turns!=null) {
    p=rollPose(r.turns,1,3);
    p.root.yaw=r.yaw;
  }
  if (r.cheeks!=null) {
    p.fx.cheeks=r.cheeks;
    if (p.face) {
      p.face.open=r.gulp;
      p.face.puff=r.cheeks*0.92;
    } else {
      p.mouth.open=r.gulp;
      p.eyes.lookX=sin(r.since*4)*r.cheeks;
    }
    p.head.pitch+=0.18*r.gulp;
  }
  if (r.yawn!=null) {
    p.head.pitch-=0.26*r.yawn;
    p.head.y+=4*r.yawn;
    p.head.yaw=0;
    p.eyes.open=1-r.yawn;
    p.mouth.open=r.yawn;
    p.fx.jet=r.jet;
    p.fx.reach=r.reach;
    p.fx.jetTime=r.since;
  }
  if (r.soot) {
    applySinged(p,r.species,r.since,r.heat,r.sootDuration);
    if (r.since < 2.4) {
      if (p.eyes) p.eyes.open=1;
      if (p.face) p.face.blink=0;
    }
  }
  if (r.size!=null) p.fx.size=r.size;
  return p;
}
