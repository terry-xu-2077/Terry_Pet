import {smoothstep,mix,wrapAngle} from '../../engine/math.js';
import {alongPath,pathLength} from '../../desktop/navigation.js';
import {rideAt} from './ride-route.js';
import {canine} from '../../animals/companions/locomotion.js';
import {rideDuck,rideDinosaur,rideFrog,rideHamster} from './bicycle-riders.js';
import {standardBicycle,grip,pedal} from '../../engine/render/bicycle.js';
export {standardBicycle,grip,pedal,wheelRadius} from '../../engine/render/bicycle.js';
const {sin,cos,atan2,PI}=Math;
const specialRiders={
  小恐龙:{pose:rideDinosaur,bike:{pedalWidth:15,gripX:14,gripY:47,gripZ:21}},
  鸭:{pose:rideDuck,bike:{radius:13,rear:-24,front:26,saddleY:28,saddleZ:-7,
    crankY:20,crankRadius:4,pedalWidth:8,gripX:19,gripY:44,gripZ:19}},
  仓鼠:{pose:rideHamster,bike:{radius:12,rear:-23,front:24,saddleY:25,saddleZ:-8,
    crankY:21,crankRadius:4,pedalWidth:11,gripX:9,gripY:46,gripZ:21}},
  青蛙:{pose:rideFrog,bike:{saddleY:28,saddleZ:-12,crankY:23,crankRadius:5,
    pedalWidth:21,gripX:17,gripY:43,gripZ:19}}
};
export const riders=new Set(['猫','犬','兔子','浣熊','小羊',...Object.keys(specialRiders)]);
export const bedSettleTime=1.21;
export const stationTime=s=>s?.ride?s.ride.seconds+.68:s?.sleepSeconds!=null?bedSettleTime+s.sleepSeconds:s?.activitySeconds??3.1;

export function bicycleMotion(s,u,r) {
  const end=stationTime(s);
  if(u>=0 && u<end) {
    Object.assign(r,rideAt(s.ride,u,r.scale));
    r.bike.parkScale=s.scale/r.scale;
    return;
  }
  const homeYaw=rideAt(s.ride,0,r.scale).yaw;
  if(u<0) {
    const d=pathLength(s.approach)*(1+u/s.arrive);
    const a=alongPath(s.approach,d),b=alongPath(s.approach,d+8*r.scale);
    r.x=a.x;r.y=a.y;
    const facing=atan2(b.x-a.x,b.y-a.y);
    const heading=r.yaw+wrapAngle(facing-r.yaw)*smoothstep(0,.18,u+s.arrive);
    r.yaw=heading+wrapAngle(homeYaw-heading)*smoothstep(-.32,0,u);
  } else {
    const exitYaw=atan2(s.exit.x-s.x,s.exit.y-s.y);
    r.yaw=homeYaw+wrapAngle(exitYaw-homeYaw)*smoothstep(end,end+.34,u);
  }
}
export function ridePose(animal,p,r) {
  const {distance,weight:w,turn,parkScale}=r.bike;
  const special=specialRiders[animal.species];
  const dog=canine[animal.id];
  const height=dog?.[0]??1;
  const compact=dog ? Math.min(1,height) : 1;
  const bike=special ? {...standardBicycle,...special.bike} : dog ? {
    ...standardBicycle,saddleY:19+12*compact,saddleZ:-12,
    radius:10+5*compact,crankY:20-3*compact,crankRadius:5*compact,
    pedalWidth:12,gripX:12,gripY:29+17*compact,gripZ:23
  } : standardBicycle;
  const angle=distance/(bike.radius*animal.bodyScale*r.scale);
  const spin=angle*0.8;
  const set=(key,target)=>{
    for(const [field,value] of Object.entries(target)) p[key][field]=mix(p[key][field],value,w);
  };
  p.fx.bicycle={angle,spin,weight:w,bike};
  if (parkScale != null && w < 1) {
    // The parked furniture and the mounted bike share a ground anchor.
    const parkingYaw=PI/2;
    p.fx.bicycle.yaw=parkingYaw+wrapAngle(p.root.yaw-parkingYaw)*w;
    p.fx.bicycle.viewScale=mix(parkScale/animal.bodyScale,1,w);
    p.fx.bicycle.bike=Object.fromEntries(Object.entries(standardBicycle).map(([key,value])=>
      [key,mix(value,bike[key],w)]));
  }
  set('root',{pitch:0,roll:0,pivotY:0,x:0,z:0});
  if (p.root.squash != null) set('root',{squash:1});
  p.root.y+=5*sin(PI*w);
  const foot=d=>pedal(d,spin,bike), hand=d=>grip(d,bike);
  if (special) {
    special.pose(set,foot,hand,spin,turn);
    return p;
  }
  if (dog) {
    set('pelvis',{y:bike.saddleY+8,z:-13,x:.65*sin(spin),roll:.055*sin(spin)});
    set('chest',{y:bike.gripY+5+0.65*cos(2*spin),z:8,x:turn*1.4,roll:.06*turn});
    set('head',{y:bike.gripY+25+4*(height-1),z:16,x:turn*3,yaw:turn*.17,roll:.09*turn,pitch:-.07});
  } else {
    set('pelvis',{y:43,z:-9,x:1.1*sin(spin),roll:0.095*sin(spin)});
    set('chest',{y:59+1.2*cos(2*spin),z:5,x:turn*3,roll:0.08*turn});
    set('head',{y:80+1.4*cos(2*spin-0.45),z:12,x:turn*6,yaw:turn*0.23,roll:0.14*turn,pitch:-0.09});
  }
  set('tail',{lift:0.32,curlUp:0.69,side:0.23*sin(spin-0.6)-0.5*turn,ground:0});
  if (animal.species === '猫') {
    // Keep the ears upright and limit how much they rock with each pedal stroke.
    set('earL',{pitch:0.08+0.04*cos(spin),splay:0});
    set('earR',{pitch:0.08+0.04*cos(spin+0.65),splay:0});
  } else {
    set('earL',{pitch:-0.26+0.16*cos(spin)});
    set('earR',{pitch:-0.27+0.16*cos(spin+0.65)});
  }
  for(const d of [-1,1]) {
    const pedal=foot(d),paw=hand(d);
    set(d>0?'legBL':'legBR',{...pedal,z:pedal.z-1.5,curl:0});
    set(d>0?'legFL':'legFR',{...paw,z:paw.z-1.5,y:paw.y-(dog?4.2:2.4),curl:0.25});
  }
  return p;
}
