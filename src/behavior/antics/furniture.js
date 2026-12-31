import {planRide} from './ride-route.js';
import {bedSettleTime,bicycleMotion,riders,stationTime} from './bicycle.js';
import {wheelDuration,wheelMotion} from './running-wheel.js';
import {clamp,mix,smoothstep as ease,wrapAngle,TAU} from '../../engine/math.js';

// Coordinates are the centre of the item's footprint in physical screen pixels.
export const furniture = {
  hideout:{label:'小屋',name:'屋里探头',chance:0.12,minutes:4,rx:54,ry:46,cy:-34},
  cushion:{label:'猫窝',name:'踩窝打盹',chance:0.15,minutes:4,rx:50,ry:27,cy:-10},
  kibble:{label:'食盆',name:'干饭飞粒',chance:0.18,minutes:3,rx:31,ry:20,cy:-7},
  fountain:{label:'饮水盆',name:'喝水打嗝',chance:0.17,minutes:3,rx:32,ry:23,cy:-8},
  bounceMat:{label:'蹦床',name:'弹簧起飞',chance:0.09,minutes:5,rx:53,ry:25,cy:-9},
  bicycle:{label:'单车',name:'骑车兜风',chance:0.13,minutes:5,rx:49,ry:29,cy:-20},
  bubbleTub:{label:'浴盆',name:'泡泡头套',chance:0.11,minutes:5,rx:49,ry:32,cy:-16},
  runningWheel:{label:'仓鼠滚轮',name:'跑轮点灯',chance:0.13,minutes:5,rx:68,ry:79,cy:-61}
};
export const furnitureAntics=Object.fromEntries(Object.entries(furniture).map(([id,{name,chance,minutes}])=>
  [id,{name,chance,minutes,duration:id==='bicycle'?60:id==='runningWheel'?13:9}]));

export function canUseFurniture(id, species) {
  if (id==='bicycle') return riders.has(species);
  if (id==='runningWheel') return species==='仓鼠';
  return true;
}

export function planVisit(p,item,side=p.x<item.x?-1:1,options) {
  const {id,x,y,scale}=item;
  const bowl=id==='kibble'||id==='fountain';
  const reach=({螃蟹:16,蜗牛:31,蜜蜂:20,乌龟:35,守宫:34,变色龙:32,仓鼠:22,小鸡:23,玄凤鹦鹉:25,兔子:32,小羊:33,青蛙:30,鸭:28})[p.species] ?? 41;
  const targetX=bowl?x+side*reach*p.scale:x;
  const targetY=y+(id==='runningWheel'?24:bowl?3:0)*scale;
  const distance=Math.hypot(targetX-p.x,targetY-p.y)/p.scale;
  const arrive=clamp(distance/198,0.42,4.8);
  const station={id,x,y,scale,arrive,side,targetX,targetY};
  if (id==='runningWheel') Object.assign(station,{activitySeconds:wheelDuration,wheelRatio:p.scale/scale});
  return id==='bicycle'?planRide(station,p,options):station;
}

export function visitMotion({station:s,cast:[p],t},r) {
  const u=t-s.arrive;
  const q=clamp(t/s.arrive);
  const end=stationTime(s),leave=ease(end,end+1.02,u);
  const bowl=s.id==='kibble'||s.id==='fountain';
  const facing=Math.atan2(s.targetX-p.x,s.targetY-p.y);
  const aim=bowl?-s.side*1.35:0;
  const settle=ease(s.arrive-0.22,s.arrive+0.13,t);
  const work=ease(0,0.24,u)*(1-ease(end-0.31,end+0.04,u));
  const exitX=s.exit?.x??s.x+s.side*(bowl?72:88)*s.scale;
  r.x=mix(mix(p.x,s.targetX,q),exitX,leave);
  r.y=mix(mix(p.y,s.targetY,q),s.exit?.y??s.y+8*s.scale,leave);
  r.yaw=p.yaw+wrapAngle(facing-p.yaw)*ease(0,0.2,t)+wrapAngle(aim-facing)*settle+
    wrapAngle(s.side*1.36-aim)*ease(end-0.1,end+0.25,u);
  r.visit=s.id;
  r.visitTime=u;
  r.resting=s.id==='cushion' || s.id==='hideout';
  if (s.id==='bicycle') {
    bicycleMotion(s,u,r);
    if (r.bike) return;
  }
  if (s.id==='runningWheel' && u>=0 && u<end) {
    wheelMotion(s,u,r);
    return;
  }
  if (u<0 || u>=end) {
    const approaching=u<0;
    r.clip=approaching?'run':'walk';
    r.weight=approaching?ease(0,0.15,t)*(1-settle):Math.sin(Math.PI*leave);
    r.q=approaching?(t*2.8)%1:(leave*2)%1;
    if (!bowl && s.id!=='runningWheel') r.lift=12*Math.sin(Math.PI*(approaching?ease(-0.38,0,u):leave));
    return;
  }
  r.weight=work;
  r.q=(u*0.8)%1;
  if (bowl) {
    r.clip=s.id==='kibble'?'eat':'drink';
    if (s.id==='fountain') r.shock=Math.sin(Math.PI*ease(2.23,2.57,u));
  } else if (s.id==='cushion') {
    r.clip=u<0.9?'walk':'sleep';
    r.weight*=u<0.9?1-ease(0.71,0.9,u):ease(0.9,bedSettleTime,u);
    r.lift=(7+Math.sin(Math.min(0.9,u)*14)*2)*work;
    r.yaw+=TAU*ease(0,0.89,u);
  } else if (s.id==='hideout') {
    r.size=1-0.43*work;
    r.clip='sit';
    r.wobble=0.55*Math.sin(5*u)*work;
    r.lift=(-4+3*Math.sin(u*3.1)**2)*work;
  } else if (s.id==='bounceMat') {
    const turn=Math.min(2,Math.floor(u)),phase=clamp(u-turn);
    r.lift=(12+[22,42,64][turn]*4*phase*(1-phase))*work;
    r.wobble=0.33*Math.sin(u*TAU)*work;
    r.yaw+=TAU*ease(2.12,2.92,u);
    r.sweat=ease(2,2.3,u)*work;
  } else {
    r.clip='sit';
    r.wobble=Math.sin(u*15)*0.33*work;
    r.lift=6*work;
  }
}
