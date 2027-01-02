import {greetingFirePercent} from '../../behavior/sequences.js';
import {Pose} from './pose.js';
import {TAU,clamp,mix,frac,smoothstep,bump,wrapAngle,follow} from '../../engine/math.js';
import {walkFoot} from '../../engine/gait.js';
import {isBird} from './birds.js';
import {updateDogTail} from './dog-tail.js';
import {applyRunningFire,runningFireDuration} from '../../behavior/antics/surprises.js';
import {pouncePhase} from '../../toys/ball.js';
import {rollFrame} from '../roll.js';
import {speciesAction} from './actions.js';
import {speciesStride,strideFor,speciesPace,groundPace} from './locomotion.js';

const {sin,cos,max}=Math;
const low=new Set(['turtle','chameleon','snail','cornSnake','crab','gecko']);
const dinoStride=[48,116];
const traits={
  chick:[2.1,'碎步','扑翅跑','啄地','抖翅','歪头听','展小翅'],
  cockatiel:[3.1,'点头踱步','快步小跑','探喙','理羽','竖冠听声','展开双翼'],
  gecko:[3.2,'摇摆走','低身疾行','探脚','舔唇','抬头张望','翘尾伸腰'],
  chameleon:[5.1,'试探慢行','加快攀步','探舌','转眼观察','探枝','昂头卷尾'],
  snail:[5.6,'蠕行','伸缩滑行','伸触角','收触角','探路','探出壳'],
  bee:[2.3,'悬飞','疾飞','点花','理触须','空中侧倾','振翅升高'],
  crab:[2.8,'横着走','横冲直撞','挥钳','理钳','眼柄探看','双钳高举'],
  turtle:[5.3,'慢爬','快爬','探脚','缩头','探出壳','伸长脖子'],
  cornSnake:[4.4,'游走','疾游','探信','盘身','抬头探路','昂首'],
  dino:[3.8,'踏步','大步奔跑','头撞','抖背鳍','歪头嗅','昂首摆尾'],
  rabbit:[2.9,'蹦跳','飞跃','探身双推','揉鼻子','竖耳听','抻后腿'],
  raccoon:[3.5,'踮脚走','小跑','拨弄','搓洗','探身看','举手伸腰'],
  lamb:[3.7,'踏蹄','蹦跑','刨蹄','抖毛','侧耳听','昂首抖毛'],
  dog:[3,'迈步','疾跑','搭爪','甩耳','歪头听','邀请玩耍']
};
function dinoGait(p,run) {
  const a=-p.tail.phase;
  p.fx.stride=1;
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
  return p;
}

function dinoPhase(q) {
  const p=Pose.rest();
  p.tail.phase=-TAU*q;
  return p;
}

function dinoAction(key,q) {
  const a=TAU*q,k=sin(Math.PI*q)**2,w=sin(3*a),beat=.5-.5*cos(3*a);
  const p=Pose.rest();
  const c=cos(a),s=sin(a);
  p.tail.phase=a;p.eyes.open=1-bump(q,.76,.036);
  p.chest.y+=.82*s;p.head.y+=.95*sin(a-.33);
  p.head.pitch=-.12*c;p.tail.side=.52*s;p.legFL.y=3+3*s;p.legFR.y=3-3*s;
  p.fx.phase=q;
  const settle=(amount,sleep)=>{
    if(!sleep) {
      p.pelvis.y-=9*amount;p.chest.y-=3*amount;p.chest.z-=14*amount;
      p.head.z-=14*amount;p.head.y+=6*amount;
      for(const leg of [p.legBL,p.legBR]) {leg.z+=34*amount;leg.y+=3*amount;}
      p.tail.side*=1-amount;
      return p;
    }
    p.chest.y-=8*amount;p.pelvis.y-=12*amount;p.head.y-=25*amount;
    p.legBL.z+=10*amount;p.legBR.z+=10*amount;
    p.legFL.y*=1-amount;p.legFR.y*=1-amount;
    p.head.yaw+=.26*amount;p.head.roll+=.09*amount;
    p.eyes.open*=1-amount;p.mouth.open*=1-amount;p.fx.zzz=amount;
    p.tail.side*=1-.88*amount;
    return p;
  };
  const stretch=amount=>{
    p.head.pitch-=.28*amount;p.legFL.y+=22*amount;p.legFR.y+=22*amount;
    p.chest.y+=5*amount;p.tail.side+=w*amount*.63;
  };
  switch(key) {
    case 'sit':return settle(1,false);
    case 'sleep':return settle(1,true);
    case 'lieDown':return settle(smoothstep(0,1,q),true);
    case 'wake':return settle(1-smoothstep(0,1,q),true);
    case 'loading':
      p.head.roll+=.39*k;p.head.yaw+=.29*k;p.earL.pitch+=.82*k;p.head.z+=3*k;p.eyes.lookX=w*k;
      break;
    case 'greet':
      p.mouth.open=k*(.72+.28*w);p.fx.meow=k;p.head.pitch-=.27*p.mouth.open;stretch(.62*k);
      break;
    case 'pet':
      p.eyes.happy=k;p.head.roll+=.27*sin(a);p.head.pitch-=.21*k;p.tail.side+=.23*w;
      break;
    case 'pawLeft':case 'pawRight':case 'pawBoth': {
      const wind=bump(q,.18,.17),hit=bump(q,.42,.27);
      p.head.z+=20*hit-8*wind;p.head.y-=10*hit;p.head.pitch+=.41*hit-.25*wind;
      p.chest.z+=16*hit;p.chest.y-=9*hit;
      p.head.yaw=(key==='pawBoth'?0:key==='pawLeft'?1:-1)*.13*hit;p.tail.side-=.7*hit;
      break;
    }
    case 'stretch':stretch(k);break;
    case 'groom':p.head.yaw+=.61*w*k;p.earL.pitch+=k*cos(3*a);p.earR.pitch-=k*cos(3*a);break;
    case 'spinFall':
      p.root.pivotY=24;p.root.roll=TAU*smoothstep(0,1,q);
      p.legBL.y+=14*k;p.legBR.y+=14*k;p.root.y+=10*k;
      if(key==='spinFall') p.eyes.dizzy=k;
      break;
    case 'beg':p.head.pitch-=.36*k;p.mouth.open=beat;p.root.y+=4*beat;break;
    case 'drink':case 'eat':
      p.head.y-=30*(.75+.25*beat);p.head.z+=10;p.chest.y-=7;p.head.pitch+=.54;
      p.mouth.open=key==='eat'?beat:.32*beat;
      break;
  }
  return p;
}

// The next foot to unload depends on the incoming support phase. Aim the
// final running step at that foot's toe-off, then commit to one side until
// recovery. The signed kick channel also drives the ankle and toe rotation.
export const kickLoadStart=.44;
export const kickPlant=.59;
export function dinoKick(q,phase=.5,yaw=0) {
  phase=frac(phase);
  const left=phase>=.38&&phase<.88,sign=left?1:-1;
  const last=left?.46:.96;
  const steps=last+Math.round(phase+1.4-last)-phase;
  const stride=dinoGait(dinoPhase(phase+steps*clamp(q/.485)),1);
  const weight=smoothstep(0,.09,q)*(1-smoothstep(.43,.55,q));
  const p=Pose.lerp(dinoAction('idle',q),stride,weight);
  const load=smoothstep(kickLoadStart,kickPlant,q);
  const swing=smoothstep(kickPlant,pouncePhase,q);
  const recover=1-smoothstep(.758,.975,q);
  const back=load*(1-swing),kick=swing*recover,plant=load*recover;
  const foot=left?p.legBL:p.legBR,brace=left?p.legBR:p.legBL;
  foot.z=mix(foot.z,mix(-33,26,swing),plant);
  foot.y=mix(foot.y,4*back+6*kick+6*bump(q,.646,.087),load);
  foot.x+=sign*(3*back-5*kick);
  foot.curl=mix(foot.curl,.22*back,load);
  brace.z=mix(brace.z,-19,plant);
  brace.y*=1-load;brace.curl*=1-load;
  p.fx.kick=sign*kick;
  p.pelvis.x-=sign*5*plant;p.chest.x-=sign*6*plant;
  p.pelvis.y-=3.4*back;p.pelvis.z+=8*kick;
  p.chest.z+=5*back-12*kick;p.head.z+=4*back-13*kick;
  p.head.pitch+=.13*back-.15*kick;
  p.tail.side-=sign*(.56*back+.61*kick);
  p.tail.lift+=back*.72;
  p[left?'legFR':'legFL'].y+=13*kick;
  p[left?'legFL':'legFR'].y+=9*back;
  p.root.yaw=yaw;
  return p;
}

const rollRadius={dino:30,crab:23,bee:23,chick:24,cockatiel:26,snail:25,cornSnake:22,turtle:28,gecko:26,chameleon:28};
const radiusFor=id=>rollRadius[id]??27;

export function motionSet(id,dog) {
  const bird=isBird(id);
  const [duration,walk,run,tap,groom,watch,stretch]=traits[dog?'dog':id];
  const [short,long]=id==='dino'?dinoStride:strideFor(id);
  const pace=groundPace(id,1)??speciesPace[id];
  const stride=(q,speed)=>id==='dino'?dinoGait(dinoPhase(q),speed):speciesStride(Pose.rest(),id,q,speed);
  const action=(key,q)=>{
    if(key==='walk'||key==='run') return stride(q,Number(key==='run'));
    if(id==='dino'&&(key==='pounce'||key==='kickRight'))return dinoKick(q,key==='pounce'?.5:0);
    if(key==='roll'||key==='rollForward'){
      const p=action('idle',q);
      const u=p.fx.tuck=rollFrame(p.root,q,key==='roll'?-1:1,radiusFor(id));
      p.root.x=p.root.roll=0;
      p.eyes.open*=1-u;
      if(id==='snail'||id==='bee')p.fx.flourish=u;
      const fold=id==='rabbit'?-2.92:dog?1.65:0;
      for(const ear of [p.earL,p.earR]){
        ear.pitch=mix(ear.pitch,fold,u);
        ear.splay=.44*u;
      }
      p.head.yaw*=1-u;p.head.roll*=1-u;
      p.tail.wagCos*=1-u;p.tail.wagSin*=1-u;
      p.tail.side*=1-u;
      return p;
    }
    return id==='dino'?dinoAction(key,q):speciesAction(id,key,Pose.rest(),q);
  };
  const clips={};
  function clip(key,label,seconds,loop=false,next='idle') {
    clips[key]={label,duration:seconds,loop,frames:Math.max(24,Math.ceil(seconds*20)),pose:q=>action(key,q),...(!loop&&{next})};
  }
  clip('idle','待机',duration,true);clip('walk',walk,short/(pace?.walk??55),true);clip('run',run,long/(pace?.run??145),true);
  Object.assign(clips.walk,{sync:'gait',stride:short});Object.assign(clips.run,{sync:'gait',stride:long});
  clip('sit',low.has(id)||id==='bee'?'停驻':'歇脚',duration,true);clip('sleep','睡觉',duration*1.4,true);
  clip('lieDown','入睡',1.35,false,'sleep');clip('wake','醒来',1.1);
  clip('loading',watch,2.2,true);clip('groom',groom,1.94,false,'sit');
  clip('stretch',stretch,2.2,true);clip('greet','打招呼',1.23);clip('pet','轻抚',2.14,true);
  clip('pawLeft','左'+tap,0.56);clip('pawRight','右'+tap,0.56);clip('pawBoth',tap,0.64);
  if(id==='dino'){
    clip('pounce','助跑左踢',1.55);
    clip('kickRight','助跑右踢',1.55);
    clips.pounce.frames=clips.kickRight.frames=48;
  }
  if(dog) clip('ballNudge','低头拨球',.74);
  clip('roll','后滚',1.04);clip('rollForward','前滚',1.04);
  clips.roll.frames=clips.rollForward.frames=40;
  clip('spinFall','转晕',1.5);clip('drink','喝水',1.9,true);clip('eat',bird?'啄食':'进食',1.55,true);clip('beg','讨食',1.96,true);
  return {clips,stride};
}

export const dogPantDuration=2.7;

export function applyDogPant(p,elapsed) {
  const envelope=smoothstep(0,0.38,elapsed)*(1-smoothstep(1.35,dogPantDuration,elapsed));
  const breath=0.5-0.5*cos(TAU*2.4*elapsed);
  p.mouth.open=max(p.mouth.open,envelope*(0.44+0.13*breath));
  p.mouth.tongue=envelope*(0.78+0.14*breath);
}

// Live locomotion and cursor cues use the same poses as the motion viewer.
export function companionDynamics(animal) {
  const {clips,id}=animal;
  const dog=animal.species==='犬';
  const ground=groundPace(id,animal.bodyScale);
  let runSeconds=0;
  return {
    alternateGreeting: id==='dino' ? {clip:'yawn', chance:greetingFirePercent/100} : null,
    rollDodge:id==='dino',
    dodgeDistance:TAU*radiusFor(id)*animal.bodyScale,
    startle:({turtle:'trick',snail:'trick',bee:'stretch'})[id],
    update(s,dt,{scale,moved,maxWalk,heading,target,canMove,random,graphManaged}) {
      if(ground&&s.mode==='perform'&&(s.clip==='walk'||s.clip==='run')){
        s.gaitPhase=frac(s.clipTime/clips[s.clip].duration);
        s.gaitMix=Number(s.clip==='run');
        return;
      }
      const blend=ground?smoothstep(maxWalk,maxWalk*ground.run/ground.walk,s.speed):smoothstep(maxWalk*0.85,maxWalk*2.1,s.speed);
      s.gaitMix=mix(s.gaitMix,blend,follow(8,dt));
      const length=mix(clips.walk.stride,clips.run.stride,s.gaitMix);
      s.gaitPhase=frac(s.gaitPhase+moved/max(1,length*scale*(ground?animal.bodyScale:1)));
      s.lookYaw=mix(s.lookYaw,target?clamp(wrapAngle(heading-s.yaw),-0.62,0.62):0,follow(8,dt));
      const running=canMove && moved>0 && s.clip==='run' && s.gaitMix>0.45;
      if(dog) {
        updateDogTail(s,dt,scale);
        if(s.grabbed || s.lift>0 || ['lieDown','sleep','eat','drink'].includes(s.clip)) {
          runSeconds=0;
          s.dogPantTime=null;
        } else {
          if(s.dogPantTime!=null) {
            s.dogPantTime+=dt;
            if(s.dogPantTime>=dogPantDuration) s.dogPantTime=null;
          }
          if(running) runSeconds+=dt;
          else {
            if(runSeconds>=0.85 && s.dogPantTime==null) s.dogPantTime=0;
            runSeconds=0;
          }
        }
      }
      if(id==='dino' && !graphManaged) {
        if(!running) {
          runSeconds=0;
          s.runFireTime=null;
        } else if(runSeconds<5) {
          runSeconds+=dt;
          if(runSeconds>=5-1e-9) {
            runSeconds=5;
            if(random()<0.50) s.runFireTime=0;
          }
        } else if(s.runFireTime!=null) {
          s.runFireTime+=dt;
          if(s.runFireTime>=runningFireDuration) s.runFireTime=null;
        }
      }
    },
    apply(s,p) {
      p.root.yaw=wrapAngle(p.root.yaw+s.yaw);
      if(dog) {
        p.tail.flexSide=s.tailChainSide.map((value,i)=>value+(p.tail.flexSide?.[i]??0));
        p.tail.flexUp=s.tailChainUp.map((value,i)=>value+(p.tail.flexUp?.[i]??0));
      }
      if(s.clip==='roll'||s.clip==='rollForward') return p;
      if(s.lift>0) {
        p.root.y+=s.lift;
        const air=smoothstep(0,18,s.lift);
        p.root.roll+=clamp(s.travelVx/900,-0.3,0.3)*air;
        if(isBird(id)) p.legFL.y=p.legFR.y=air*(16+7*sin(19*s.clipTime));
        else if(id==='snail'||id==='turtle') p.fx.flourish=air;
        else if(id==='cornSnake') {p.tail.side+=.56*air;p.head.pitch+=.3*air;}
        else if(id==='crab') {p.fx.stride=air*.75;p.tail.phase=-TAU*frac(s.clipTime*3.1);}
        else if(id==='bee') p.root.pitch-=.18*air;
        else {
          p.legBL.y+=air*6;p.legBR.y+=air*6;p.tail.side+=0.36*sin(7*s.clipTime)*air;
          if(id!=='dino'){p.legFL.y+=air*3;p.legFR.y+=air*3;}
        }
      }
      if(s.clip!=='sleep' && s.clip!=='lieDown') {
        p.head.yaw+=s.lookYaw*0.62;p.eyes.lookX+=s.lookYaw;
        if(s.meowTime>=0) {
          const voice=clips.greet.pose(clamp(s.meowTime/clips.greet.duration));
          p.mouth.open=voice.mouth.open;p.fx.meow=voice.fx.meow;p.head.pitch+=voice.head.pitch;
        }
      }
      if(dog && s.dogPantTime!=null) applyDogPant(p,s.dogPantTime);
      if(s.clip==='run' && s.runFireTime!=null) applyRunningFire(p,s.runFireTime);
      return p;
    }
  };
}
