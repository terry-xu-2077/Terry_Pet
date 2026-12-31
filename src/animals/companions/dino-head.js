import {oval} from '../../accessories/geometry.js';
import {addPupil} from '../../engine/render/matte-eye.js';
import {PART_PATTERN} from '../cat/parts.js';
import {addSurfacePatch} from '../../engine/render/surface.js';
import {TAU, V3, bump, clamp, cross3, lerp3, sampleSpline, smoothstep, sub3} from '../../engine/math.js';

const BASE=60, MARK=61, BIB=62, INK=63, PINK=64, WHITE=65, GUM=66;
const {abs,atan2,cos,hypot,max,PI,sin}=Math;
const columns=36, rows=48;

// Cross sections from the rounded back of the skull to the blunt nose.
// Each row describes depth, half width, brow, lip and underside heights.
const skull=[
  [-25,0,6,6,6],[-23,10,16,3,-5],[-18.5,17.5,23,2,-11],
  [-11,22.5,25,1,-14],[-3,23.5,24,1.3,-1],[4.2,21.4,22,-1,-2.4],
  [10,17.8,19.5,-2.6,-3.8],[15.8,16.5,18,-3.4,-4.5],
  [21.1,15.8,17.2,-3.9,-5],[25.7,14,14.7,-4.2,-5.3],
  [29.1,10.4,10.1,-4.3,-5.4],[31.2,0,-4.1,-4.1,-4.1]
];
const mandible=[
  [-13,0,-5,-5,-5],[-10,14,-1,-1,-11],[-6,20,0,0,-14.6],
  ...skull.slice(4).map(([z,width,,lip],i)=>[z,width*0.995,lip-0.5,lip-0.5,
    [-16.6,-17.2,-17,-16.3,-15.1,-13,-10,-4.6][i]])
];

function loft(stations) {
  const isSkull=stations===skull;
  const profile=stations.map(([z,w,top])=>V3(w,top,z));
  const edges=stations.map(([, , ,lip,base])=>V3(lip,base,0));
  return (t,a,upper)=>{
    const {x:width,y:top,z}=sampleSpline(profile,t);
    const {x:lip,y:base}=sampleSpline(edges,t);
    const across=sin(a), crown=cos(a);
    const brow=isSkull && upper ? 7*bump(z,0,17)*bump(abs(a),0.57,0.54) : 0;
    const arch=upper ? crown**0.84 : crown;
    const nose=isSkull && upper ? 1.55*bump(z,29.4,1.8)*crown : 0;
    // Recess the upper face between the brow and cheek so both eyes read from the front.
    const socket=isSkull && upper ? 0.115*bump(z,1,15)*bump(abs(a),0.89,0.56) : 0;
    return V3(max(0,width)*across*(1-socket),lip+(upper?top-lip:base-lip)*arch+brow,z+nose);
  };
}

const cranium=loft(skull), chin=loft(mandible);
const hinge=V3(0,0,-4.1);

export function dinoJawFrame(head,open) {
  return head.offset(0,hinge.y,hinge.z,0,0.48*clamp(open));
}

export function dinoJawTip(jaw) {
  return inJaw(jaw,chin(1,0,false));
}

const section=u=>PI*(u-0.5);
const inHead=(h,p)=>h.at(p.x,p.y,p.z);
const inJaw=(jaw,p)=>jaw.at(p.x-hinge.x,p.y-hinge.y,p.z-hinge.z);

function onSurface(h,t,a) {
  const p=cranium(t,a,true);
  const side=sub3(cranium(t,a+0.005,true),cranium(t,a-0.005,true));
  const depth=sub3(cranium(t+0.005,a,true),cranium(t-0.005,a,true));
  const n=cross3(depth,side);
  return h.offset(p.x,p.y,p.z,atan2(n.x,n.z),-atan2(n.y,hypot(n.x,n.z)));
}

export function drawDinoHead(s,rig,h) {
  const {eyes,mouth}=rig.pose, open=clamp(mouth.open), jaw=rig.jaw;
  const place=p=>inHead(h,p), jawPlace=p=>inJaw(jaw,p);
  const patch=(part,n,m,point,transform=place)=>
    addSurfacePatch(s,part,n,m,(u,t)=>transform(point(u,t)));

  patch(BASE,columns,rows,(u,t)=>cranium(t,section(u),true));
  // The back half closes the cranium. The forward underside is the palate.
  const back=4/11;
  patch(BASE,columns,18,(u,t)=>cranium(t*back,section(u),false));
  patch(open>0.12?GUM:INK,columns,30,(u,t)=>cranium(back+(1-back)*t,section(u),false));

  // The mandible is a complete, separate loft. Its top and bottom share the rim.
  patch(BIB,columns,34,(u,t)=>chin(t,section(u),false),jawPlace);
  // Keep the airbrushed colour centred on the moving jaw floor.
  rig.patternFrame=jaw.offset(0,0,25);
  patch(open>0.12?PART_PATTERN:INK,columns,34,(u,t)=>chin(t,section(u),true),jawPlace);

  // A short upper-lip crease follows the lateral rim toward the corner.
  for(const d of [-1,1]) {
    patch(INK,20,2,(u,t)=>{
      const p=cranium(0.364+0.55*u,d*PI/2,true);
      const taper=smoothstep(0,0.17,u)*smoothstep(1,0.81,u);
      return V3(p.x+d*0.16,p.y+(t-0.4)*1.35*taper,p.z);
    });
  }

  if(open>0.12) {
    const show=smoothstep(0.12,0.52,open);
    for(const x of [-10.2,-3.5,3.5,10.2]) {
      const side=abs(x)>6;
      oval(s,WHITE,h,x,-4.9-1.7*show,side?26:29.3,2.65,2.75*show,2.2);
    }
    for(const d of [-1,1]) oval(s,WHITE,h,d*14.2,-4.2-1.3*show,18,1.85,2.85*show,2.6);
  }

  const lip=V3(0,-3.6,27.6);
  rig.mouthOrigin=lerp3(place(lip),jawPlace(lip),0.46);
  const scale=h.scale;
  rig.neckGeom.headOvals=[
    {cy:3*scale,cz:-6*scale,rx:22*scale,ry:21.5*scale,rz:17.8*scale},
    {cy:1*scale,cz:12*scale,rx:19*scale,ry:17*scale,rz:18.3*scale}
  ];

  for(const d of [-1,1]) {
    for(const [t,a,r] of [[0.196,0.74,3.7],[0.164,1.13,3.45],[0.143,1.48,2.8]]) {
      oval(s,MARK,onSurface(h,t,d*a),0,0,-0.2,r,r*0.9,0.9);
    }
    const nostril=onSurface(h,0.891,d*0.52).offset(0,0,0,0,0,-d*0.94);
    oval(s,INK,nostril,0,0,0.06,0.95,1.72,0.65);

    const cheek=onSurface(h,0.311,d*1.345);
    oval(s,PINK,cheek,0,0,0,5.2,3.65,0.92);
    const anchor=cranium(0.368,d*0.907,true);
    const eye=h.offset(anchor.x,anchor.y,anchor.z,d*0.89,-0.31);
    const blink=clamp(eyes.open)*(1-0.38*clamp(eyes.happy));
    if(eyes.dizzy>0.25) {
      for(let i=0;i<=16;i++) {
        const t=i/16, a=2*TAU*t;
        oval(s,INK,eye,2.8*t*cos(a),3.1*t*sin(a),0.78,0.57,0.57,0.55);
      }
    } else if(blink<0.24 || eyes.happy>0.71) {
      for(let i=-5;i<=5;i++) {
        const u=i/5;
        const y=(eyes.happy>0.4?0.95:-0.64)*(1-u*u);
        oval(s,INK,eye,2.8*u,y,0.77-0.19*u*u,0.75,0.72,0.58);
      }
    } else {
      const x=clamp(eyes.lookX,-1,1)*0.7,y=clamp(eyes.lookY,-1,1)*0.5;
      const radius=4.1*scale;
      addPupil(s,rig,d,eye.at(x,y,0.35),eye.axes,radius,radius*blink,radius);
    }
  }
}
