import {duckSkeleton} from '../duckling/index.js';
import {duckPose,sides} from '../duckling/pose.js';
import {createDuckSkin} from '../duckling/skin.js';
import {frame,oval,ball} from '../../accessories/geometry.js';
import {clamp,smoothstep,V3} from '../../engine/math.js';
import {coatPalette,packedColor} from '../coat-colors.js';

const {abs,sin,cos,hypot}=Math;
export const isBird=id=>id==='chick'||id==='cockatiel';

// Translate event targets into the duck skeleton's parent-local coordinates.
// The shoulder, hip and foot constraints are shared. No duck animation is sampled.
export function birdSkeleton(id) {
  const chick=id==='chick';
  return {
    constrain:duckSkeleton.constrain,
    bones:duckSkeleton.bones.map(b=>{
      if(b.contact) return {...b,contact:b.id==='leftFoot'?'legBL':'legBR'};
      if(b.id.endsWith('Eye')) return {...b,offset:V3(Math.sign(b.offset.x)*(chick?9:10.6),chick?0:2.3,15.6)};
      if(b.id==='tailTip') return {...b,offset:chick?V3(0,6,-9):V3(0,-14,-31)};
      return b;
    }),
    channels(p) {
      const a=duckPose.rest(),phase=p.tail.phase;
      a.root=p.root;
      const tuck=a.feet.tucked=1-smoothstep(12,22,p.pelvis.y);
      a.body.x=p.chest.x;
      a.body.y=(chick?22:24)+0.54*(p.chest.y-24)-7*tuck;
      a.body.pitch=clamp((p.chest.z-12)*0.018,-0.14,0.36);
      a.body.roll=p.chest.roll;
      Object.assign(a.head,{x:p.head.x-p.chest.x,y:(chick?21:26)+0.65*(p.head.y-45)-0.4*(p.chest.y-24),
        z:(chick?6:8)+0.82*(p.head.z-20),pitch:p.head.pitch,yaw:p.head.yaw,roll:-p.head.roll});
      a.tail.yaw=p.tail.side;
      a.tail.pitch=0.06*sin(phase)-0.25*tuck;
      a.face.open=p.mouth.open;
      a.face.blink=clamp(1-p.eyes.open+p.eyes.happy);
      a.fx={quack:p.fx.meow,phase:p.fx.phase,zzz:p.fx.zzz};
      for (const [side,d] of sides) {
        const foot=p[d>0?'legBL':'legBR'],arm=p[d>0?'legFL':'legFR'];
        Object.assign(a[side+'Foot'],{x:foot.x+2.9*d,y:foot.y,z:foot.z+14,pitch:-foot.curl*0.57});
        const lift=clamp(arm.y/24);
        Object.assign(a[side+'Wing'],{x:d*(14-tuck*2),y:5+4*tuck,
          roll:d*(-1.05+lift*1.73+0.06*cos(phase)),yaw:d*((chick?0.08:0.4)+0.012*(arm.z-15))});
        a[side+'Tip'].x=d*lift*(chick?3:8);
      }
      return a;
    }
  };
}

function threeToes(s,ankle,axes,tuck) {
  const f=frame(ankle,axes,0.91-0.3*tuck);
  oval(s,6,f,0,0.7,0,3.8,2.35,3.2);
  for (const d of [-1,0,1]) {
    const toe=f.offset(1.55*d,2.1,0.1,0.64*d,0.39);
    const len=d?9.3:11.4;
    // Rounded distal pads, with a narrower base and space between the tips.
    oval(s,6,toe,0,0,0.41*len,1.82,1.9,0.61*len);
    oval(s,6,toe,0,0.22,len,2.26,2.24,2.58);
  }
}

function chickFeatures(s,rig) {
  const h=frame(rig.joints.head,rig.axes.head);
  for(let i=-1;i<=1;i++) oval(s,8,h.offset(5*i,18-abs(i),1,0,0,-0.39*i),0,2,0,3.9,5.8-abs(i),4.3);
  oval(s,3,h,0,-4,18.5,5.7,2.9,5.5);
  oval(s,3,h,0,-6.7-3*rig.pose.mouth.open,18,4.3,2.1,4.35);
}

function cockatielFeatures(s,rig) {
  const h=frame(rig.joints.head,rig.axes.head);
  for(const d of [-1,1]) {
    const tail=frame(rig.joints.tail,rig.axes.tail).offset(d*2,0,0,d*0.08,-0.42);
    oval(s,1,tail,0,0,-13,4.3,3,19);
  }
  for(let i=-1;i<=1;i++) for(let j=0;j<=12;j++) {
    const t=j/12;
    ball(s,h,i*(3+4*t),15+(18-5*abs(i))*t,-1+(5*i-2)*t-11*t*t+5*rig.pose.earL.pitch*t,3.8-2.8*t,8);
  }
  oval(s,3,h,0,-7.2-3.4*rig.pose.mouth.open,18,4.7,2.9,5.2);
  oval(s,3,h,0,-2,18.6,6.7,5.1,6.9);
  for(let i=0;i<=8;i++) {
    const t=i/8;
    oval(s,3,h,0,-2-6*t,21.2+5.4*t-0.65*t*t,5.9-4.9*t,3.9-2.8*t,4.4-3.3*t);
  }
}

export function birdSkin(id,colors) {
  const chick=id==='chick';
  const palette=[...coatPalette(id,colors),packedColor('#ffcc3b'),packedColor('#f48992'),packedColor('#fff7e6'),packedColor(chick?'#dc8135':'#a15e3b')];
  const [base,mark,bib,gold,pink,white,foot]=palette;
  const plumage={
    bill:()=>chick?bib:gold,foot,body:()=>base,
    wing:(_x,y,z)=>!chick&&y<-3&&z<-2?white:base,
    head(x,y,z) {
      if(chick) return z>3 && hypot(abs(x)-13,1.6*(y+4))<3.6?pink:base;
      if(z>2 && hypot(1.32*(abs(x)-14.8),y+4)<5.3) return mark;
      return z>3-0.4*y?bib:base;
    }
  };
  const skin=createDuckSkin(plumage,palette,chick?
    {foot:threeToes,features:chickFeatures,eye:2.1,body:[17,16,17],wing:9,wingDepth:7.6,crest:mark,call:'叽叽'}:
    {foot:threeToes,features:cockatielFeatures,eye:2.98,body:[16,17,20],wing:12,wingDepth:10,crest:bib,tail:true,call:'啾啾'});
  skin.gpuSpec={kind:'duck',variant:chick?3:4,palette};
  return skin;
}
