import {fold} from '../roll.js';
import {Pose} from './pose.js';
import {frame} from '../../accessories/geometry.js';
import {TAU,V3,CAM_AXES,add3,sub3,mul3,dot3,len3,nrm3,reject3,turnAxes,lerp3,clamp,mix,smoothstep} from '../../engine/math.js';
import {canine,paws} from './locomotion.js';
import {dogTailSegments,solveDogTail} from './dog-tail.js';

const {sin,cos,sqrt,max}=Math;

// An unscaled, two-link chain. The pole is the anatomical bend direction.
export function jointBetween(start,end,pole,upper,lower) {
  const axis=nrm3(sub3(end,start),CAM_AXES.up);
  const reach=clamp(len3(sub3(end,start)),Math.abs(upper-lower)+.01,upper+lower-.01);
  const along=(upper*upper-lower*lower+reach*reach)/(2*reach);
  const perpendicular=nrm3(reject3(pole,axis),CAM_AXES.side);
  return {
    bend:add3(add3(start,axis,along),perpendicular,sqrt(max(0,upper*upper-along*along))),
    end:add3(start,axis,reach)
  };
}

const terrestrial={turtle:[20,23,12,15,12],chameleon:[20,21,14,17,12],gecko:[14,21,13,17,13]};
const sides=[-1,1];
const coilCount={gecko:31,chameleon:65,cornSnake:50};
const mammal=(id)=>canine[id]||['rabbit','raccoon','lamb'].includes(id);
const vertical=(a,b)=>dot3(sub3(a,b),CAM_AXES.up);

// Rest heights are measured from the pads. Limb lengths are independent of
// stride and of the compression of the torso when the animal sits down.
function proportions(id) {
  if(id==='lamb') return {chest:36,pelvis:35,fore:[11.5,15,6],hind:[13,14,9]};
  if(id==='rabbit') return {chest:26,pelvis:25,fore:[10,13,0],hind:[13,14,11]};
  if(id==='raccoon') return {chest:28,pelvis:28,fore:[10,14,0],hind:[11,13.5,5]};
  const [h]=canine[id];
  return {chest:7.5+24*h,pelvis:6.5+24*h,fore:[12*h,15.5*h,0],hind:[12*h,13*h,7.5*h]};
}

function mammalLeg(p,rig,name,index,id) {
  const front=index<2,d=index%2?-1:1;
  const [height,length]=canine[id]??[1,1];
  const rabbit=id==='rabbit',lamb=id==='lamb',raccoon=id==='raccoon';
  const body=front?rig.chest:rig.pelvis,local=front?p.chest:p.pelvis;
  const mount=frame(body,turnAxes(rig.bodyAxes,0,0,local.roll));
  const input=p[name],home=front?15.5:-15.5;
  const z=input.z+home*(length-1)*(1-(p.fx.bicycle?.weight??0));
  // Shoulder blades slide along the ribcage. The pelvis has much less travel.
  const travel=clamp(input.z-home,-16*height,16*height)*p.fx.stride;
  let hip=mount.at(d*(rabbit&&!front?11:lamb?8:9.4),front?-3:-2,
    (front?2.8:-1.8)*length+travel*(front?.31:.12));
  const pawHeight=lamb?3.5:rabbit&&!front?3.8:4.5;
  const {footFrame}=rig, {up,nose,side}=footFrame.axes;
  const floor=footFrame.at(input.x,input.y,z);
  const toe=add3(floor,up,pawHeight);
  const shape=proportions(id);
  const [upper,lower,distal]=front?shape.fore:shape.hind;
  // Fold the metatarsus rearward under the haunch, never through the floor.
  const drop=dot3(sub3(hip,toe),up);
  const fold=1-smoothstep(3,18*height,drop);
  const angle=mix(front?.12:rabbit?.88:raccoon?.75:.45,1.48,fold)+.16*input.curl;
  const ankleTarget=add3(add3(toe,up,distal*cos(angle)),nose,-distal*sin(angle));
  const padAxes=turnAxes(footFrame.axes,0,input.curl*(lamb?.4:.55),0);
  // Outward fold on the seated haunch keeps the bend plane stable when
  // the ankle and hip come level. In stance the joints track fore and aft.
  const out=raccoon?.28:.12;
  const pole=add3(add3(mul3(nose,front?-1:1),side,d*(out+fold*.77)),up,fold*.48);
  // The girdle yields on an extended step before the limb reaches lockout.
  // Keep a small amount of flexion and leave the planted pad at its target.
  const reach=len3(sub3(ankleTarget,hip));
  const compression=max(0,reach-(upper+lower-.65*height));
  hip=lerp3(hip,ankleTarget,Math.min(compression,front?6:4)/max(.01,reach));
  const chain=jointBetween(hip,ankleTarget,pole,upper,lower);
  const paw=add3(toe,sub3(chain.end,ankleTarget));
  return {hip,knee:chain.bend,ankle:chain.end,paw,foot:paw,floor,idx:index,axes:padAxes};
}

function crawlerLeg(p,rig,name,index,id) {
  const front=index<2,d=index%2?-1:1;
  const [,width,upper,lower,gap]=terrestrial[id];
  const input=p[name],home=front?15.5:-15.5,z=front?gap:-gap;
  const base=front?rig.chest:rig.pelvis;
  const hip=frame(base,rig.bodyAxes).at(d*(id==='turtle'?13:9),-1,front?1:-1);
  const tuck=id==='turtle'?p.fx.flourish:0;
  const floor=rig.footFrame.at(d*(width-8*tuck)+(input.x-d*(front?8.8:9.2)),input.y,z+input.z-home);
  const pad=add3(floor,rig.footFrame.axes.up,id==='turtle'?5:4.5);
  const pole=add3(mul3(rig.footFrame.axes.side,d),rig.footFrame.axes.nose,front?-.35:.78);
  const chain=jointBetween(hip,pad,pole,upper,lower);
  return {hip,knee:chain.bend,ankle:chain.end,paw:chain.end,foot:chain.end,floor,idx:index,axes:rig.footFrame.axes};
}

function bodyTargets(p,id) {
  const h=p.head, y=h.y-45.5,z=h.z-20.2;
  if(mammal(id)) {
    if(p.fx.bicycle) return;
    const [height,length]=canine[id]??[1,1];
    const shape=proportions(id);
    const rest=(y,base,standing,down)=>standing+(y-base)*mix(1,(standing-14)/down,smoothstep(2,down,base-y));
    p.chest.y=rest(p.chest.y,24.5,shape.chest,11);
    p.pelvis.y=rest(p.pelvis.y,23,shape.pelvis,id==='lamb'?10:13);
    p.chest.z*=length;p.pelvis.z*=length;
    const headLift=canine[id]?4+17*(height-1):id==='lamb'?7:id==='raccoon'?1:0;
    h.y+=headLift*smoothstep(20,44,h.y);
    h.z+=15*(length-1)+(canine[id]?3:id==='lamb'?4:0);
    return;
  }
  if(terrestrial[id]) {
    const [height,,,,gap]=terrestrial[id],r=id==='turtle'?p.fx.flourish:0;
    p.chest.y=height+(id==='turtle'?0:Math.max(-3,(p.chest.y-24.5)*.55));p.pelvis.y=height+(p.pelvis.y-23)*.55;
    p.chest.z=gap;p.pelvis.z=-gap;
    h.y=(id==='gecko'?26:id==='turtle'?23:29)+.69*y-6*r;
    h.z=(id==='gecko'?25:29)+.82*z-23*r;
  } else if(id==='cornSnake') {
    h.y=19+.58*y;h.z=24+.63*z;
    p.chest.y=10;p.chest.z=8;p.pelvis.y=8;p.pelvis.z=-22;
  } else if(id==='snail') {
    p.chest.y=13;p.chest.z=4;p.pelvis.y=11;p.pelvis.z=-15;
    h.y=38+.75*y-5*p.fx.flourish;h.z=28+.8*z-8*p.fx.flourish;
  } else {
    p.chest.y=22+.35*(p.chest.y-24.5);p.chest.z=0;p.pelvis.y=p.chest.y;p.pelvis.z=-13;
    h.y=43+.74*y;h.z=14+.55*z;
  }
}

function snakeChain(r) {
  const p=r.pose,amount=clamp(p.tail.side),wave=p.tail.wave;
  const base=r.footFrame;
  const chain=[base.at(5*wave*sin(p.tail.phase),10,9)];
  for(let i=1;i<=50;i++){
    const t=i/50,angle=mix(wave*.84*cos(p.tail.phase-t*TAU*1.45),t*TAU*1.55,amount);
    const from=chain[i-1],radius=10-8*t**3;
    const next=add3(from,base.axes.side,2.05*sin(angle));
    chain.push(add3(add3(next,base.axes.nose,-2.05*cos(angle)),base.axes.up,radius-vertical(from,base.origin)));
  }
  if(r.tuck)for(let i=0;i<chain.length;i++){
    const a=i*.142;
    chain[i]=lerp3(chain[i],base.at(4*sin(2*a),22-13*cos(a),-13*sin(a)),r.tuck);
  }
  return chain;
}

function foldBody(p,id,u) {
  if(mammal(id)){
    fold(p.pelvis,{y:22,z:-8,x:0},u);
    fold(p.chest,{y:31,z:-3,x:0},u);
    fold(p.head,{y:28,z:7,x:0,pitch:1.12},u);
    for(const [i,name] of paws.entries()){
      const d=i%2?-1:1;
      const shift=(i<2?15.5:-15.5)*((canine[id]?.[1]??1)-1);
      fold(p[name],{x:d*(i<2?9:12),y:i<2?10:6,z:(i<2?10:1)-shift,curl:.81},u);
    }
  }else if(terrestrial[id]){
    const turtle=id==='turtle';
    fold(p.chest,{x:0,y:turtle?26:25,z:10},u);
    fold(p.pelvis,{x:0,y:24,z:-9},u);
    fold(p.head,{x:0,y:24,z:turtle?6:9,pitch:.84},u);
    for(const [i,name] of paws.entries()){
      fold(p[name],{y:11,z:i<2?11:-10,x:(i%2?-1:1)*2},u);
    }
  }else if(id==='cornSnake'){
    fold(p.head,{x:0,y:24,z:2,pitch:.65},u);
    fold(p.tail,{wave:0,side:1},u);
  }else if(id==='snail'){
    fold(p.chest,{x:0,y:7,z:16},u);
    fold(p.head,{x:0,y:20,z:5,pitch:.7},u);
  }else if(id==='bee'){
    fold(p.root,{x:0,roll:0},u);
    fold(p.chest,{x:0,y:24,z:4},u);
    fold(p.head,{x:0,y:26,z:5,pitch:1},u);
  }
}

function solve(p,{rt,bodyAxes,place0},id) {
  bodyTargets(p,id);
  const tuck=p.fx.tuck??0;
  if(tuck)foldBody(p,id,tuck);
  const center=place0(V3()), yawAxes=turnAxes(CAM_AXES,rt.yaw,0,0);
  const freeFoot=tuck>0||Math.abs(rt.roll)>.5||p.fx.bicycle;
  const footFrame=freeFoot?frame(center,bodyAxes):frame(add3(center,CAM_AXES.up,rt.y-vertical(center,V3())),yawAxes);
  const chest=place0(p.chest),pelvis=place0(p.pelvis);
  const headSize=id==='snail'?.86:1.06;
  const faceAxes=turnAxes(bodyAxes,p.head.yaw,p.head.pitch,-p.head.roll);
  let head=place0(p.head);
  const headMin=id==='turtle'?20.2:id==='gecko'?18.5:17.2*headSize;
  head=add3(head,CAM_AXES.up,(1-tuck)*max(0,rt.y+headMin-dot3(head,CAM_AXES.up)));
  const forward=nrm3(sub3(p.chest,p.pelvis),V3(0,0,1));
  const rig={pose:p,tuck,center,chest,pelvis,hips:pelvis,head,headSize,faceAxes,bodyAxes,footFrame,forward,
    back:V3(0,1,0),across:V3(1,0,0),stand:smoothstep(.18,.85,forward.y),rolled:smoothstep(.4,1.4,Math.abs(rt.roll)),
    spanLen:len3(sub3(chest,pelvis)),spine:add3(lerp3(pelvis,chest,.5),bodyAxes.up,2),neck:lerp3(chest,head,.45),
    legs:{},mounts:[],pawAxes:[],pawCenters:[],footTargets:paws.map(name=>p[name])};
  if(id==='cornSnake'){
    rig.coils=snakeChain(rig);
    rig.head=add3(rig.head,sub3(rig.coils[0],footFrame.at(0,10,9)),1-tuck);
    rig.neck=lerp3(rig.coils[0],rig.head,.55);
  }
  if(canine[id])rig.dogTail=solveDogTail(rig,id);
  for(const [index,name] of paws.entries()){
    if(!mammal(id)&&!terrestrial[id]) break;
    const leg=mammal(id)?mammalLeg(p,rig,name,index,id):crawlerLeg(p,rig,name,index,id);
    rig.legs[name]=leg;rig.mounts.push(leg.hip);rig.pawCenters.push(leg.paw);rig.pawAxes.push(leg.axes);
  }
  rig.noFeet=!mammal(id);
  return rig;
}

export function speciesSkeleton(id) {
  const bones=[];
  function add(name,parent,point,extra={}) {bones.push({id:name,parent,point,...extra});}
  add('pelvis','root',r=>r.pelvis);
  add('spine','pelvis',r=>r.spine);
  add('chest','spine',r=>r.chest);
  add('neck','chest',r=>r.neck);
  add('head','neck',r=>r.head,{frame:r=>r.faceAxes});
  if(mammal(id)||terrestrial[id]) for(const [i,name] of paws.entries()){
    add(name,i<2?'chest':'pelvis',r=>r.legs[name].hip);
    add(name+'Knee',name,r=>r.legs[name].knee);
    add(name+'Ankle',name+'Knee',r=>r.legs[name].ankle);
    add(name+'Paw',name+'Ankle',r=>r.legs[name].paw);
    add(name+'Toe',name+'Paw',r=>r.legs[name].foot,{frame:r=>r.legs[name].axes});
    add(name+'Floor',name+'Paw',r=>r.legs[name].floor,{markerOnly:true,contact:name});
  }
  if(mammal(id)) for(const d of sides) {
    const ear=d>0?'earL':'earR';
    add(ear,'head',r=>frame(r.head,r.faceAxes,r.headSize).offset(d*13,14,0,0,r.pose[ear].pitch).at(0,14,0));
  }
  if(canine[id]) for(let i=0;i<=dogTailSegments(id);i++)add('wag'+i,i?'wag'+(i-1):'pelvis',r=>r.dogTail[i]);
  if(id==='raccoon'){
    for(let i=0;i<=6;i++)add('tail'+i,i?'tail'+(i-1):'pelvis',r=>{
      const t=i/6,k=r.pose.tail.side;
      const rear=frame(r.pelvis,r.bodyAxes);
      return lerp3(rear.at(27*t*t*sin(k),-5+15*t-10*t*t,-9-46*t*cos(.6*k)),
        rear.at(18*sin(2.8*t),5*sin(4*t),6-17*cos(2.8*t)),r.tuck);
    });
  }
  if(coilCount[id])for(let i=0;i<=coilCount[id];i++)add('coil'+i,i?'coil'+(i-1):'pelvis',r=>{
    const p=r.pose,b=frame(r.pelvis,r.bodyAxes),t=i/coilCount[id];
    if(id==='cornSnake')return r.coils[i];
    if(id==='gecko')return lerp3(b.at(16*t*sin(p.tail.phase-4*t)+10*t*t*p.tail.side,-3+6*t*t,-9-39*t),
      b.at(17*sin(2.6*t),-3,7-17*cos(2.6*t)),r.tuck);
    const angle=TAU*(1.35-.18*p.tail.side)*t,radius=17-15*t;
    return lerp3(b.at(5*t*sin(p.tail.phase),4+radius*cos(angle),-41-radius*sin(angle)),b.at(10,3+radius*cos(angle),-1-radius*sin(angle)),r.tuck);
  });
  for(const d of sides){
    const side=d>0?'L':'R';
    if(id==='snail'||id==='bee')add('antenna'+side,'head',r=>{
      const p=r.pose,h=frame(r.head,r.faceAxes,r.headSize),t=p.fx.flourish,a=p.tail.phase;
      return id==='bee'?h.at(d*(14+sin(a)),28-7*t+2*d*sin(3*a),3+7*t):
        h.at(d*(7+(1-t)*(9+2*sin(a))),13+(1-t)*(18+2*d*cos(a)),3+13*(1-t));
    });
    if(id==='bee'){
      add('wing'+side,'chest',r=>beeWing(frame(r.chest,r.bodyAxes),r.pose,d).origin);
      add('wingTip'+side,'wing'+side,r=>beeWing(frame(r.chest,r.bodyAxes),r.pose,d).at(0,29,0));
      for(let i=0;i<3;i++){
        const leg='bee'+side+i;
        add(leg,'chest',r=>frame(r.chest,r.bodyAxes).at(d*8,-9,9-i*8));
        add(leg+'Knee',leg,r=>frame(r.chest,r.bodyAxes).at(d*13,-15,11-i*8));
        add(leg+'Toe',leg+'Knee',r=>{
          const b=frame(r.chest,r.bodyAxes),p=r.pose;
          const fold=smoothstep(.45,1,p.fx.flourish);
          return b.at(d*(12+5*fold),-20+5*(1-fold),12-i*9+4*fold);
        });
      }
    }
  }
  return {bones,constrain:(p,root)=>solve(Pose.clone(p),root,id)};
}

export function beeWing(b,p,d) {
  const beat=sin(8*p.tail.phase),u=p.fx.tuck??0;
  const folded=smoothstep(.68,1,p.fx.flourish);
  return b.offset(0,-2,-6,0,.12).offset(d*(13-5*u),8-13*u,-5,d*folded*.8,-.28-folded*.59+.92*u,-d*(1.05+(1-folded)*beat*.46+folded*.31-1.12*u));
}
