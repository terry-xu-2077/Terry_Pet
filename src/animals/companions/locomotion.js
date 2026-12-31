import {walkFoot} from '../../engine/gait.js';
import {TAU,frac,mix,bump,smoothstep} from '../../engine/math.js';
import {addDogWag} from './dog-tail.js';

const {sin,cos,PI}=Math;
export const paws=['legFL','legFR','legBL','legBR'];
export const canine={
  shiba:[1,1],corgi:[0.75,1.2],husky:[1.12,1.06],beagle:[0.91,1.04],
  retriever:[1.1,1.13],dalmatian:[1.17,1.07],poodle:[0.99,0.89],
  borderCollie:[1.08,1.02],dachshund:[0.64,1.43]
};
export const crabStride=[24,44];
const strideLengths={
  chick:[21,37],cockatiel:[23,39],gecko:[24,43],chameleon:[19,26],
  turtle:[15,25],snail:[12,19],cornSnake:[32,64],bee:[48,96],rabbit:[47,81],
  raccoon:[32,52],lamb:[38,67]
};
export const speciesPace={
  chick:{walk:74,run:230},cockatiel:{walk:67,run:234},crab:{walk:92,run:330},
  gecko:{walk:47,run:161},chameleon:{walk:16,run:36},turtle:{walk:15,run:39},
  snail:{walk:12,run:27},cornSnake:{walk:56,run:190},bee:{walk:119,run:440},
  rabbit:{walk:67,run:202},raccoon:{walk:53,run:158},lamb:{walk:58,run:181}
};
export function strideFor(id) {
  const breed=canine[id];
  return breed ? [36*breed[0],92*breed[0]] : id==='crab'?crabStride:strideLengths[id];
}

// Match the cadence of a full stride in the preview and the live player.
export function groundPace(id,scale) {
  const dog=canine[id];
  if(!dog&&!['rabbit','raccoon','lamb','gecko','chameleon','turtle'].includes(id)) return;
  const [short,long]=strideFor(id);
  const {walk,run}=dog?{walk:short*1.65,run:long*3.08}:speciesPace[id];
  return {walk:walk*scale,run:run*scale,accelerate:run*3.5*scale,brake:run*5*scale,decelerate:run*5*scale};
}

// Track a planted pad at exactly ground speed. In recovery, match that
// velocity at both ends and give the pushing hind foot room to trail.
function stepPad(foot,q,length,duty,lift,reach=0,spread=0) {
  const half=length*duty*.5;
  if(q<duty){
    foot.z+=half-length*q;
    return;
  }
  const t=(q-duty)/(1-duty),arc=sin(PI*t)**2;
  foot.z+=half*(2*smoothstep(0,1,t)-1)-length*(1-duty)*t*(1-t)*(1-2*t);
  foot.z+=reach*arc;
  foot.y=lift*arc;
  foot.x+=Math.sign(foot.x)*spread*arc;
  foot.curl=sin(PI*smoothstep(0,.84,t))**2;
}

function dogStride(p,q,speed,h,length) {
  const trot=smoothstep(0,.44,speed), gallop=smoothstep(.44,1,speed);
  // Lateral walk -> diagonal trot -> staggered hind drive and fore catches.
  // Keep phase offsets unwrapped across zero throughout the transition.
  const duty=mix(mix(.65,.5,trot),.275,gallop);
  const fore=mix(.22,.5,trot);
  const lands=[mix(fore,.45,gallop),mix(fore+.5,.55,gallop),-.05*gallop,mix(.5,.05,gallop)];
  for(const [i,name] of paws.entries()){
    const front=i<2;
    stepPad(p[name],frac(q-lands[i]),length,duty,h*(4+speed*(front?4.2:3.2)),
      (front?-1:-3)*gallop,.6);
  }
  const a=TAU*q;
  const drive=cos(a-TAU*.43)*gallop;
  const rise=cos(2*a-TAU*.82);
  const rock=sin(a-.65)*(1-.72*gallop);
  const bob=h*mix(.85*cos(2*a-.5),2*rise,gallop);
  p.chest.y+=bob+h*2.1*drive;
  p.pelvis.y+=bob-h*2.05*drive;
  p.pelvis.z-=1.85*drive;p.chest.z+=1.65*drive;
  p.chest.x=1.22*rock;p.pelvis.x=-.8*rock;
  p.chest.roll=-.056*rock;p.pelvis.roll=.064*rock;
  p.head.y+=.64*bob+1.5*drive-3.8*speed;
  p.head.z+=speed*5+drive*1.8;
  p.head.pitch+=.07*speed-.055*drive;
  p.head.x+=.66*rock;
  p.earL.pitch=.13*sin(2*a-.72)-.19*speed;p.earR.pitch=.13*sin(2*a-.88)-.19*speed;
  if(gallop>0){
    // Only lift the root over an actual gap between supports. Most of
    // the rise is already in the shoulders and pelvis, including takeoff.
    if(lands[3]+duty<lands[0]) flight(p,q,lands[3]+duty,lands[0],1.45*h*gallop);
    if(lands[1]+duty<1+lands[2]) flight(p,q,lands[1]+duty,1+lands[2],.9*h*gallop);
  }
  addDogWag(p.tail,a-.6,.32-.14*speed);
}

function bound(p,q,speed,length){
  const duty=.36-.06*speed,front=.26-.04*speed;
  const launch=.52,second=.59;
  for(const [i,name] of paws.entries()){
    if(i<2){
      stepPad(p[name],frac(q-(i?second:launch)),length,front,6+2*speed,1);
    }else{
      // Paired hind feet trail the pelvis, then sweep forward outside the forefeet.
      const f=p[name];
      f.z+=5;f.x*=1.27;
      stepPad(f,q,length,duty,6+2*speed,-4,1.4);
    }
  }
  flight(p,q,duty,launch,1.8+2*speed);
  flight(p,q,second+front,1,1.35);
  const stretch=cos(TAU*(q-.42)),gather=(1-stretch)/2;
  const arc=bump(q,.417,.308)*(5+6*speed),catching=bump(q,.64,.21);
  p.pelvis.y+=arc+2*catching-3*gather;
  p.pelvis.z+=6*gather-2*stretch;
  p.chest.y+=arc+2*stretch-3*catching;
  p.chest.z+=2*stretch;
  p.head.y+=arc-3*catching;
  p.head.z+=4*stretch;
  p.head.pitch+=.19*(catching-stretch);
  p.earL.pitch=-.51*stretch+.08*catching;p.earR.pitch=-.44*stretch+.15*catching;
}

function flight(p,q,start,end,height) {
  const t=frac(q-start);
  const span=frac(end-start);
  if(t<span) p.root.y+=height*sin(PI*t/span)**2;
}

export function speciesStride(p,id,q,speed) {
  const phase=-TAU*q,s=sin(-phase),c=cos(-phase);
  const length=mix(...strideFor(id),speed);
  p.tail.phase=phase;
  p.fx.stride=1;
  if(canine[id]) {
    dogStride(p,q,speed,canine[id][0],length);
  } else if(id==='rabbit') {
    bound(p,q,speed,length);
  } else if(id==='lamb'||id==='raccoon') {
    const lamb=id==='lamb',duty=mix(lamb?.68:.72,lamb?.4:.52,speed);
    const fore=mix(lamb?.23:.17,.5,speed);
    for(const [i,name] of paws.entries()){
      const offset=(i<2?fore:0)+(i%2)*.5;
      stepPad(p[name],frac(q-offset),length,duty,lamb?5+4*speed:4+2*speed,0,lamb?.25:1.15);
    }
    if(lamb&&duty<.5) {
      flight(p,q,duty,.5,1.2*speed);flight(p,q,.5+duty,1,1.2*speed);
    }
    const rise=cos(2*phase+.58)*(lamb?1+1.85*speed:.85);
    p.chest.x=(lamb?.8:1.55)*s;p.pelvis.x=-p.chest.x;
    p.chest.roll=(lamb?.045:.09)*s;p.pelvis.roll=-p.chest.roll;
    p.chest.y+=rise+(lamb?0:-2);p.pelvis.y+=rise*.86;
    p.head.z+=lamb?2:6;p.head.y+=rise*.78-(lamb?0:4);
    p.head.pitch+=lamb?.14+.06*c:.12-.09*c;
    p.earL.pitch=.14*cos(2*phase);p.earR.pitch=.15*cos(2*phase+.4);
    p.tail.side=(lamb?.2:.45)*sin(phase-.6);
  } else if(['gecko','chameleon','turtle'].includes(id)) {
    const turtle=id==='turtle',gecko=id==='gecko';
    const duty=turtle?.81-speed*.07:gecko?.68-speed*.13:.79-speed*.055;
    const fore=turtle?.22:gecko?.5:.28;
    for(const [i,name] of paws.entries()){
      const offset=(i<2?fore:0)+(i%2)*.5;
      stepPad(p[name],frac(q-offset),length,duty,turtle?3:gecko?4.2:5,0,turtle?1:gecko?3:1.5);
    }
    p.chest.x=(gecko?3.1:1.4)*s; p.pelvis.x=-p.chest.x*.85;
    p.chest.roll=(turtle?.035:.085)*s;
    p.head.x+=p.chest.x*.66;
    p.head.z+=(turtle?2.8:gecko?1.8:3.7)*cos(2*phase+.44);
    p.head.yaw=(gecko?.21:.08)*c;
    p.tail.side=gecko?.52*sin(phase-1.1):.21*c;
  } else if(id==='chick'||id==='cockatiel') {
    const chick=id==='chick', duty=mix(chick?.64:.68,chick?.43:.54,speed);
    const stance=frac(q*2);
    for(const [i,name] of paws.slice(2).entries()) {
      const d=i?-1:1;
      const foot=walkFoot(q+i*.5,length,duty,chick?5+4*speed:7+2*speed);
      Object.assign(p[name],{x:d*(chick?6.7:6.2),y:foot.y,z:-14+foot.z,curl:foot.curl});
      p[paws[i]].y=chick?speed*8*(.5+.5*cos(2*phase+d*.25)):2*speed;
    }
    if(chick&&duty<.5) {
      flight(p,q,duty,.5,speed*2); flight(p,q,.5+duty,0,speed*2);
    }
    p.chest.x=(chick?2.2:1.5)*s;
    p.chest.roll=(chick?.1:.075)*s;
    p.head.z+=length*.5*(smoothstep(.66,1,stance)-stance);
    p.head.y+=chick?1.5*cos(2*phase):.8*cos(2*phase);
    p.earL.pitch=chick?.13*c:.42+.24*cos(2*phase-.9);
    p.tail.side=(chick?.15:.26)*sin(phase-.72);
  } else if(id==='crab') {
    p.root.yaw-=PI/2;
    p.legBL.curl=speed;
    p.head.yaw=.13*s; p.head.roll=.09*c;
    p.legFL.y=4*c; p.legFR.y=-4*c;
  } else if(id==='cornSnake') {
    p.tail.wave=.85+.36*speed;
    p.head.pitch=.07-.04*c;
    p.head.y+=1.4*sin(2*phase);
  } else if(id==='snail') {
    p.head.z+=5*cos(phase-.45);
    p.head.y+=2*s;
  } else if(id==='bee') {
    p.root.y=6+8*speed+1.6*cos(2*phase);
    p.root.pitch=-.12-.29*speed;
    p.root.roll=.065*s;
    p.head.pitch=.16+.06*c;
  }
  return p;
}
