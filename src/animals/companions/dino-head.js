import {oval} from '../../accessories/geometry.js';
import {addSurfacePatch} from '../../engine/render/surface.js';
import {addPupil} from '../../engine/render/matte-eye.js';
import {TAU, V3, clamp, cross3, lerp3, smoothstep, sub3} from '../../engine/math.js';

const BASE=60, BIB=62, INK=63, PINK=64, RIM=65;
const {abs,asin,atan2,cos,hypot,max,PI,sin}=Math;
const around=96, rows=15, quarter=PI/2;

const mouthEdge=a=>smoothstep(1.82,1.56,abs(a));
const scallop=a=>1.6*asin(0.94*cos(15*a))/asin(0.94)*mouthEdge(a);

function shell(a,latitude,open=0) {
  const front=cos(a), height=sin(latitude), radius=cos(latitude);
  const side=sin(a);
  const width=radius*(abs(side)**2.25+abs(front)**2.25)**(-1/2.25);
  const fullness=(radius**2.7+abs(height)**2.7)**(-1/2.7);
  const brow=1.7*smoothstep(0.48,0.06,abs(abs(a)-1.00))*
    smoothstep(0.38,0.05,abs(latitude-0.77));
  const jaw=latitude<=0 ? open*smoothstep(-0.22,0.85,front)*radius : 0;
  // Both lips follow the same rounded teeth when closed.
  const teeth=scallop(a)*smoothstep(0.35,0.08,abs(latitude));
  const mouth=4.4*smoothstep(0.95,-0.17,front)*smoothstep(-0.92,-0.17,front);
  const muzzleFront=max(0,front);
  const snout=5*height*height*radius*muzzleFront**2;
  // Fill the nose bridge and front of the chin, tapering the change into the forehead.
  const noseProfile=3.4*muzzleFront**4*smoothstep(-0.74,-0.16,latitude)*smoothstep(1.02,0.31,latitude);
  return V3(
    (19.6+0.45*brow-jaw)*side*width*fullness,
    -7.2+radius*mouth+teeth+(height>=0 ? 26*height*fullness+brow : 10.2*height*fullness)-17*jaw,
    3+23.6*front*width*fullness-7.5*smoothstep(0,1,height)+snout+noseProfile-3.8*jaw
  );
}

function onCrown(h,a,lat) {
  const p=shell(a,lat);
  const across=sub3(shell(a+0.005,lat),shell(a-0.005,lat));
  const up=sub3(shell(a,lat+0.005),shell(a,lat-0.005));
  const n=cross3(across,up);
  return h.offset(p.x,p.y,p.z,atan2(n.x,n.z),-atan2(n.y,hypot(n.x,n.z)));
}

export function drawDinoHead(s,rig,h) {
  const {eyes,mouth}=rig.pose;
  const open=clamp(mouth.open);
  const lift=a=>0.025*mouthEdge(a);
  const drop=a=>0.053*mouthEdge(a);
  const angle=u=>TAU*(u-0.5);
  const lining=(a,t)=>{
    const p=lerp3(shell(a,lift(a)),shell(a,-drop(a),open),t);
    const inset=2.4*open*sin(PI*t)*smoothstep(1.86,0.82,abs(a));
    return V3(p.x-inset*sin(a),p.y,p.z-inset*cos(a));
  };
  const patch=(part,columns,height,point)=>addSurfacePatch(s,part,columns,height,(u,t)=>{
    const p=point(u,t);
    return h.at(p.x,p.y,p.z);
  });
  patch(BASE,around,rows,(u,t)=>{
    const a=angle(u);
    return shell(a,lift(a)+(quarter-lift(a))*t);
  });
  const lower=(a,t)=>{
    const limit=drop(a);
    return shell(a,-(limit+(quarter-limit)*t),open);
  };
  // Match the azimuth samples on either side of the color boundary and lip.
  const first=16,last=around-first;
  for(const [start,end,part] of [[0,first,BASE],[first,last,BIB],[last,around,BASE]]) {
    patch(part,end-start,rows,(u,t)=>lower(angle((start+(end-start)*u)/around),t));
  }
  patch(INK,around,4,(u,t)=>lining(angle(u),t));
  if(open>0.12) patch(PINK,20,4,(u,t)=>{
    const a=(2*u-1)*0.54;
    const center=0.73, half=0.15*sin(PI*u)*smoothstep(0.12,0.66,open);
    const p=lining(a,center+(2*t-1)*half);
    return V3(p.x+0.8*sin(a),p.y-scallop(a),p.z+0.8*cos(a));
  });
  const center=lining(0,0.42);
  rig.mouthOrigin=h.at(center.x,center.y,center.z);
  const scale=h.scale;
  rig.neckGeom.headOvals=[
    {cy:3*scale,cz:-5*scale,rx:19.8*scale,ry:16.8*scale,rz:16.8*scale},
    {cy:-4*scale,cz:11.6*scale,rx:16.4*scale,ry:11*scale,rz:18.4*scale}
  ];

  for(const side of [-1,1]) {
    const nostril=onCrown(h,side*0.49,0.43);
    const tilted=nostril.offset(0,0,0,0,0,side*0.38);
    oval(s,INK,tilted,0,0,-0.12,0.85,1.33,0.57);

    const eye=onCrown(h,side*0.98,0.49);
    const blink=clamp(eyes.open)*(1-0.38*clamp(eyes.happy));
    if(eyes.dizzy>0.25) {
      for(let i=0;i<=16;i++) {
        const t=i/16, a=2*TAU*t;
        oval(s,INK,eye,2.8*t*cos(a),3.1*t*sin(a),0.2,0.57,0.57,0.55);
      }
    } else if(blink<0.24 || eyes.happy>0.71) {
      for(let i=-5;i<=5;i++) {
        const u=i/5;
        const y=(eyes.happy>0.4?0.95:-0.64)*(1-u*u);
        oval(s,INK,eye,2.8*u,y,-0.19*u*u,0.75,0.72,0.58);
      }
    } else {
      // A fine eyelid rim follows the bean-shaped matte pupil through a blink.
      oval(s,RIM,eye,0,0,-0.27,3.66,4.48*blink,0.88);
      const pupil=eye.offset(clamp(eyes.lookX,-1,1)*0.73,clamp(eyes.lookY,-1,1)*0.52*blink,0.05);
      addPupil(s,rig,side,pupil.origin,pupil.axes,3.22*scale,4.03*blink*scale,0.94*scale);
    }
  }
}
