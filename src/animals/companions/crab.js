import {frame,oval} from '../../accessories/geometry.js';
import {V3,TAU,clamp,mix,smoothstep,lerp3,bez3} from '../../engine/math.js';
import {crabStride} from './locomotion.js';
import {jointBetween} from '../../engine/skeleton.js';
import {walkFoot} from '../../engine/gait.js';
import {addBall} from '../../engine/render/surface.js';
import {addPupil} from '../../engine/render/matte-eye.js';

const {sin,cos}=Math;
const BASE=60,MARK=61,BIB=62,INK=63,WHITE=65;

const bones=[];
function joint(id,parent,point) {
  bones.push({id,parent,point:point??(r=>r[id])});
}
joint('chest','root');
joint('pelvis','chest',r=>r.hips);
bones.push({id:'head',parent:'chest',point:r=>r.head,frame:r=>r.faceAxes});

for(const d of [-1,1]) {
  const side=d>0?'L':'R',arm='claw'+side,eye='eye'+side;
  joint(eye+'Base','head',r=>r.shell.at(d*9,12,3));
  joint(eye,eye+'Base',r=>{
    const e=r.pose.eyes;
    return r.shell.at(d*10+e.lookX,29-18*r.tuck+0.65*sin(r.pose.tail.phase+d)+e.lookY-1.5*(1-e.open),5);
  });
  joint(arm+'Base','chest',r=>r.shell.at(d*21,3,0));
  joint(arm+'Elbow',arm+'Base',r=>r.shell.at(d*31,7,3));
  joint(arm,arm+'Elbow',r=>r.claws[side].origin);
  joint(arm+'Fixed',arm,r=>r.claws[side].at(d*6,17,0));
  joint(arm+'Hinge',arm,r=>r.claws[side].at(-d*6,2,0));
  joint(arm+'Moving',arm+'Hinge',r=>{
    const a=r.angle[side];
    return r.claws[side].at(d*(-6+16*sin(a)),2+16*cos(a),0);
  });
  // Opposing tetrapods alternate. The planted tips move against body travel.
  for(let i=0;i<4;i++) {
    const leg='crab'+side+i,z=1.5-i;
    joint(leg,'chest',r=>r.shell.at(d*19,-4,z*7));
    joint(leg+'Knee',leg,r=>{
      const step=r.steps[leg];
      const hip=r.shell.at(d*19,-4,z*7);
      const tip=r.base.at(d*mix([32,42,40,32][i],13,r.tuck)+step.z,1+step.y+10*r.tuck,z*(15-8*r.tuck));
      return jointBetween(hip,tip,r.base.axes.up,[19,22,22,19][i],[21,24,24,21][i]).bend;
    });
    joint(leg+'Tip',leg,r=>{
      const step=r.steps[leg];
      return r.base.at(d*mix([32,42,40,32][i],13,r.tuck)+step.z,1+step.y+10*r.tuck,z*(15-8*r.tuck));
    });
  }
}

function constrain(p,{bodyAxes,place0}) {
  const base=frame(place0(V3()),bodyAxes),phase=p.tail.phase,f=p.fx.stride;
  const run=p.legBL.curl,tuck=p.fx.tuck??0;
  const awake=smoothstep(18,45,p.head.y);
  const height=19+3*awake+.22*(p.chest.y-24)+1.25*f*sin(2*phase);
  const shell=base.offset(0,height,0,.32*p.head.yaw,.26*p.head.pitch,.35*p.head.roll);
  const claws={},angle={},steps={};
  for(const d of [-1,1]) {
    const side=d>0?'L':'R',input=p['legF'+side];
    const snap=clamp(Math.max(p.fx.flourish,input.curl,tuck));
    const wave=sin(phase+d);
    const lift=awake*(2*wave+.32*input.y+4*snap);
    claws[side]=shell.offset(d*mix(42-2*snap,14,tuck),mix(10+18*awake+lift,0,tuck),6+.35*(input.z-15.5),
      -d*.14, .12,d*(.28+.06*wave-.16*snap+1.12*tuck));
    angle[side]=mix(-.36+.06*wave,.375,snap);
    for(let i=0;i<4;i++) {
      const travel=-phase/TAU+i*.5+(d<0?.5:0)+(i-1.5)*mix(.024,.014,run);
      const step=walkFoot(travel,mix(...crabStride,run),.6-.085*run,(5+3*run)*(1-.08*i));
      steps['crab'+side+i]={z:step.z*f,y:step.y*f};
    }
  }
  const head=shell.origin,hips=shell.at(0,0,-8),faceAxes=shell.axes;
  // Material slots for the shared renderer, independent of the eight walking legs.
  return {pose:p,tuck,center:base.origin,base,shell,claws,angle,steps,head,chest:head,hips,pelvis:hips,
    faceAxes,bodyAxes,headSize:1,noFeet:true,spanLen:16,forward:V3(0,0,1),back:V3(0,1,0),across:V3(1,0,0),
    mounts:Array(4).fill(head),pawCenters:Array(4).fill(hips),pawAxes:Array(4).fill(bodyAxes),
    earBases:[head,head],earFrames:[faceAxes,faceAxes],
    legs:{legFL:{floor:claws.L.origin},legFR:{floor:claws.R.origin}}};
}
export const crabSkeleton={bones,constrain};

function sweep(s,part,a,b,c,r,end,n) {
  for(let i=0;i<=n;i++) {
    const t=i/n;
    addBall(s,bez3(a,b,c,t),mix(r,end,t*t),part);
  }
}

export function drawCrab(s,rig) {
  const {shell:h,joints:j,pose:p}=rig;
  oval(s,BASE,h,0,0,0,28,16,20);
  oval(s,BASE,h,0,4,0,25,13,19);
  oval(s,BIB,h,0,-6.4,8,23,10.4,15.4);
  rig.neckGeom={headOvals:[{cy:0,cz:0,rx:28,ry:16,rz:20}],bodyBalls:[{c:h.origin,r:16}]};
  for(const d of [-1,1]) {
    const side=d>0?'L':'R',arm='claw'+side,eye='eye'+side;
    for(let i=0;i<4;i++) {
      const leg='crab'+side+i,knee=j[leg+'Knee'],tip=j[leg+'Tip'];
      sweep(s,BASE,j[leg],lerp3(j[leg],knee,.5),knee,2.65,2.35,8);
      const bend=frame(lerp3(knee,tip,.5),rig.bodyAxes).at(d*4.6,3,0);
      sweep(s,MARK,knee,bend,tip,2.35,.78,12);
    }
    const claw=rig.claws[side];
    sweep(s,MARK,j[arm+'Base'],j[arm+'Elbow'],claw.at(0,-6,0),3.55,3.1,11);
    oval(s,MARK,claw,0,0,0,13.7,9.6,8.4);
    sweep(s,MARK,claw.at(d*7,0,0),claw.at(d*12,11,0),j[arm+'Fixed'],6,3.25,13);
    const hinge=j[arm+'Hinge'],tip=j[arm+'Moving'];
    const mid=frame(lerp3(hinge,tip,.5),claw.axes).at(-d*3,1,0);
    sweep(s,MARK,hinge,mid,tip,5.35,3.1,13);

    const e=p.eyes,k=clamp(e.open*(1-e.happy)),socket=frame(j[eye],h.axes);
    sweep(s,INK,j[eye+'Base'],h.at(d*9,20,4),j[eye],1.85,1.7,7);
    if(e.dizzy>.25) {
      for(const a of [-.76,.76]) oval(s,INK,socket.offset(0,0,0,0,0,a),0,0,0,4,.95,1);
    } else if(k>.2) {
      // The stalk-colored socket occludes the front eye surface from behind.
      oval(s,INK,socket,0,0,0,5.85,5.95*k,5.6);
      oval(s,WHITE,socket,0,0,2.2,5.05,4.55*k,3.65);
      const gaze=socket.offset(0,0,0,.19*e.lookX,-.15-.12*e.lookY);
      addPupil(s,rig,d,gaze.at(0,0,4.15),gaze.axes,3.7,3.65*k,2.2);
    } else {
      oval(s,INK,socket,0,0,0,4,.98,1.5);
    }
  }
}
