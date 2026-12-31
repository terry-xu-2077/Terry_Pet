import {clamp, mix, smoothstep as ease, wrapAngle} from '../../engine/math.js';
import {aimTongue} from '../../animals/frog/tongue.js';
import {ridePose} from './bicycle.js';
import {visitMotion} from './furniture.js';
import {applyWheelTread} from './running-wheel.js';
import {surpriseMotion,surprisePose} from './surprises.js';
import {antics} from './journal.js';

const {sin,cos,PI,hypot,atan2} = Math;
const arc = q => 4*q*(1-q);
const phase = (a,b,t) => clamp((t-a)/(b-a));
const pulse = (a,b,c,d,t) => ease(a,b,t)*(1-ease(c,d,t));
const blend = (a,b,q) => ({x:mix(a.x,b.x,q),y:mix(a.y,b.y,q)});
const bearing = (a,b) => atan2(b.x-a.x,b.y-a.y);
const point = (p,yaw,dist,scale=p.scale) => ({x:p.x+sin(yaw)*dist*scale,y:p.y+cos(yaw)*dist*scale});
const mounts = new Set(['frogPerch','duckRide','catRide']);
const height = {浣熊:42,螃蟹:22,蜗牛:24,蜜蜂:34,乌龟:22,守宫:21,变色龙:26,小鸡:30,犬:44,小恐龙:45,玉米蛇:26,小羊:34,兔子:32,玄凤鹦鹉:32,猫:44,青蛙:32,鸭:47,仓鼠:35};

export function propPosition({id,t,cast:[p],ball}) {
  if (!ball) return null;
  if (id === 'rebound') {
    const angle = bearing(p,ball);
    const hit = point(p,angle,12);
    const pos = t < 0.22 ? blend(ball,hit,phase(0,0.22,t)) :
      blend(hit,point(p,angle,95),ease(0.22,1.22,t));
    pos.y -= p.scale*(height[p.species]*pulse(0,0.22,0.22,0.68,t) + 12*arc(phase(0.68,0.96,t)));
    return pos;
  }
  if (id === 'yarnSnag') return blend(ball,point(p,bearing(p,ball),64),ease(0,0.32,t));
  if (id === 'tongueKnot') return ball;
  return null;
}

function knockback(r,t) {
  r.shock = pulse(0,0.09,0.13,0.40,t);
  r.sweat = pulse(0,0.11,0.44,0.72,t);
  r.wobble = sin(16*t)*pulse(0,0.12,0.22,0.74,t);
  r.since = Math.max(0,t);
}

// The same trajectory drives the actor's hit area, feet and projected pose.
// The roster is frozen at takeoff to avoid feedback loops between peers.
export function roleMotion(scene,i) {
  const {id,cast,t,ball,station}=scene;
  const p = cast[i], a = cast[0], b = cast[1], sc = p.scale;
  const duration = antics[id].duration;
  const r = {species:p.species,scale:sc,x:p.x,y:p.y,yaw:p.yaw,lift:0,clip:'idle',q:t/3,weight:1,shock:0,sweat:0,
    wobble:0,since:t,depth:0,flap:0};
  const at = pos => Object.assign(r,pos);
  const face = (yaw,amount=ease(0,0.2,t)) => { r.yaw = p.yaw + wrapAngle(yaw-p.yaw)*amount; };
  const gait = (clip,cycle,weight) => Object.assign(r,{clip,q:cycle%1,weight});
  const leap = (q,up) => {
    const clip = ({鸭:'fly',青蛙:'jump',仓鼠:'jump',猫:'pounce',小恐龙:'run'})[p.species];
    if (!clip) return;
    const f = p.species === '猫' ? mix(0.40,0.76,q) : mix(0.14,0.85,q);
    gait(clip,f,pulse(0,0.15,0.75,1,q));
    r.lift += arc(q)*up;
  };
  if (station) {
    visitMotion({station,cast,t},r);
  } else if (id === 'cheekPouch' || id === 'fireYawn') {
    surpriseMotion(scene,i,r);
  } else if (id === 'rebound') {
    face(bearing(p,ball));
    knockback(r,t-0.22);
    at(point(p,bearing(p,ball),-15*ease(0.22,0.53,t)));
    r.lift = 7*arc(phase(0.22,0.53,t));
  } else if (id === 'yarnSnag') {
    const turn = ease(0.14,0.89,t) - ease(1.12,1.95,t);
    r.yaw += turn*2*PI;
    gait('walk',t*3.2,pulse(0,0.19,1.78,2.1,t));
    r.sweat = pulse(0.51,0.72,1.42,1.92,t);
    r.wobble = sin(t*15)*r.sweat;
    r.lift = 8*arc(phase(0.87,1.19,t));
  } else if (id === 'airBump') {
    const other = cast[1-i], axis = bearing(p,other);
    const center = blend(a,b,0.5);
    const impact = point(center,axis,p.species === '猫' ? -44 : -34,sc);
    const meet = phase(0.14,0.58,t), fall = phase(0.58,1.07,t);
    face(axis);
    at(t < 0.58 ? blend(p,impact,meet*meet) :
      blend(impact,point(impact,axis,-49,sc),1-(1-fall)**2));
    leap((meet+fall)*0.5,38);
    knockback(r,t-0.58);
    r.flap = r.sweat;
  } else if (id === 'tongueKnot') {
    const axis = bearing(p,ball);
    face(axis);
    const pull = pulse(0.30,0.55,1.02,1.34,t);
    at(point(p,axis,(13+5*sin(t*18+i*PI))*pull-9*ease(1.07,1.37,t)));
    r.lift = arc(phase(1.08,1.44,t))*11;
    knockback(r,t-1.05);
    r.extend = pulse(0.16,0.30,1.05,1.28,t);
    r.knot = {x:ball.x+sin(18*t)*4*sc,y:ball.y-25*sc};
  } else if (mounts.has(id)) {
    const dismount = duration-0.70, on = phase(0.09,0.65,t), off = phase(dismount,duration-0.16,t);
    const travel = id === 'frogPerch' ? 17 : id === 'catRide' ? 82 : 103;
    const base = point(b,b.yaw,travel*ease(0.62,dismount+0.28,t));
    const dip = pulse(0.60,0.70,0.73,0.94,t);
    const walking = pulse(0.62,0.87,dismount-0.04,dismount+0.34,t);
    if (i) {
      at(base);
      knockback(r,t-0.61);
      gait(id === 'duckRide' ? 'run' : 'walk',t*2.55,walking);
      r.lift = -4*dip;
      r.flap = pulse(0.56,0.71,dismount,dismount+0.4,t);
    } else {
      const perch = point(base,b.yaw,id === 'frogPerch' ? 9 : -11,sc);
      const exit = point(base,b.yaw,-100,sc);
      const seat = id === 'frogPerch' ? 62 : id === 'duckRide' ? 40 : 41;
      at(blend(blend(a,perch,ease(0,1,on)),exit,ease(0,1,off)));
      face(b.yaw);
      r.yaw += PI*ease(dismount-0.24,dismount+0.12,t);
      r.lift = (seat-4*dip+walking*2*sin(16*t))*on*(1-off);
      r.depth = (on>0 && off<1) ? 1 : 0;
      if (id === 'catRide') {
        gait('run',t*3.6,Math.max(arc(on),arc(off)));
        r.lift += arc(on)*8 + arc(off)*13;
      } else leap(t<1 ? on : off,t<1 ? 28 : 26);
      r.wobble = walking*sin(15*t)*0.56;
    }
  } else if (id === 'frogBoost') {
    const axis = bearing(a,b), first = phase(0.05,0.51,t), next = phase(0.51,1.28,t);
    if (!i) {
      face(axis);
      at(blend(blend(a,b,first),point(b,axis,119),next));
      leap(t<0.51 ? first : next,t<0.51 ? 26 : 54);
      r.lift += 52*first*(1-next);
      r.depth = 1;
    } else {
      leap(phase(0.16,0.74,t),17);
      knockback(r,t-0.51);
      r.lift -= r.shock*7;
    }
  } else if (id === 'duckDomino') {
    let pos = a;
    for (let n=1;n<=i;n++) {
      const q = cast[n], last = cast[n-1], hit = 0.26+n*0.17;
      const space = 43+52*ease(hit+0.16,hit+0.75,t);
      pos = blend(q,point(pos,bearing(last,q),space,sc),ease(hit-0.38,hit,t));
    }
    const hit = 0.26+Math.max(1,i)*0.17;
    at(pos);
    knockback(r,t-hit);
    r.flap = r.sweat;
    r.lift = 10*arc(phase(hit,hit+0.31,t));
    if (i) gait('jog',t*3,pulse(0,0.08,hit-0.12,hit,t));
  } else if (id === 'bowling') {
    const length = Math.max(...cast.slice(1).map(q => hypot(q.x-a.x,q.y-a.y)/sc))+67;
    if (!i) {
      const progress = phase(0.04,1.10,t);
      at(point(a,a.yaw,length*progress));
      gait('rollForward',progress*2,1);
    } else {
      const hit = 0.04+1.06*hypot(p.x-a.x,p.y-a.y)/(sc*length);
      const side = ((p.x-a.x)*cos(a.yaw)-(p.y-a.y)*sin(a.yaw)) || (i%2 ? 1 : -1);
      knockback(r,t-hit);
      at(point(p,a.yaw+Math.sign(side)*PI/2,46*ease(hit,hit+0.39,t)));
      r.lift = 17*arc(phase(hit,hit+0.39,t));
      r.flap = r.sweat;
    }
  }
  return r;
}

export function rolePose(animal,r,t) {
  const idle = animal.sample('idle',(t/3)%1,r.yaw);
  const q = r.escapeDistance == null ? r.q : r.escapeDistance / (animal.clips.run.stride ?? 48) % 1;
  const pose = r.clip === 'idle' ? idle : animal.pose.lerp(idle,animal.sample(r.clip,q,r.yaw),r.weight);
  // Leave headroom for tall hats in the model surface at the top of a bounce.
  if (r.visit==='bounceMat') pose.fx.rise=Math.max(0,r.lift-26);
  pose.root.y = r.lift-(pose.fx.rise??0)+(r.escapeDistance != null || r.wheelTread ? pose.root.y : 0);
  applyWheelTread(pose,r);
  pose.root.pitch -= 0.18*r.shock;
  pose.root.roll += 0.33*r.wobble;
  pose.head.roll -= 0.17*r.wobble;
  pose.head.pitch += 0.23*r.shock;
  if (pose.leftWing && r.flap) {
    pose.leftWing.roll = mix(pose.leftWing.roll,0.36+sin(t*28)*0.83,r.flap);
    pose.rightWing.roll = -pose.leftWing.roll;
  }
  if (r.knot) {
    const angle = bearing(r,r.knot);
    pose.tongue.extend = r.extend;
    pose.face.open = r.extend;
    aimTongue(pose,r,point(r.knot,angle,9,r.scale),r.scale);
  }
  pose.fx.sweat = r.sweat;
  pose.fx.sweatTime = r.since;
  if (r.bike) return ridePose(animal,pose,r);
  return surprisePose(pose,r);
}

export function drawEventFx(ctx,scene,r,x,y,scale) {
  const {id,t} = scene;
  if (!['rebound','yarnSnag','tongueKnot'].includes(id)) return;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.lineCap = 'round';
  if (id === 'rebound') {
    ctx.globalAlpha *= pulse(0.22,0.3,0.89,1.23,t);
    for (let i=0;i<3;i++) {
      const angle = t*7+i*2*PI/3;
      ctx.save();
      ctx.translate(25*cos(angle),-height[r.species]-27+7*sin(angle));
      ctx.rotate(angle);
      ctx.beginPath();
      for (let n=0;n<10;n++) {
        const radius = n%2 ? 2.6 : 6.8;
        ctx.lineTo(radius*cos(n*PI/5),radius*sin(n*PI/5));
      }
      ctx.closePath();
      ctx.fillStyle = '#ffda55';
      ctx.strokeStyle = '#8d5125';
      ctx.lineWidth = 1.4;
      ctx.fill(); ctx.stroke(); ctx.restore();
    }
  } else {
    ctx.beginPath();
    if (id === 'yarnSnag') {
      const ball = propPosition(scene);
      const loops = ease(0.12,0.86,t)-ease(1.1,1.96,t);
      ctx.globalAlpha *= pulse(0,0.18,1.82,2.06,t);
      const h = -height[r.species]*0.48-r.lift;
      ctx.moveTo((ball.x-r.x)/r.scale,(ball.y-r.y)/r.scale);
      ctx.quadraticCurveTo(4,h+23,-22,h);
      for (let i=0;i<3*loops;i++) {
        const off = h-i*5;
        ctx.moveTo(-22,off);
        const q = clamp(3*loops-i);
        ctx.quadraticCurveTo(-22+22*q,off+14*q, -22+44*q,off+28*q-32*q*q);
      }
    } else {
      ctx.globalAlpha *= pulse(0.26,0.4,1,1.17,t);
      ctx.translate((r.knot.x-r.x)/r.scale,(r.knot.y-r.y)/r.scale);
      ctx.rotate(0.45*sin(t*17));
      // A single figure eight keeps the two loops joined at the tongue tips.
      ctx.moveTo(0,0);
      ctx.bezierCurveTo(-14,-16,-14,16,0,0);
      ctx.bezierCurveTo(14,-16,14,16,0,0);
    }
    ctx.strokeStyle='#792f45';
    ctx.lineWidth = id === 'yarnSnag' ? 3.1 : 6;
    ctx.stroke();
    ctx.strokeStyle='#ff96a7';
    ctx.lineWidth -= 2;
    ctx.stroke();
  }
  ctx.restore();
}
