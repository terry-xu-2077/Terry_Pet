import {smoothstep,mix,wrapAngle} from '../../engine/math.js';
import {alongPath,pathLength} from '../../desktop/navigation.js';
import {rideAt} from './ride-route.js';
const {sin,cos,atan2,PI}=Math;
export const riders=new Set(['猫','犬','兔子','浣熊','小羊']);
export const wheelRadius=15;
export const bedSettleTime=1.21;
export const stationTime=s=>s?.ride?s.ride.seconds+.68:s?.sleepSeconds!=null?bedSettleTime+s.sleepSeconds:3.1;

export function bicycleMotion(s,u,r) {
  const end=stationTime(s);
  if(u>=0 && u<end) {
    Object.assign(r,rideAt(s.ride,u,r.scale));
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
export function pedal(sign,angle) {
  return {x:sign*11,y:17+sign*7*cos(angle),z:sign*7*sin(angle)};
}
export function grip(sign) {return {x:sign*12,y:46,z:26};}

export function ridePose(animal,p,r) {
  const {distance,weight:w,turn}=r.bike;
  const angle=distance/(wheelRadius*animal.bodyScale*r.scale);
  const spin=angle*0.8;
  const set=(key,target)=>{
    for(const [field,value] of Object.entries(target)) p[key][field]=mix(p[key][field],value,w);
  };
  p.fx.bicycle={angle,spin,weight:w};
  set('root',{pitch:0,roll:0,squash:1,x:0,z:0});
  set('pelvis',{y:43,z:-9,x:1.1*sin(spin),roll:0.095*sin(spin)});
  set('chest',{y:59+1.2*cos(2*spin),z:5,x:turn*3,roll:0.08*turn});
  set('head',{y:80+1.4*cos(2*spin-0.45),z:12,x:turn*6,yaw:turn*0.23,roll:0.14*turn,pitch:-0.09});
  set('tail',{lift:0.32,curlUp:0.69,side:0.23*sin(spin-0.6)-0.5*turn,ground:0});
  set('earL',{pitch:-0.26+0.16*cos(spin)});
  set('earR',{pitch:-0.27+0.16*cos(spin+0.65)});
  for(const d of [-1,1]) {
    const foot=pedal(d,spin),paw=grip(d);
    set(d>0?'legBL':'legBR',{...foot,z:foot.z-1.5,curl:0});
    set(d>0?'legFL':'legFR',{...paw,z:paw.z-1.5,y:paw.y-2.4,curl:0.25});
  }
  p.root.y+=5*sin(PI*w);
  return p;
}
