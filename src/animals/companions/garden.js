import {PART_SKULL,PART_PATTERN} from '../cat/parts.js';
import {socketEye} from '../reptile-eye.js';
import {PUPIL} from '../../engine/render/matte-eye.js';
import {beeWing} from './rig.js';
import {frame,oval,ball} from '../../accessories/geometry.js';
import {addBall} from '../../engine/render/surface.js';
import {TAU,smoothstep,lerp3,bez3} from '../../engine/math.js';

const {sin,cos,PI,abs}=Math;
const BASE=60,MARK=61,BIB=62,INK=63,PINK=64,WHITE=65;
const sides=[-1,1];
export const garden={
  crab:'双钳咔嚓',snail:'触角伸缩',bee:'采蜜飞舞',
  turtle:'缩头探脑',gecko:'舔鼻尖',chameleon:'弹舌捕虫'
};

export function gardenTrick(id,clips) {
  return {label:garden[id],duration:id==='chameleon'?1.25:2.05,frames:48,loop:false,next:'idle',pose(q) {
    const p=clips.idle.pose(q);
    const pulse=(a,b,c,d)=>smoothstep(a,b,q)*(1-smoothstep(c,d,q));
    const strength=id==='chameleon'?pulse(0.32,0.44,0.52,0.68):
      id==='gecko'?pulse(0.3,0.48,0.52,0.68):pulse(0.09,0.35,0.62,0.91);
    p.fx.flourish=strength;
    p.head.roll+=0.17*sin(q*TAU)*strength;
    if (id==='crab') {
      p.fx.flourish=pulse(.18,.24,.31,.42)+pulse(.42,.48,.56,.68)+pulse(.69,.75,.81,.92);
      p.legFL.curl=p.legFR.curl=0;
      p.chest.y+=6*strength;
    } else if (id==='bee') {
      p.root.x=sin(TAU*q)*17*strength;
      p.root.y+=22*strength;
      p.root.roll+=0.19*sin(TAU*q);
    } else if (id==='turtle'||id==='snail') {
      p.eyes.open*=1-strength;
    } else {
      p.mouth.open=strength;
      p.head.pitch-=0.2*strength;
    }
    return p;
  }};
}

// Adapt the primary anchors before solving. All the headwear and facial
// expressions then follow the actual head during retraction, feeding and play.
export function shapeGarden(p,id) {
  const high=smoothstep(18,45,p.head.y), t=p.fx.flourish, phase=p.tail.phase;
  const lift=(p.chest.y-24)*0.23;
  if (id==='bee') {
    const hover=high*(10+3.5*sin(phase*2));
    p.head.y=21+high*24+hover;
    p.head.z*=0.53;
    p.chest.y=20+hover+lift; p.chest.z=0;
    p.pelvis.y=p.chest.y; p.pelvis.z=-9;
  } else if (id==='gecko') {
    p.chest.y=18+5*high+lift; p.chest.z=0;
    p.pelvis.y=p.chest.y-4; p.pelvis.z=-5;
    p.head.x+=sin(phase)*1.5;
    p.head.y=23+29*high+lift;
    p.head.z=17-13*high+p.head.z*0.32;
  } else {
    const snail=id==='snail', turtle=id==='turtle';
    p.chest.y=(snail?11:turtle?15:16)+lift;
    p.chest.z=7;
    p.pelvis.y=p.chest.y; p.pelvis.z=-15;
    p.head.y=19+high*(snail?27:id==='chameleon'?14:9)+lift;
    p.head.z=24+p.head.z*0.45;
    if (turtle) {p.head.z-=27*t; p.head.y-=8*t;}
    if (snail) {p.head.z-=7*t; p.head.y-=5*t; p.head.pitch-=0.19*high;}
  }
}

function stroke(s,part,a,b,r,steps=6) {
  for (let i=0;i<=steps;i++) addBall(s,lerp3(a,b,i/steps),r,part);
}

function snail(s,h,b,p,j,rig) {
  const ripple=sin(p.tail.phase);
  oval(s,BASE,b,0,-2,-10,16,8,36+2*ripple);
  oval(s,WHITE,b,0,-5,-10,15.8,5.4,36+2*ripple);
  const neck=b.at(0,-1,14);
  for(let i=0;i<=14;i++) {
    const t=i/14;
    addBall(s,bez3(neck,b.at(0,4,29),h.at(0,-6,0),t),11.8-2.7*t,BASE);
  }
  const shell=b.offset(0,19,-17+2*ripple,0,-0.1*ripple);
  rig.patternFrame=shell;
  oval(s,PART_PATTERN,shell,0,0,0,19,24,23);
  for (const d of sides) {
    const end=j[d>0?'antennaL':'antennaR'];
    const k=1-0.9*p.fx.flourish;
    const start=h.at(d*7,12,2),bend=h.at(d*(7+4*k),12+k*(29+2*d*ripple),3+5*k);
    for(let i=0;i<=14;i++) addBall(s,bez3(start,bend,end,i/14),1.96,BASE);
    addBall(s,end,2.43,BASE);
  }
}

function bee(s,h,b,p,j,rig) {
  const body=b.offset(0,-2,-6,0,0.12);
  rig.patternFrame=body;
  oval(s,PART_PATTERN,body,0,0,0,20,20,20);
  oval(s,MARK,body,0,-13,-13,3,3.5,7);
  for(const d of sides) {
    const arm=p[d>0?'legFL':'legFR'];
    const wing=beeWing(b,p,d);
    oval(s,BIB,wing,0,14,0,10,18,4.8);
    oval(s,BIB,wing,d*9,10,0,8.2,12,4.1);
    oval(s,BASE,body,d*11,3+0.29*arm.y,16,5,5.8,5);
    oval(s,MARK,body,d*7,-18,2,3.4,4.8,3.7);
    const tip=j[d>0?'antennaL':'antennaR'];
    stroke(s,MARK,h.at(d*8,15,2),tip,1.28,10);
    addBall(s,tip,3.5,MARK);
  }
}

function turtle(s,b,rig) {
  const shell=b.offset(0,2,-12);
  oval(s,BIB,shell,0,-3,0,24.6,12.6,28);
  rig.patternFrame=shell;
  oval(s,PART_PATTERN,shell,0,0,0,24,22,27);
  oval(s,BASE,shell,0,-6,-27,4,4,10);
}

function gecko(s,h,b,p,rig) {
  const j=rig.joints;
  rig.patternFrame=b;
  // A pear-shaped trunk, short free arms and two weight-bearing feet.
  oval(s,PART_PATTERN,b,0,-1,0,18.5,18,16);
  oval(s,BASE,b,0,9,1,14.7,14,13.3);
  oval(s,BIB,b,0,-1,5,16.3,16.5,13);
  stroke(s,BASE,b.at(0,10,1),h.at(0,-8,-5),10);
  for (const d of sides) {
    oval(s,PART_SKULL,h,d*10.6,11,1,8.7,10.5,11.5);
    const arm='arm'+(d>0?'L':'R'),leg='legB'+(d>0?'L':'R');
    stroke(s,BASE,j[arm],j[arm+'Elbow'],3.8);
    stroke(s,BASE,j[arm+'Elbow'],j[arm+'Hand'],3.4);
    stroke(s,BASE,j[leg],j[leg+'Knee'],5);
    stroke(s,BASE,j[leg+'Knee'],j[leg+'Toe'],4.1);
    oval(s,BASE,frame(j[leg+'Toe'],b.axes),0,0,1,4.5,4.3,6.2);
  }
  for(let i=0;i<=31;i++) {
    const t=i/31;
    addBall(s,j['coil'+i],7.2+1.3*sin(t*PI)-5.9*t*t,PART_PATTERN);
  }
}

function chameleon(s,h,b,p,rig) {
  const phase=p.tail.phase,j=rig.joints;
  rig.patternFrame=b;
  oval(s,PART_PATTERN,b,0,3,-11,17,19,29);
  oval(s,BIB,b,0,-6,-9,15.5,10.6,26.5);
  oval(s,BASE,h.offset(0,11,-7,0,-0.43),0,0,0,12,12,9.5);
  for (const d of sides) {
    const eye=h.offset(d*12,3,15,d*0.61);
    const focus=p.fx.flourish;
    const x=0.56*p.eyes.lookX+0.68*sin(phase+d*1.7)*(1-focus)-d*0.72*focus;
    const y=0.46*p.eyes.lookY+0.47*cos(phase*2+d);
    const k=p.eyes.open*(1-p.eyes.happy);
    if (k>0.26) {
      const socket=frame(eye.at(0,0,0.48),eye.axes,eye.scale*1.29);
      socketEye(s,rig,'chameleon',d,socket,k,WHITE,PUPIL,x/1.29,y/1.29);
    } else oval(s,INK,eye,0,0,1.15,4.6,0.88,0.9);
  }
  for(let i=0;i<=18;i++) {
    const t=i/18;
    ball(s,b,0,8+12.9*sin(t*PI/2),-26-28*t,12-7.2*t,BASE);
  }
  for(let i=0;i<=65;i++) addBall(s,j['coil'+i],4.9-3.1*i/65,BASE);
}

function lizard(s,h,b,p,curled,rig) {
  if (curled) chameleon(s,h,b,p,rig);
  else gecko(s,h,b,p,rig);
  const t=p.fx.flourish;
  if(t>0.01) {
    const a=h.at(0,-6,20);
    const tip=curled?h.at(0,-6,20+54*t):h.at(1,-6+9*t,21);
    const ctrl=h.at(0,curled?-10:0,curled?22+25*t:32);
    for(let i=0;i<=32;i++) addBall(s,bez3(a,ctrl,tip,i/32),1.7,PINK);
    addBall(s,tip,3.5,PINK);
  }
}

function crawler(s,h,b,p,id,rig) {
  const j=rig.joints;
  const turtlePet=id==='turtle';
  stroke(s,BASE,b.at(0,2,1),h.at(0,-5,-7),11);
  if(turtlePet) oval(s,BIB,h,0,-9,5,19,8.8,14);
  for(const d of sides) for(const front of [true,false]) {
    const name=(front?'legF':'legB')+(d>0?'L':'R');
    const elbow=j[name+'Knee'],foot=j[name+'Toe'];
    stroke(s,BASE,j[name],elbow,6);
    stroke(s,BASE,elbow,foot,4.5);
    addBall(s,foot,5,BASE);
    if (!turtlePet) for(let i=-1;i<=1;i++) {
      const toe=frame(foot,b.axes).offset(d*3,-1,i*3,d*(1.1-0.6*i));
      oval(s,BIB,toe,0,0,2,1.8,1.7,4);
    }
  }
  if (turtlePet) turtle(s,b,rig);
  else lizard(s,h,b,p,id==='chameleon',rig);
}

export function buildGarden(s,rig,id) {
  const h=frame(rig.head,rig.faceAxes,rig.headSize), b=frame(rig.chest,rig.axes.root);
  rig.noFeet=true;
  rig.neckGeom.bodyBalls.push({c:b.origin,r:id==='bee'?17:14});
  const p=rig.pose,j=rig.joints;
  if(id==='snail') snail(s,h,b,p,j,rig);
  else if(id==='bee') bee(s,h,b,p,j,rig);
  else if(id==='gecko') lizard(s,h,b,p,false,rig);
  else crawler(s,h,b,p,id,rig);
}
