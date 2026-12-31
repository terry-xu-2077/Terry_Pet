import {blend32} from '../../engine/render/color.js';
import {PART_PATTERN,PART_LEG,PART_TIP} from '../cat/parts.js';
import {frame,oval,ball} from '../../accessories/geometry.js';
import {addBall} from '../../engine/render/surface.js';
import {lerp3,bez3,clamp,sampleSpline,mix,smoothstep} from '../../engine/math.js';
import {drawDinoHead} from './dino-head.js';
import {drawDinoBody} from './dino-body.js';
import {DINO_TAIL_SEGMENTS} from './dino.js';
import {canine} from './locomotion.js';

const {sin,cos,abs,max,hypot} = Math;
const BASE=60, MARK=61, BIB=62, INK=63, PINK=64, WHITE=65, LIP=66;
const sides = [-1,1];
const blaze = new Set(['corgi','beagle','borderCollie']);
const upright = new Set(['shiba','corgi','husky','borderCollie']);

export function companionCoat(id,[base,mark,bib,ink,pink,white,gum],dog,garden) {
  return {
    companion:true,orbitEyes:id==='chameleon'||id==='crab',customHead:id==='dino',customEars:!upright.has(id),customTail:true,headOnly:garden||id==='cornSnake'||id==='dino',
    customLegs:true,ear:mark,earHeight:id==='corgi'?1.32:0.93,
    bodyWidth:id==='dachshund'?0.84:id==='lamb'?1.13:1,
    head(x,y,z) {
      const a = abs(x);
      if (id==='raccoon' && z>1) {
        const m=hypot((a-11)/10.4,(y-1.7+0.28*(a-10))/6.5);
        if(m<1) return mark;
        if(m<1.33 || y<-3) return bib;
      }
      if (id==='lamb') return mark;
      if (id==='borderCollie' && z>4 && hypot(a-10,1.7*(y-8))<3.1) return white;
      if ((id==='crab'||id==='snail'||id==='bee') && z>4 &&
          hypot(a-13.6,1.72*(y+(id==='crab'?-3:3.6)))<3.9) return pink;
      if (id==='gecko') {
        if (y < -5.1+0.003*a*a) return bib;
        if (z>4 && hypot(a-18,1.48*(y-2))<2.6) return mark;
        if (y>9 && hypot(a-6,z+3)<3.4) return mark;
      }
      if (id==='chameleon' && y < -8+0.007*a*a) return bib;
      if (id==='cornSnake' && y>5 && hypot(0.82*x,z+2)<9) return mark;
      if (id==='dalmatian' && hypot(x+12,y-5)<8) return mark;
      if (z>1) {
        if (blaze.has(id) && a<3+max(0,4-y)*0.55) return bib;
        if (id==='husky' && y<8-0.05*(a-10)**2) return bib;
        if ((id==='shiba'||id==='dachshund') && hypot(a-9,1.6*(y-7))<3.3) return bib;
        if (dog && y < -5+0.15*a) return bib;
      }
      return base;
    },
    // Coordinates in the actual shell, trunk or coil frame, before velvet lighting.
    pattern(x,y,z) {
      if (id==='dino') {
        const r=hypot(x/16,z/14);
        return blend32(pink,gum,smoothstep(0.69,0.82,r));
      }
      if (id==='turtle') {
        if(y<1.6) return bib;
        const seam=abs(y-14.8)<1.12 || (y<15 && abs(sin(4*Math.atan2(x,z)))*hypot(x,z)<4.1);
        return seam ? blend32(mark,ink,0.52) : mark;
      }
      if (id==='gecko') {
        if(z < -16) return cos((z+20)*0.53)>0.45 ? mark : base;
        if(abs(x)>9 && (hypot(y-6,z+7)<2.8 || hypot(y-3,z-1)<2.15 || hypot(y+3,z+5)<1.8)) return mark;
        return base;
      }
      if (id==='chameleon') {
        if (y < -9) return bib;
        const v=(z-0.23*y+28)/11;
        return y>3 && abs(v-Math.round(v))<0.016*(y-3) ? mark : base;
      }
      if (id==='bee') return abs(y-1)<3.6 || abs(y+10)<3.4 ? mark : base;
      if (id==='snail') {
        const r=hypot(y/24,z/23);
        const a=Math.atan2(y/24,z/23)+1.2+(r-0.82)*12.9;
        return r<0.92 && (r<0.09 || cos(a)>0.54) ? bib : mark;
      }
      const t=clamp((8-z)/91),r=10-8*t**3;
      const h=(y-10+8*t**3)/r;
      if(h < -0.38) return bib;
      return cos(52.36*t)>1.3-2*h ? mark : base;
    },
    body(u,h,x) {
      if (id==='beagle' && h>0 && u<0.85) return mark;
      if (id==='dalmatian' && sin(16*u+0.22*x)*cos(0.37*h+0.22*x)>0.57) return mark;
      return dog && (h < -9 || (u>1.02 && h<0)) ? bib : base;
    },
    leg:h => h<5 ? bib : base
  };
}

function puppy(s,rig,id,h) {
  const p = rig.pose, open = clamp(p.mouth.open);
  const long = id==='dachshund';
  for (const d of sides) {
    if (!upright.has(id)) {
      const bounce = (d>0?p.earL:p.earR).pitch*(1-rig.tuck);
      const ear = h.offset(d*(21-4*rig.tuck),3,1,0,0.21+bounce,-d*(.23+.72*rig.tuck));
      oval(s,id==='beagle'?BASE:MARK,ear,0,0,0,7.6,long?17:14.5,10);
      if (id==='poodle') for (let i=0;i<4;i++) ball(s,ear,d*3,-7+4*i,5,6,MARK);
    }
    oval(s,BIB,h,3.3*d,-5.9,18,6.2,5.2,long?11:7.2);
  }
  if (id==='poodle') for (let i=-2;i<=2;i++) ball(s,h,7*i,14-1.5*i*i,6,8.5,BASE);
  const z = long?28:24.6;
  const small=id==='poodle'||id==='corgi';
  const grin=id==='shiba'||id==='borderCollie';
  oval(s,INK,h,0,-2.7,z,small?3.5:long?4.9:4.25,small?2.4:2.95,2.8);
  for(let i=-7;i<=7;i++) {
    const u=i/7,smile=grin?2.6*u*u:1.2*(2*abs(u)-1)**2;
    ball(s,h,6*u,-8.5+smile,z+0.45-0.6*u*u,0.73,INK);
  }
  oval(s,INK,h,0,-8.5-1.7*open,z-0.25,3.8+0.85*open,0.57+3.5*open,0.76+0.82*open);
  const tongue=clamp(p.mouth.tongue);
  if(tongue>0.01) {
    const base=h.offset(0,-8.9-1.8*open-2.4*tongue,z+0.25+1.5*tongue,0,-0.3);
    oval(s,PINK,base,0,0,0,3.05*Math.sqrt(tongue),3.85*tongue,1.25*tongue);
  }
  if (id==='corgi') {
    addBall(s,rig.dogTail[0],6.4,BIB);
    return addBall(s,rig.dogTail[1],4.2,BIB);
  }
  const curl = id==='shiba' || id==='husky';
  for (let i=0;i<=19;i++) {
    const t=i/19;
    const r=curl ? 6.8 : id==='poodle' ? (i===19?8:3) : long ? 3-t : 4+3*sin(t*3.14);
    addBall(s,sampleSpline(rig.dogTail,t),r,t>0.71?BIB:BASE);
  }
}

function serpent(s,rig,h) {
  rig.noFeet=true;
  const root=frame(rig.joints.root,rig.axes.root);
  const start=h.at(0,-6,-6), last=rig.joints.coil0, bend=lerp3(start,last,.57);
  for (let i=0;i<=12;i++) {
    const c=bez3(start,bend,last,i/12);
    addBall(s,c,10,BASE);
    rig.neckGeom.bodyBalls.push({c,r:10});
  }
  rig.patternFrame=root;
  for (let i=0;i<=50;i++) {
    const t=i/50, r=10-8*t**3;
    const c=rig.joints['coil'+i];
    addBall(s,c,r,PART_PATTERN);
  }
  oval(s,BIB,h,0,-8,10,17,8,12);
  const flick=rig.pose.fx.flourish;
  if(flick>.015){
    const length=15*flick;
    oval(s,PINK,h,0,-6.5,21+length/2,1,.85,length/2+1);
    for(const d of sides)oval(s,PINK,h.offset(0,-6.5,21+length,d*.49),0,0,1.5,.72,.6,2.3*flick);
  }
}

export function buildMammalLegs(s,rig,id) {
  const lamb=id==='lamb', rabbit=id==='rabbit', raccoon=id==='raccoon';
  const dog=canine[id];
  for(const [i,leg] of Object.values(rig.legs).entries()){
    const rear=i>=2,part=PART_LEG+i,foot=PART_TIP+i;
    if (dog) {
      buildDogLeg(s,rig,leg,rear,part,foot,dog[0]);
      continue;
    }
    // Keep the skeletal pivots inside a continuous plush silhouette. The
    // thicker upper leg blends into the shoulder/haunch instead of forming
    // a separate knuckle, even when the joint reaches maximum flexion.
    const root=lerp3(leg.hip,rear?rig.pelvis:rig.chest,.19);
    const thigh=lamb?6.2:rabbit&&rear?10.6:rear?9.3:8.4;
    const joint=lamb?3.55:rabbit&&rear?7.2:rear?6.2:5.7;
    const end=lamb?2.2:rabbit&&rear?3.7:raccoon?3.45:4.05;
    const bend=lerp3(lerp3(root,leg.ankle,.5),leg.knee,lamb?.94:rear?1.04:.78);
    const heel=lerp3(leg.ankle,leg.paw,rear?.2:0);
    for(let j=0;j<=18;j++){
      const t=j/18;
      const radius=thigh*(1-t)**2+2*joint*t*(1-t)+end*t*t;
      addBall(s,bez3(root,bend,heel,t),radius,part);
    }
    if(rear||lamb)for(let j=1;j<=6;j++){
      addBall(s,lerp3(heel,leg.paw,j/6),end,part);
    }
    const pad=frame(leg.paw,leg.axes);
    if(lamb){
      for(const d of [-1,1])oval(s,INK,pad,d*1.45,-.6,.65,1.45,2.8,3.3);
    }else if(rabbit&&rear)oval(s,foot,pad,0,-.5,2.4,4.8,3.3,7.6);
    else {
      oval(s,foot,pad,0,-.3,1.2,raccoon?4:5,4.2,raccoon?5:5.95);
      if(raccoon)for(let d=-2;d<=2;d++)oval(s,foot,pad,d*1.25,-1.1,4.4-.3*d*d,.92,1.1,2.25);
    }
  }
}

function buildDogLeg(s,rig,leg,rear,part,foot,height) {
  const root=lerp3(leg.hip,rear?rig.pelvis:rig.chest,.23);
  const upper=lerp3(leg.knee,root,.34);
  const heel=lerp3(leg.ankle,leg.paw,rear?.15:0);
  const lower=lerp3(leg.knee,heel,.37);
  const width=.8+.2*height;
  for(let i=0;i<=20;i++){
    const t=i/20;
    const center=t<.32 ? lerp3(root,upper,t/.32)
      : t<.69 ? bez3(upper,leg.knee,lower,(t-.32)/.37)
      : lerp3(lower,heel,(t-.69)/.31);
    const radius=mix(rear?10:8.9,rear?5.4:4.9,smoothstep(0,.63,t));
    addBall(s,center,width*mix(radius,rear?3.1:3.6,smoothstep(.54,1,t)),part);
  }
  if (rear) for(let i=1;i<=7;i++){
    const t=i/7;
    addBall(s,lerp3(heel,leg.paw,t),width*mix(3.1,3.8,t),part);
  }
  oval(s,foot,frame(leg.paw,leg.axes),0,-.35,.9,5.15*width,4.05,5.65*width);
}

function dinosaur(s,rig,h,rear) {
  drawDinoBody(s,rig);
  drawDinoHead(s,rig,h);
  for (const d of sides) {
    const {shoulder,elbow,hand}=rig.arms[d>0?'L':'R'];
    for(let i=0;i<=10;i++) addBall(s,bez3(shoulder,elbow,hand,i/10),4.8-0.155*i,BASE);
    const palm=frame(hand,rig.bodyAxes);
    for(const j of [-1,0,1]) {
      oval(s,BASE,palm,j*1.87,-1.8,1.94-.45*j*j,1.55,1.55,2.35);
    }

    const name=d>0?'legBL':'legBR';
    const {hip,knee,ankle,paw}=rig.legs[name];
    // Round thigh, recessed hock and narrow metatarsus.
    const sweep=(a,b,r0,r1,n)=>{
      for(let i=0;i<n;i++) {
        const t=i/n;
        addBall(s,lerp3(a,b,t),r0+(r1-r0)*t*t*(3-2*t),BASE);
      }
    };
    sweep(hip,knee,13.2,9.7,11);
    sweep(knee,ankle,9.7,5.45,12);
    sweep(ankle,paw,5.45,4.4,8);
    const foot=frame(paw,rig.axes[name+'Toe']);
    oval(s,BASE,foot,0,0.4,2,6.6,4.2,7);
    for(const j of [-1,0,1]) {
      const toe=foot.offset(j*4.45,-0.75,7-1.45*j*j,j*0.22);
      oval(s,BASE,toe,0,0,0,3.15,3,4.65);
      oval(s,WHITE,toe,0,-0.10,4.65,2.16,2.55,2.45);
    }
  }
  const tail=Array.from({length:DINO_TAIL_SEGMENTS+1},(_,i)=>rig.joints['tail'+i]);
  const radius=t=>2.3+12.6*(1-t)**0.85;
  for (let i=0;i<=28;i++) {
    const t=i/28;
    addBall(s,sampleSpline(tail,t),radius(t),BASE);
  }
  for (const t of [0.13,0.36,0.59]) {
    const c=sampleSpline(tail,t);
    oval(s,MARK,frame(c,rear.axes),0,radius(t)-1.65,0,3.05,4.35-2.4*t,5-2.4*t);
  }
}

export function buildFeatures(s,rig,id,dog) {
  const h=frame(rig.head,rig.faceAxes,rig.headSize), rear=frame(rig.hips,rig.axes.root);
  if (id==='raccoon') {
    for(const d of sides) {
      const ear=h.offset(16*d,14-5*rig.tuck,0,0,rig.pose[d>0?'earL':'earR'].pitch);
      ball(s,ear,0,0,0,7.9,BIB);
      oval(s,MARK,ear,0,0.4,4,5.7,5.5,4.4);
      oval(s,BIB,h,3*d,-5,18.8,6.4,5.6,5.1);
    }
    oval(s,INK,h,0,-2.8,23,3.9,2.85,2.35);
    oval(s,LIP,h,0,-7.3,23.4,2.8,1.15+2*rig.pose.mouth.open,1.1);
    for(let i=0;i<6;i++) for(let j=0;j<6;j++) {
      const t=(i+j/6)/6;
      addBall(s,lerp3(rig.joints['tail'+i],rig.joints['tail'+(i+1)],j/6),6.8+2.6*sin(t*3.14),i%2?MARK:BASE);
    }
    return;
  }
  if (dog) return puppy(s,rig,id,h);
  if (id==='cornSnake') return serpent(s,rig,h);
  if (id==='dino') return dinosaur(s,rig,h,rear);
  ball(s,rear,0,3,-15,8,WHITE);
  for (const d of sides) {
    const tilt=(d>0?rig.pose.earL:rig.pose.earR).pitch;
    if (id==='rabbit') {
      const ear=h.offset(d*10,14-5*rig.tuck,0,0,tilt-0.18,-d*(0.19+(d>0?rig.pose.earL:rig.pose.earR).splay));
      oval(s,BASE,ear,0,12,0,6.7,18,5);
      oval(s,MARK,ear,0,13,3.5,3.5,13,2.1);
    } else {
      oval(s,MARK,h.offset(d*22,3,0,0,tilt,-d*0.9),0,0,0,6,11,5);
      ball(s,h,d*19,11,0,8,BIB);
      ball(s,h,d*19,11,6,4.2,MARK);
      for (let i=0;i<6;i++) {
        const c=lerp3(rig.chest,rig.hips,i/5);
        ball(s,frame(c,rig.axes.root),d*11,8,0,10,BASE);
      }
    }
  }
  if (id==='lamb') for (let i=-2;i<=2;i++) ball(s,h,i*7,15-i*i,6,8,BASE);
  oval(s,id==='rabbit'?MARK:INK,h,0,-3,20,2.6,1.7,1.4);
  oval(s,INK,h,0,-5.5,19.6,0.65,1.5,0.78);
}
