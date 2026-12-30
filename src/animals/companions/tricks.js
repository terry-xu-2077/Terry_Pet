import {smoothstep as ease,TAU} from '../../engine/math.js';

const {sin,cos,abs}=Math;
const tricks={raccoon:'搓搓小手',cockatiel:'竖冠点头',cornSnake:'探头吐信',lamb:'甩甩绒毛',rabbit:'侧耳听声'};

export function signature(id,clips) {
  if(!tricks[id]) return;
  return {label:tricks[id],duration:2.4,frames:56,loop:false,next:'idle',pose(q){
    const t=q*TAU,k=ease(0,0.22,q)*(1-ease(0.74,1,q));
    const p=clips.idle.pose(q);
    p.fx.flourish=k;
    if(id==='raccoon') {
      p.pelvis.y-=10*k; p.pelvis.z+=4*k;
      p.chest.y+=5*k; p.chest.z-=9*k;
      p.head.y+=4*k; p.head.z-=12*k;
      p.head.pitch+=0.3*k; p.head.roll+=0.14*sin(2*t)*k;
      p.tail.side+=0.91*k;
      for(const d of [-1,1]){
        const paw=p[d>0?'legFL':'legFR'];
        paw.x=d*(8.8-4.1*k);
        paw.y=k*(18+d*3.6*sin(6*t));
        paw.z+=k*(7+d*3*cos(6*t));
        paw.curl=0.5*k;
      }
      p.eyes.happy=k*ease(0.46,0.6,q);
    } else if(id==='cockatiel') {
      p.head.pitch+=0.34*sin(4*t)*k;
      p.head.roll+=0.27*cos(2*t)*k;
      p.head.y+=4*k*cos(4*t);
      p.earL.pitch+=1.3*k;
      p.mouth.open=k*abs(sin(t*4));
      p.legFL.y=p.legFR.y=16*k*(1+cos(4*t));
    } else if(id==='cornSnake') {
      p.head.y+=27*k; p.head.z+=12*k;
      p.head.yaw+=0.54*sin(t*2)*k;
      p.head.x+=7*sin(2*t)*k;
      p.head.pitch-=0.12*k;
    } else if(id==='lamb') {
      p.root.roll+=0.14*sin(6*t)*k;
      p.head.yaw+=0.56*sin(6*t-0.5)*k;
      p.earL.pitch+=0.44*sin(6*t-1.2)*k;
      p.earR.pitch-=0.44*sin(6*t-1.35)*k;
      p.eyes.happy=k;
    } else {
      const turn=sin(t);
      p.head.roll+=0.38*turn*k;
      p.earL.pitch-=k*(0.42+0.61*turn);
      p.earR.pitch-=k*(0.42-0.61*turn);
      p.earR.splay+=k*(0.48+0.35*turn);
      p.earL.splay+=k*(0.48-0.35*turn);
      p.eyes.lookX=turn;
    }
    return p;
  }};
}
