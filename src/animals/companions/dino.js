import {fold} from '../roll.js';
import {frame} from '../../accessories/geometry.js';
import {V3,add3,sub3,invAxes,lerp3,len3,nrm3,cross3,turnAxes,clamp,smoothstep} from '../../engine/math.js';
import {Pose} from './pose.js';
import {dinoJawFrame,dinoJawTip,dinoMouthOrigin} from './dino-head.js';

const {sin,cos,max,abs}=Math;
export const DINO_TAIL_SEGMENTS=6;

const bones=[
  {id:'pelvis',parent:'root',point:r=>r.hips},
  {id:'spine',parent:'pelvis',point:r=>r.spine},
  {id:'chest',parent:'spine',point:r=>r.chest},
  {id:'neck',parent:'chest',point:r=>r.neck},
  {id:'head',parent:'neck',point:r=>r.head,frame:r=>r.faceAxes},
  {id:'jaw',parent:'head',point:r=>r.jaw.origin,frame:r=>r.jaw.axes},
  {id:'jawTip',parent:'jaw',point:r=>dinoJawTip(r.jaw)}
];
for(const side of ['L','R']) {
  const arm='arm'+side,leg='legB'+side;
  bones.push(
    {id:arm,parent:'chest',point:r=>r.arms[side].shoulder},
    {id:arm+'Elbow',parent:arm,point:r=>r.arms[side].elbow},
    {id:arm+'Hand',parent:arm+'Elbow',point:r=>r.arms[side].hand},
    {id:leg,parent:'pelvis',point:r=>r.legs[leg].hip},
    {id:leg+'Knee',parent:leg,point:r=>r.legs[leg].knee},
    {id:leg+'Ankle',parent:leg+'Knee',point:r=>r.legs[leg].ankle},
    {id:leg+'Paw',parent:leg+'Ankle',point:r=>r.legs[leg].paw},
    {id:leg+'Toe',parent:leg+'Paw',point:r=>r.legs[leg].foot,frame:r=>r.pawAxes[r.legs[leg].idx]},
    {id:leg+'Floor',parent:leg+'Paw',point:r=>r.legs[leg].floor,contact:leg,markerOnly:true}
  );
}
for(let i=0;i<=DINO_TAIL_SEGMENTS;i++) {
  bones.push({id:'tail'+i,parent:i?'tail'+(i-1):'pelvis',point:r=>{
    const t=i/DINO_TAIL_SEGMENTS,phase=r.pose.tail.phase;
    const stride=r.pose.fx.stride;
    const counterbalance=max(0,r.pose.tail.lift-52*Math.PI/180);
    const swing=r.pose.tail.side+stride*0.52*sin(-phase-2.6*t);
    const rear=frame(r.hips,r.bodyAxes);
    return lerp3(rear.at(26*t*sin(swing),-10*t+18*t**4+counterbalance*24*t+stride*t*(17+6*sin(-phase-3*t)),-6-46*t+4*t**4+8*t*swing*swing),
      rear.at(19*sin(2.55*t),4*t,8-18*cos(2.55*t)),r.pose.fx.tuck??0);
  }});
}

function constrain(source,{place0,bodyAxes}) {
  const p=Pose.clone(source);
  const riding=p.fx.bicycle?.weight??0;
  const k = (1-riding)*smoothstep(19,36,p.head.y);
  const rise = 9*k*smoothstep(14,23,p.pelvis.y);
  p.pelvis.y += rise;
  p.chest.y += k*7 + rise*0.77;
  p.head.y += rise*0.7;
  p.head.y += k*13;
  p.legBL.x+=4*k; p.legBR.x-=4*k;
  p.chest.z = p.chest.z*(1-0.6*k) + 14*p.fx.lap;
  p.head.z = p.head.z*(1-0.32*k) + 12*p.fx.lap;
  for (const leg of [p.legBL,p.legBR]) leg.z += 9*k - 32*p.fx.lap;

  const u=p.fx.tuck;
  if(u){
    fold(p.pelvis,{y:26,z:-6},u);
    fold(p.chest,{y:36,z:-3},u);
    fold(p.head,{y:34,z:7,pitch:1.15},u);
    for(const side of ['L','R']){
      fold(p['legB'+side],{y:8,z:-3,curl:.5},u);
      fold(p['legF'+side],{y:1,z:6},u);
    }
  }
  const hips=place0(p.pelvis),chest=place0(p.chest),center=place0(V3());
  const span=sub3(p.chest,p.pelvis),forward=nrm3(span,V3(0,0,1));
  const across=nrm3(V3(max(9,span.z),0,-span.x));
  const back=nrm3(cross3(forward,across),V3(0,1,0));
  const stand=smoothstep(.08,.84,forward.y);
  const spine=place0(add3(lerp3(p.pelvis,p.chest,.5),back,1.6-3.8*stand));
  const skullCenter=lerp3(p.chest,p.head,.86);
  skullCenter.y+=4.5*(1-u);
  const head=place0(skullCenter);
  const faceAxes=turnAxes(bodyAxes,p.head.yaw,p.head.pitch,-p.head.roll);
  const rig={pose:p,hips,pelvis:hips,chest,spine,head,neck:lerp3(chest,head,.45),center,bodyAxes,faceAxes,
    forward,across,back,spanLen:len3(span),stand,headSize:1.28,rolled:smoothstep(.45,1.45,abs(p.root.roll)),
    arms:{},legs:{},mounts:[],knees:[],paws:[],pawAxes:[],pawCenters:[],footTargets:[],curls:[]};
  const headFrame=frame(head,faceAxes,rig.headSize);
  rig.jaw=dinoJawFrame(headFrame,p.mouth.open);
  rig.mouthOrigin=dinoMouthOrigin(headFrame,rig.jaw);
  const torso=frame(chest,bodyAxes),lap=p.fx.lap;
  for(const d of [1,-1]) {
    const side=d>0?'L':'R',i=d>0?0:1,input=p['legF'+side];
    const shoulder=torso.at(d*12,-4.5*lap,5+3*lap);
    const relaxed=torso.at(d*15.8,-9+.36*input.y,13+.65*(input.z-15.5));
    const typing=place0(V3(input.x,12-5.6*clamp(input.y),input.z-1.5));
    const hand=lerp3(lerp3(relaxed,typing,lap),place0(input),riding);
    const elbow=frame(lerp3(shoulder,hand,.5),bodyAxes).at(d*2.1,-1.8,-1.5);
    rig.arms[side]={shoulder,elbow,hand};
    // Shared material and impact channels use slots 0/1 for the forelimbs.
    rig.mounts[i]=shoulder; rig.knees[i]=elbow; rig.paws[i]=rig.pawCenters[i]=hand;
    rig.pawAxes[i]=bodyAxes; rig.footTargets[i]=input; rig.curls[i]=0;
    rig.legs['legF'+side]={floor:hand};
    const name='legB'+side;
    rig.legs[name]={idx:i+2,floor:place0(p[name])};
    rig.footTargets[i+2]=p[name]; rig.curls[i+2]=p[name].curl;
  }
  solveDinoLegs(rig,p);
  return rig;
}

// Toe contact drives the elevated ankle. Bend the knee forward in the
// sagittal plane, easing toward extension for long reaches and kicks.
function solveDinoLegs(rig,p) {
  rig.hindContactsOnly=true;
  const seat=clamp((23-p.pelvis.y)/9)*clamp((p.legBL.z+15)/18)*(1-p.fx.lap);
  for(const d of [-1,1]) {
    const name=d>0?'legBL':'legBR', leg=rig.legs[name], target=p[name];
    const up=max(seat,d*p.fx.kick);
    const hip=frame(rig.hips,rig.bodyAxes).at(d*12,-1+d*10*p.pelvis.roll,1);
    const pitch=target.curl-1.15*up;
    const sole=frame(leg.floor,rig.bodyAxes).offset(0,3.8+9*sin(max(0,pitch)),0,d*0.09,pitch);
    const paw=sole.origin, foot=sole.at(0,0,9);
    const reach=invAxes(rig.bodyAxes,sub3(paw,hip));
    const angle=clamp(0.64+0.016*reach.z+0.48*up,0.22,1.45);
    const ankle=frame(paw,rig.bodyAxes).at(0,11*cos(angle),-11*sin(angle));
    const delta=invAxes(rig.bodyAxes,sub3(ankle,hip));
    const distance=Math.hypot(delta.y,delta.z);
    const bend=12.5*Math.sqrt(clamp(1-(distance/33)**2,0.025,1));
    const tilt=Math.atan2(delta.z,max(7,-delta.y))*0.68;
    const knee=frame(lerp3(hip,ankle,0.5),rig.bodyAxes).at(d*1.4,bend*sin(tilt),bend*cos(tilt));
    Object.assign(leg,{hip,knee,ankle,paw,foot});
    const i=leg.idx;
    rig.mounts[i]=hip; rig.knees[i]=knee; rig.paws[i]=paw;
    rig.pawCenters[i]=foot; rig.pawAxes[i]=sole.axes;
  }
}

export const dinoSkeleton={bones,constrain};
