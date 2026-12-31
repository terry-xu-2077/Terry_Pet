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

function stroke(s,part,a,b,r,steps=6) {
  for (let i=0;i<=steps;i++) addBall(s,lerp3(a,b,i/steps),r,part);
}

function snail(s,h,b,p,j,rig) {
  const ripple=sin(p.tail.phase),u=rig.tuck;
  oval(s,BASE,b,0,-2+6*u,-10-6*u,16,8,36+2*ripple-19*u);
  oval(s,WHITE,b,0,-5+6*u,-10-6*u,15.8,5.4,36+2*ripple-19*u);
  // Pedal waves travel beneath the shell while the shell glides forward.
  for(let i=0;i<=16;i++){
    const z=(-40+3*i)*(1-u)-16*u;
    const lift=p.fx.stride*(.5+.5*cos(p.tail.phase+z*.21))**5;
    oval(s,WHITE,b,0,-8+1.7*lift+8*u,z,12.4,2.4,5);
  }
  const neck=b.at(0,-1+8*u,14-17*u);
  for(let i=0;i<=14;i++) {
    const t=i/14;
    addBall(s,bez3(neck,b.at(0,4+10*u,29-34*u),h.at(0,-6,0),t),11.8-2.7*t,BASE);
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
    const wing=beeWing(b,p,d);
    oval(s,BIB,wing,0,14,0,10,18,4.8);
    oval(s,BIB,wing,d*9,10,0,8.2,12,4.1);
    for(let i=0;i<3;i++){
      const leg='bee'+(d>0?'L':'R')+i;
      stroke(s,MARK,j[leg],j[leg+'Knee'],1.8,5);
      stroke(s,MARK,j[leg+'Knee'],j[leg+'Toe'],1.4,5);
    }
    if(p.mouth.open>.02) oval(s,MARK,h,0,-9,19+3*p.mouth.open,1.6,1.5,4*p.mouth.open);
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
  oval(s,BASE,shell,0,-6,-27+16*rig.tuck,4,4,10);
}

function gecko(s,h,b,p,rig) {
  const j=rig.joints;
  const body=b.offset(0,0,-11);
  rig.patternFrame=body;
  oval(s,PART_PATTERN,body,0,0,0,16.5,10.2,26);
  oval(s,BIB,body,0,-5,2,13,5.8,19);
  stroke(s,BASE,b.at(0,0,2),h.at(0,-5,-7),8);
  for(const d of sides) oval(s,PART_SKULL,h,d*10.6,8,1,8.7,9.2,11.5);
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
    ball(s,b,0,8+12.9*sin(t*PI/2)*(1-rig.tuck),-26-28*t+36*t*rig.tuck,12-7.2*t,BASE);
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
  if(id!=='gecko') stroke(s,BASE,b.at(0,2,1),h.at(0,-5,-7),11);
  if(turtlePet) oval(s,BIB,h,0,-9,5,19,8.8,14);
  for(const d of sides) for(const front of [true,false]) {
    const name=(front?'legF':'legB')+(d>0?'L':'R');
    const elbow=j[name+'Knee'],foot=j[name+'Toe'];
    stroke(s,BASE,j[name],elbow,6);
    stroke(s,BASE,elbow,foot,4.5);
    addBall(s,foot,turtlePet?5:4.5,BASE);
    if (!turtlePet) for(let i=-1;i<=1;i++) {
      const toe=frame(foot,rig.footFrame.axes).offset(d*3,-2.7,i*2,d*(.65-.45*i));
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
  else crawler(s,h,b,p,id,rig);
}
