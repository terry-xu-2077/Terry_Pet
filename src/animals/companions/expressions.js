import {socketEye} from '../reptile-eye.js';
import {addPupil, PUPIL} from '../../engine/render/matte-eye.js';
import {frame,oval,ball} from '../../accessories/geometry.js';
import {clamp} from '../../engine/math.js';

const INK=63, PINK=64, WHITE=65, LIP=66;
const {sqrt,max}=Math;
// Eye spacing, height, semi-axes, cant and style. The pupil moves on the
// tangent plane of the cheek, so the profile still reads when the head turns.
const faces={
  bee:[9,1,2.2,3.05,0,'bean'], turtle:[11,1.8,4.4,4.5,0,'socket'],
  snail:[8.3,1.8,2.56,2.72,0,'bean'],
  gecko:[11.6,3.2,3.95,4.1,0,'socket'], cornSnake:[12,2.4,4.55,4.7,0,'socket'],
  dino:[10.8,7.25,4.7,4.85,0,'socket'],
  rabbit:[10.6,0.8,2.95,4.25,0,'ruby'],
  lamb:[10,1.7,3.55,1.9,-0.13,'sleepy'], raccoon:[9.6,1.8,3.1,3.55,0,'mask'],
  shiba:[10,2,3.1,1.7,0.27,'fox'], husky:[10,2.4,3.5,3.15,0.24,'pop'],
  corgi:[10,1.8,3.2,3.6,0,'bean'], beagle:[10,2.5,3.1,3.6,-0.2,'lid'],
  retriever:[10,1.7,3.35,2.4,-0.13,'bean'], dalmatian:[10,2,2.8,3.2,0,'mask'],
  borderCollie:[10,2.4,3.15,2.55,0.09,'mask'], poodle:[9.6,2,3.3,3.8,0,'bean'],
  dachshund:[10,2.3,2.6,3.6,-0.18,'bean']
};

function arc(s,h,w,height,thickness) {
  for(let i=-5;i<=5;i++) {
    const u=i/5;
    ball(s,h,w*u,height*(1-u*u),-0.02*w*w*u*u,thickness,INK);
  }
}

export function expressions(s,rig,id) {
  const h=frame(rig.head,rig.faceAxes,rig.headSize);
  const {eyes:e,mouth:m,fx}=rig.pose;
  const happy=clamp(e.happy), open=clamp(e.open), talk=clamp(m.open);
  if (faces[id] && e.dizzy<=0.25) for(const d of [-1,1]) {
    const [gap,y,rx,ry,angle,style]=faces[id];
    const x=gap*d;
    const z=max(19.6*sqrt(1-(x/22.4)**2-((y-0.9)/17.4)**2),
      0.5+19.8*sqrt(1-(x/23.6)**2-((y+1.8)/15.4)**2));
    const eye=h.offset(x,y,z+0.45,x*0.041,-y*0.05,angle*d);
    const dx=e.lookX*1.12, dy=e.lookY*0.85;
    if(open<0.29 || happy>0.71 || (id==='bee' && d===1 && fx.flourish>0.7)) {
      arc(s,eye,rx+0.5,happy>0.4||id==='bee' && fx.flourish>0.7?1.85:-1.18,0.94);
      continue;
    }
    if(style==='socket') {
      const socket=frame(eye.origin,eye.axes,eye.scale*rx/4.45);
      socketEye(s,rig,id,d,socket,open*(1-0.4*happy),WHITE,PUPIL,dx*0.54,0.38+dy*0.52);
      continue;
    }
    const pop=style==='pop', mask=style==='mask';
    const k=ry*open*(1-0.4*happy);
    if(pop || mask) oval(s,WHITE,eye,0,0,0,rx+0.9,k+0.85,1.37);
    const size=pop?0.69:1;
    const pupil=eye.offset(dx,dy,pop||mask?1.28:0.25);
    const drawPupil=(y,z,w,height,depth,brightness=1)=>addPupil(s,rig,d,pupil.at(0,y,z),pupil.axes,
      w*pupil.scale,height*pupil.scale,depth*pupil.scale,PUPIL,brightness);
    if(style==='fox' || style==='sleepy') {
      arc(s,pupil,rx,style==='fox'?1.6:-0.65,1.03);
      if(style==='sleepy') drawPupil(-0.62,0,1.45,k*0.7,0.94,0.75);
    } else {
      if(style==='ruby') {
        oval(s,LIP,pupil,0,0,0,rx,k,1.15);
        drawPupil(0.4,0.59,rx*0.78,k*0.82,0.84);
      } else drawPupil(0,0,rx*size,k*size,1.15);
      if(style==='lid') arc(s,pupil.offset(0,k*0.47,0.64),rx+0.45,0.66,0.84);
    }
  }
  const lip=h.offset(0,-4.4,20.2);
  if (id==='crab') {
    arc(s,h.offset(0,6,19.6),6,-3.2,1.18);
    if(talk>0.1) oval(s,INK,h,0,4.3,20.1,3.1,3.4*talk,1.1);
  } else if (id==='snail') {
    arc(s,lip,2.8,-1.45,0.91);
    if(talk>0.1) oval(s,LIP,lip,0,-0.45,0,1.93,3*talk,1.02);
  } else if (id==='bee'||id==='rabbit'||id==='lamb') {
    const y=id==='bee'?0:-1.28;
    for(const d of [-1,1]) arc(s,lip.offset(d*2,y,0.25),2,-1.37,0.74);
    if(talk>0.08) oval(s,PINK,lip,0,y-2.25,0.12,1.8,talk*3,1.22);
  } else if (id==='gecko'||id==='chameleon'||id==='turtle') {
    const w=id==='gecko'?14.4:id==='chameleon'?4.9:7.5;
    const slant=id==='chameleon'?0.13:0;
    for(let i=-18;i<=18;i++) {
      const u=i/18,x=w*u;
      const y=id==='gecko'?-0.6-1.45*u*u:
        id==='turtle'?-0.22-0.98*Math.sin(Math.PI*u)**2:slant*x-1.05+1.32*u*u;
      const z=id==='gecko'?19.8*sqrt(1-(x/23.6)**2-((y-2.6)/15.4)**2)-19.4:-0.018*x*x;
      ball(s,lip,x,y,z,0.87,INK);
    }
    if(talk>0.1) oval(s,INK,lip,0,-1.1,0,3,3.1*talk,1.22);
    if(id==='turtle'||id==='gecko') for(const d of [-1,1]) ball(s,h,2.55*d,-0.55,20.26,0.69,LIP);
  } else if(id==='cornSnake') {
    arc(s,h.offset(0,-5.6,21.8),6,-0.93,0.8);
  }
}
