import {add3, xfAxesXYZ, smoothstep, TAU, frac} from '../math.js';
const {sin,cos} = Math;

// Apply only to the isolated sprite blit, leaving the ground and other pets untouched.
export function sootFilter(c,{soot,heat}) {
  if (soot) c.filter='grayscale('+soot+') brightness('+(1-soot*(0.7+0.21*heat))+')';
}

function oval(c,x,y,w,h,color) {
  c.beginPath();
  c.ellipse(x,y,w,h,0,0,TAU);
  c.fillStyle=color;
  c.fill();
}

function flame(c,x,y,k,t) {
  c.save();
  c.translate(x,y);
  c.scale(k,k);
  for (const color of ['#ee5726','#ffac26','#fff49c']) {
    const wave=3*sin(t*18+x);
    c.beginPath();
    c.moveTo(-5,0);
    c.bezierCurveTo(-10,-6,-2,-10,-4+wave,-19);
    c.quadraticCurveTo(3+wave,-14,3,-8);
    c.lineTo(6,-12);
    c.bezierCurveTo(9,-7,9,5,-5,0);
    c.fillStyle=color;
    c.fill();
    c.scale(0.69,0.67);
  }
  c.restore();
}

export function drawFireJet(c,rig,fx) {
  const mouth=rig.mouthOrigin ?? add3(rig.head,xfAxesXYZ(rig.faceAxes,0,-13,26));
  const yaw=fx.jetYaw ?? rig.pose.root.yaw, dx=sin(yaw), dy=cos(yaw);
  const t=fx.jetTime;
  c.save();
  c.translate(mouth.x,mouth.y);
  c.rotate(Math.atan2(dy,dx));
  c.globalAlpha*=fx.jet;
  for (let layer=0;layer<3;layer++) {
    const n=fx.reach*(1-0.13*layer);
    for (let i=0;i<=26;i++) {
      const q=i/26, heat=(1-layer*0.29)*fx.jet;
      const radius=(5+q*21+q*3*sin(i*1.6-27*t))*heat;
      oval(c,q*n,3*q*sin(i*0.76-20*t),radius*1.3,radius,['#ef5429','#ffac28','#fff392'][layer]);
    }
  }
  for (let i=0;i<9;i++) {
    const q=frac(2*t+i*0.31);
    oval(c,fx.reach*q,(i%2?-1:1)*(9+23*q),4*(1-q),1.6*(1-q),'#ff8e1b');
  }
  c.restore();
}

export function drawSinged(c,rig,fx) {
  const {joints:j,axes:a}=rig, h=j.head;
  const t=fx.age;
  c.save();
  c.globalAlpha*=fx.soot;
  // Prefer the actual pupils, including eyes on the rim of a crab's shell.
  c.save();
  c.globalAlpha*=smoothstep(0.13,0.31,t)*smoothstep(0,0.5,a.head.nose.z);
  for (const d of [-1,1]) {
    const lift=fx.eyeLift ?? 0;
    const eye=rig.sootEyes?.[d] ?? j[d>0?'leftEye':'rightEye'] ?? j[d>0?'eyeL':'eyeR'] ??
      add3(h,xfAxesXYZ(a.head,d*8.6,1.33+lift,19));
    oval(c,eye.x,eye.y,5.8,6.4,'#292329');
    oval(c,eye.x,eye.y,5.1,5.7,'#fffdf4');
    oval(c,eye.x-d*0.8,eye.y-0.55,2.55,3.05,'#19171c');
  }
  c.restore();
  if (fx.heat>0.64) {
    const body=j.spine ?? j.body ?? j.chest;
    const k=fx.heat*(1-smoothstep(3.5,6.2,t));
    flame(c,body.x-16,body.y-6,k,t);
    if (fx.heat>0.83) flame(c,body.x+16,body.y-1,k*0.7,t+1);
  }
  if (fx.heat>0.36 && t<10) {
    const smoke = 1-smoothstep(6,10,t);
    for (let i=0;i<4;i++) {
      const q=frac(t*0.95+i/4);
      c.save();
      c.globalAlpha*=0.75*(1-q)*smoke;
      oval(c,h.x+sin(q*7+t*4)*6,h.y-20-40*q,4+5*q,4+6*q,'#635d62');
      c.restore();
    }
  }
  c.restore();
}
