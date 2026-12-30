import {frame} from '../../accessories/geometry.js';
import {felineSkeleton} from '../cat/skeleton.js';
import {walkFoot} from '../../engine/gait.js';
import {TAU,mix} from '../../engine/math.js';
const {sin,cos,PI,abs,max}=Math;
const crawling=['chameleon','turtle'];
const floating=['bee','snail','cornSnake'];

export const dinoStride=[48,116];
export const pace={
  dino:{walk:76,run:245},snail:{walk:31,run:121},turtle:{walk:54,run:191},crab:{walk:92,run:356},
  bee:{walk:148,run:508},chameleon:{walk:60,run:267},gecko:{walk:105,run:480},
  cornSnake:{walk:82,run:345},chick:{walk:94,run:367},cockatiel:{walk:85,run:382}
};

// This is applied to both the live, distance-driven gait and the clip sampler.
// Phase and strength survive crossfades, unlike an action-name switch in the skin.
export function gait(p,id,run,dog) {
  const a=-p.tail.phase;
  p.fx.stride=1;
  if(dog||crawling.includes(id)||id==='lamb'||id==='raccoon') {
    const low=crawling.includes(id),wool=id==='lamb',raccoon=id==='raccoon';
    for(const d of [-1,1]) for(const front of [true,false]) {
      const leg=p[(front?'legF':'legB')+(d>0?'L':'R')];
      const lag=low?0.38:wool?0.28:raccoon?0.19:0.48;
      const phase=a/TAU+(d<0?0.5:0)+(front?lag:0);
      const step=walkFoot(phase,mix(low?28:44,low?48:84,run),mix(low?0.68:0.56,0.36,run),low?5:7+6*run);
      leg.y=step.y; leg.z=(front?14:-14)+step.z;leg.curl=step.curl;
      if(low) leg.x+=d*4*step.swing;
    }
    p.chest.roll=sin(a)*(wool?0.13:0.07);
    p.pelvis.roll=-p.chest.roll;
    p.chest.y-=cos(2*a)*(low?0.6:1.6+run);
    p.head.y+=sin(2*a-0.6)*(low?1:2.5);
    if(!low) p.root.y=run*4*max(0,-cos(2*a));
  }
  if (id==='crab') {
    p.root.yaw-=PI/2;
    p.legBL.curl=run;
    p.head.yaw+=0.15*sin(a);
  } else if(floating.includes(id)||crawling.includes(id)) {
    p.root.squash=1+0.01*cos(2*a);
    p.chest.x=1.75*sin(a);
    if(id==='snail') {
      p.head.z+=8*cos(a);
      p.head.pitch+=0.12*sin(a);
      p.head.x=1.5*sin(a);
    } else if(id==='bee') {
      p.root.pitch-=0.14+0.18*run;
      p.root.y+=4+5*run+2*sin(2*a);
      p.head.roll+=0.12*cos(a);
    } else if(id==='cornSnake') {
      p.head.yaw+=0.24*cos(a);
      p.head.x+=3*sin(a);
    } else {
      p.head.yaw-=0.13*sin(a);
      p.head.x+=2.3*sin(a);
      p.head.z+=id==='chameleon'?5.4*sin(2*a):2.5*sin(2*a);
    }
  } else if(id==='gecko') {
    p.root.y=abs(sin(a))*(2+run*2);
    p.root.roll=0.095*sin(a);
    p.root.pitch=0.08*run;
    p.head.roll-=0.09*sin(a-0.4);
    p.head.pitch+=0.07*cos(2*a);
    for(const d of [-1,1]) {
      const leg=p[d>0?'legBL':'legBR'];
      leg.z=-13+d*(7+run*4)*cos(a);
      leg.y=(5+run*3)*max(0,-d*sin(a));
    }
  } else if(id==='rabbit') {
    const hop=max(0,sin(a-0.46)),land=max(0,cos(a-0.46))**6;
    p.root.y=hop*(7+run*9);
    p.root.pitch=0.21*cos(a-0.46);
    p.root.squash=1+0.05*hop-0.09*land;
    for(const leg of [p.legBL,p.legBR]) {leg.z=-13+9*cos(a);leg.y=4*hop;}
    for(const leg of [p.legFL,p.legFR]) {leg.z=14+7*cos(a-0.7);leg.y=6*max(0,sin(a+0.4));}
    p.earL.pitch+=0.34*cos(a-1.1)-run*0.25;
    p.earR.pitch+=0.33*cos(a-1.35)-run*0.25;
  } else if(id==='chick'||id==='cockatiel') {
    const chick=id==='chick';
    p.chest.roll=(chick?0.165:0.09)*sin(a);
    p.chest.x=(chick?2.1:1.6)*sin(a);
    p.chest.y+=(chick?1.7:1.1)*sin(2*a);
    p.head.z+=(chick?2.2:4.6)*sin(2*a-0.5);
    p.head.roll=0.7*p.chest.roll;
    p.earL.pitch=0.27*cos(2*a-0.9);
    p.tail.side=0.24*sin(a-0.65);
    for(const d of [-1,1]) {
      const step=walkFoot(a/TAU+(d<0?0.5:0),mix(chick?26:32,chick?46:60,run),0.56-0.2*run,chick?6:8);
      Object.assign(p[d>0?'legBL':'legBR'],{x:d*7,z:step.z-14,y:step.y,curl:step.curl});
      p[d>0?'legFL':'legFR'].y=run*(12+10*cos(2*a))+2.5*(1+d*sin(a));
    }
  } else if(id==='dino') {
    const duty=0.62-0.24*run;
    const load=cos(2*a-TAU*duty*0.46), sway=sin(a);
    p.pelvis.x=(2.3-run)*sin(a+0.28);
    p.pelvis.y+=5*run-load*(1+2.6*run);
    p.chest.y+=3*run-load*(1.3+3*run);
    p.chest.z+=run*8;
    p.pelvis.roll=-0.12*sway;
    p.chest.roll=0.1*sway;
    p.head.z+=run*11+2*sin(2*a-0.5);
    p.head.y-=run*3+(1+2*run)*sin(2*a-0.45);
    p.head.pitch=0.06*cos(2*a);
    p.tail.side=(0.32+0.52*run)*sin(a-0.8);
    for(const d of [-1,1]) {
      const step=walkFoot(a/TAU+(d<0?0.5:0),mix(...dinoStride,run),duty,4+5*run);
      Object.assign(p[d>0?'legBL':'legBR'],{x:d*(9.2+step.swing**2*1.7),z:-15.5+step.z,y:step.y,curl:step.curl*(0.39+0.42*run)});
      const arm=p[d>0?'legFL':'legFR'];
      arm.y=6+2*d*sway;
      arm.z-=step.z*0.14;
    }
  } else {
    if(id==='lamb') p.root.y+=abs(sin(a))*3;
    if(id==='raccoon') {p.chest.y-=2;p.head.z+=3;p.tail.side+=0.36*sin(a-0.55);}
    else p.tail.side+=0.31*sin(2*a-0.7);
    p.earL.pitch+=0.17*sin(2*a-0.52);
    p.earR.pitch+=0.17*sin(2*a-0.79);
  }
  return p;
}

export function companionBones(id,garden,dog) {
  const naked=garden||id==='cornSnake';
  const bones=felineSkeleton.bones.filter(b=>{
    if(b.id.startsWith('leg')) return !naked;
    if(b.id.startsWith('ear')) return !naked;
    if(b.id.startsWith('tail')) return id==='raccoon';
    return true;
  });
  const add=(name,parent,point,contact)=>bones.push({id:name,parent,point,contact,color:'#327c71'});
  const body=r=>frame(r.chest,r.bodyAxes);
  const face=r=>frame(r.head,r.faceAxes,r.headSize);
  if(dog) {
    const curl=id==='shiba'||id==='husky';
    const count=id==='corgi'?0:19;
    for(let i=0;i<=count;i++) add('wag'+i,i?'wag'+(i-1):'pelvis',r=>{
      const rear=frame(r.hips,r.bodyAxes),tail=r.pose.tail;
      if(!count) return rear.at(3.5*sin(tail.side),3,-15);
      const t=i/count,a=t*4.4,flex=Math.min(5,Math.floor(t*6));
      const yaw=0.8*sin(tail.side)+0.18*sin(2*tail.phase-1.4*t)+(tail.flexSide?.[flex]??0);
      const y=curl?12*(1-cos(a)):t*(id==='dachshund'?11:24)+t*4*sin(tail.phase-t);
      const z=curl?-12*sin(a):-32*t+8*t*t;
      return rear.offset(0,5,-12,-yaw,tail.flexUp?.[flex]??0).at(0,y,z);
    });
  }
  if(id==='cornSnake'||id==='gecko'||id==='chameleon') {
    const count=id==='chameleon'?65:id==='gecko'?31:50;
    for(let i=0;i<=count;i++) add('coil'+i,i?'coil'+(i-1):'pelvis',r=>{
      const t=i/count,phase=r.pose.tail.phase,b=body(r);
      if(id==='cornSnake') {
        const root=frame(r.center,r.bodyAxes);
        return root.at(sin(t*9.8+phase)*24*sin(t*2.9),10-8*t**3,8-t*91);
      }
      if(id==='gecko') return b.at(12*t*sin(phase-2*t),-9+24*t*t+3*t*sin(phase-t),-9-35*t);
      // Start on the back, sweep down and wind into an open, tapered spiral.
      const a=TAU*(1.35+0.018*sin(phase))*t,rad=19-17*t;
      return b.at(3*t*sin(phase),1.9+rad*cos(a),-54-rad*sin(a));
    });
  }
  for(const d of [-1,1]) {
    const side=d>0?'L':'R';
    if(id==='bee'||id==='snail') add('antenna'+side,'head',r=>{
      const p=r.pose,k=1-0.9*p.fx.flourish,ripple=sin(p.tail.phase);
      return id==='bee'?face(r).at(d*(14+ripple),28+2*d*sin(8*p.tail.phase),3):
        face(r).at(d*(7+k*(9+2*ripple)),13+k*(18+d*ripple*2.3),3+13*k);
    });
    if(id==='bee') {
      add('wing'+side,'chest',r=>beeWing(body(r),r.pose,d).origin);
      add('wingTip'+side,'wing'+side,r=>beeWing(body(r),r.pose,d).at(0,29,0));
    }
    if(id==='gecko') {
      const arm='arm'+side,leg='legB'+side;
      const swing=r=>d*r.pose.fx.stride*cos(r.pose.tail.phase-0.35);
      const reach=r=>r.pose['legF'+side].y*0.32+4*r.pose.fx.flourish;
      add(arm,'chest',r=>body(r).at(d*13,7,4));
      add(arm+'Elbow',arm,r=>body(r).at(d*17,2+0.5*reach(r),9-3*swing(r)));
      add(arm+'Hand',arm+'Elbow',r=>body(r).at(d*15,3+reach(r)-3*swing(r),16-4*swing(r)));
      add(leg,'pelvis',r=>body(r).at(d*9,-9,0));
      add(leg+'Knee',leg,r=>body(r).at(d*11,-14+r.pose[leg].y*0.5,2+0.4*(r.pose[leg].z+13)));
      add(leg+'Toe',leg+'Knee',r=>body(r).at(d*11,-18+r.pose[leg].y,3+0.88*(r.pose[leg].z+13)),leg);
    }
    if(crawling.includes(id)) for(const front of [true,false]) {
      const name=(front?'legF':'legB')+side,z=front?5:-23;
      const tuck=r=>id==='turtle'?1-0.45*r.pose.fx.flourish:1;
      add(name,'chest',r=>body(r).at(d*8,0,z));
      add(name+'Knee',name,r=>body(r).at(d*19*tuck(r),-4+0.32*r.pose[name].y,z+0.15*r.pose[name].z));
      add(name+'Toe',name+'Knee',r=>{
        const leg=r.pose[name];
        return body(r).at((d*21+0.4*(leg.x-d*8))*tuck(r),-11+leg.y*0.66,z+0.52*(leg.z-(front?10:-13)));
      },name);
    }
  }
  return bones;
}

export function beeWing(b,p,d) {
  const beat=(1-p.fx.stride)*sin(8*p.tail.phase)+p.fx.stride*sin(2*p.tail.phase);
  return b.offset(0,-2,-6,0,0.12).offset(d*16,8,-5,0,-0.28,-d*(1.05+beat*0.42));
}
