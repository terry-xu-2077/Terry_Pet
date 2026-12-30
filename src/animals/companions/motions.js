import {crabStride} from './crab.js';
import {Pose} from '../cat/pose.js';
import {TAU,clamp,mix,frac,smoothstep,bump,wrapAngle,follow} from '../../engine/math.js';
import {gait,dinoStride} from './rig.js';
import {isBird} from './birds.js';
import {addDogWag,updateDogTail} from './dog-tail.js';

const {sin,cos,abs,max}=Math;
// Labels and tempo follow anatomy. The action keys are shared with the input,
// feeding and ball systems. All poses below start from neutral joint targets.
const traits={
  chick:[2.1,'碎步','扑翅跑','啄地','抖翅','歪头听','展小翅'],
  cockatiel:[3.1,'点头踱步','展翅快走','探喙','理羽','竖冠听声','展开双翼'],
  gecko:[3.2,'摇摆走','迈腿快跑','伸手','捧脸','抬手张望','翘尾伸腰'],
  chameleon:[5.1,'试探慢行','贴地疾走','探舌','转眼观察','探枝','昂头卷尾'],
  snail:[5.6,'蠕行','伸缩滑行','伸触角','收触角','探路','探出壳'],
  bee:[2.3,'悬飞','疾飞','点花','理触须','空中侧倾','振翅升高'],
  crab:[2.8,'横着走','横冲直撞','挥钳','理钳','眼柄探看','双钳高举'],
  turtle:[5.3,'慢爬','快爬','探脚','缩头','探出壳','伸长脖子'],
  cornSnake:[4.4,'游走','疾游','探信','盘身','抬头探路','昂首'],
  dino:[3.8,'踏步','大步奔跑','头撞','抖背鳍','歪头嗅','昂首摆尾'],
  rabbit:[2.9,'蹦跳','飞跃','双手推','揉鼻子','竖耳听','抻后腿'],
  raccoon:[3.5,'踮脚走','小跑','拨弄','搓洗','探身看','举手伸腰'],
  lamb:[3.7,'踏蹄','蹦跑','刨蹄','抖毛','侧耳听','扬蹄'],
  dog:[3,'迈步','疾跑','搭爪','甩耳','歪头听','邀请玩耍']
};
const floating=new Set(['cornSnake','bee','snail']);
const low=new Set(['turtle','chameleon','snail','cornSnake','crab']);
const steps={chick:[26,46],cockatiel:[32,60],crab:crabStride,gecko:[31,52],chameleon:[28,48],
  turtle:[28,48],snail:[22,48],cornSnake:[56,86],rabbit:[42,74],bee:[68,115],dino:dinoStride};

export function motionSet(id,dog) {
  const bird=isBird(id),ground=low.has(id),wing=bird||id==='bee';
  const [duration,walk,run,tap,groom,watch,stretch]=traits[dog?'dog':id];
  const [short,long]=steps[id]??[44,84];
  function rest(q) {
    const p=Pose.rest(),a=TAU*q,s=sin(a),c=cos(a);
    p.tail.phase=a;
    p.eyes.open=1-bump(q,0.76,0.036);
    p.chest.y+=0.82*s;
    p.head.y+=0.95*sin(a-0.33);
    if(bird) {
      p.legBL.x=7;p.legBR.x=-7;p.legBL.z=p.legBR.z=-14;
      p.head.yaw=(id==='chick'?0.32:0.58)*s**3;
      p.head.pitch=(id==='chick'?0.15:0.055)*sin(2*a);
      p.earL.pitch=0.25*c;
      p.tail.side=0.21*sin(a-0.7);
    } else if(dog) {
      addDogWag(p.tail,2*a+0.24*sin(a),0.38+0.13*sin(a));
      p.head.pitch=-0.08+0.04*c;
      p.mouth.open=0.25+0.21*sin(4*a);
      p.earR.pitch=0.27*bump(q,0.38,0.1);
    } else if(id==='rabbit') {
      p.earL.pitch=0.32*sin(a); p.earR.pitch=-0.24*sin(a-0.6);
      p.head.z+=0.9*sin(5*a);p.head.yaw=0.11*c;
    } else if(id==='raccoon') {
      p.chest.y-=3;p.head.z+=3;p.tail.side=0.5*s;
      p.head.yaw=0.27*sin(2*a);p.head.pitch=0.1+0.09*c;
    } else if(id==='lamb') {
      p.head.pitch=0.15+0.12*s;p.earL.pitch=0.25*c;p.earR.pitch=-0.25*c;
    } else if(id==='dino') {
      p.head.pitch=-0.12*c;p.tail.side=0.52*s;p.legFL.y=3+3*s;p.legFR.y=3-3*s;
    } else if(id==='gecko') {
      p.head.roll=0.12*s;p.legFL.y=5+5*c;p.legFR.y=5-5*c;
    } else if(id==='bee') {
      p.root.x=2*s;p.root.roll=0.08*sin(2*a);
    } else if(id==='crab') {
      p.head.yaw=0.16*s;p.eyes.lookX=0.85*sin(2*a);
      p.legFL.curl=.86*bump(q,.31,.095);
      p.legFR.curl=.86*bump(q,.59,.095);
    } else {
      p.head.z+=(id==='snail'?6:3)*s;p.head.yaw=(id==='cornSnake'?0.36:0.17)*c;
      p.head.pitch=(id==='turtle'?0.11:0.06)*s;
    }
    return p;
  }
  function stride(q,speed) {
    const p=Pose.rest();
    p.tail.phase=-TAU*q;
    return gait(p,id,speed,dog);
  }
  function settle(p,k,sleep) {
    if(id==='dino'&&!sleep) {
      p.pelvis.y-=9*k; p.chest.y-=3*k; p.chest.z-=14*k;
      p.head.z-=14*k; p.head.y+=6*k;
      for(const leg of [p.legBL,p.legBR]) {leg.z+=34*k;leg.y+=3*k;}
      p.tail.side*=1-k;
      return p;
    }
    if(!ground) {
      p.chest.y-=(bird?3:8)*k;p.pelvis.y-=12*k;
      p.head.y-=(sleep?25:bird?5:10)*k;
      p.legBL.z+=k*(bird?3:10);p.legBR.z+=k*(bird?3:10);
      p.legFL.y*=1-k;p.legFR.y*=1-k;
    } else {
      p.head.y-=(sleep?29:8)*k;p.chest.y-=7*k;
      if(id==='snail'||id==='turtle') p.fx.flourish=k*(sleep?1:0.26);
    }
    if(sleep) {
      p.head.yaw+=k*(bird?1.15:id==='cornSnake'?0.84:0.26);
      p.head.roll+=k*(bird?0.32:0.09);
      p.eyes.open*=1-k;p.mouth.open*=1-k;p.fx.zzz=k;
      p.tail.wagSin*=1-k;
      p.tail.wagCos*=1-k;
      if(id==='rabbit') p.earL.pitch=p.earR.pitch=-0.96*k;
    }
    p.tail.side*=1-k*0.88;
    return p;
  }
  function reach(p,d,k) {
    p.head.yaw+=d*0.24*k;
    if(bird||floating.has(id)||id==='chameleon') {
      p.head.y-=k*(bird?17:8);p.head.z+=k*(bird?14:11);p.head.pitch+=k*(bird?0.73:0.19);
      if(id==='cornSnake'||id==='chameleon') p.fx.flourish=k;
      if(id==='bee') p.root.pitch-=0.34*k;
      if(id==='snail') p.head.x+=d*k*6;
    } else {
      for(const sign of [-1,1]) if(!d||sign===d) {
        const leg=p[sign>0?'legFL':'legFR'];
        leg.y+=k*(id==='crab'?27:16);leg.z+=k*(id==='gecko'?8:15);
        leg.curl=(id==='crab'?1:0.54)*k;
      }
      p.chest.roll+=d*k*0.13;
    }
    return p;
  }
  function flourish(p,k,a) {
    const w=sin(3*a);
    if(wing) {
      p.legFL.y=p.legFR.y=k*(20+4*w);p.earL.pitch+=k*0.7;
      if(id==='bee') p.root.y+=11*k;
    } else if(ground) {
      p.head.z+=k*12;p.head.pitch-=k*0.29;
      if(id==='crab') p.legFL.y=p.legFR.y=30*k;
      if(id==='cornSnake') p.head.y+=k*18;
    } else if(dog) {
      p.head.y-=21*k;p.chest.y-=11*k;p.legFL.z+=11*k;p.legFR.z+=11*k;
      addDogWag(p.tail,3*a,0.8*k);
    } else if(id==='rabbit') {
      p.legBL.z-=13*k;p.legBR.z-=13*k;p.pelvis.y-=8*k;p.earR.pitch-=0.6*k;
    } else {
      p.head.pitch-=0.28*k;p.legFL.y+=k*22;p.legFR.y+=k*22;
      p.chest.y+=5*k;p.tail.side+=w*k*0.63;
    }
    return p;
  }
  function action(key,q) {
    const p=rest(q),a=TAU*q,k=sin(Math.PI*q)**2,w=sin(3*a),beat=0.5-0.5*cos(3*a);
    p.fx.phase=q;
    switch(key) {
      case 'idle': return p;
      case 'walk': return stride(q,0);
      case 'run': return stride(q,1);
      case 'sit': return settle(p,1,false);
      case 'sleep': return settle(p,1,true);
      case 'lieDown': return settle(p,smoothstep(0,1,q),true);
      case 'wake': return settle(p,1-smoothstep(0,1,q),true);
      case 'loading':
        p.head.roll+=k*(bird?0.58:ground?0.18:0.39);p.head.yaw+=0.29*k;
        p.earL.pitch+=k*0.82;p.head.z+=k*(ground?10:3);p.eyes.lookX=w*k;
        break;
      case 'greet':
        p.mouth.open=k*(bird?beat:0.72+0.28*w);p.fx.meow=k;
        p.head.pitch-=0.27*p.mouth.open;
        if(dog) addDogWag(p.tail,3*a,0.85*k);
        else flourish(p,0.62*k,a);
        break;
      case 'pet':
        p.eyes.happy=k;p.head.roll+=0.27*sin(a);p.head.pitch-=0.21*k;
        if(dog) addDogWag(p.tail,3*a,0.8*k);
        else p.tail.side+=0.23*w;
        if(bird) p.earL.pitch+=k;
        if(id==='turtle'||id==='snail') p.fx.flourish=0.45*k;
        break;
      case 'pawLeft': case 'pawRight': case 'pawBoth':
        if(id==='dino') {
          const wind=bump(q,0.18,0.17),hit=bump(q,0.42,0.27);
          p.head.z+=20*hit-8*wind; p.head.y-=10*hit;
          p.head.pitch+=0.41*hit-0.25*wind;
          p.chest.z+=16*hit; p.chest.y-=9*hit;
          p.head.yaw=(key==='pawBoth'?0:key==='pawLeft'?1:-1)*0.13*hit;
          p.tail.side-=0.7*hit;
          return p;
        }
        return reach(p,key==='pawBoth'?0:key==='pawLeft'?1:-1,bump(q,0.41,0.4));
      case 'stretch': return flourish(p,k,a);
      case 'groom':
        if(id==='turtle'||id==='snail'||id==='bee') p.fx.flourish=k;
        else if(bird) {p.head.yaw+=1.22*k;p.legFL.y=17*k;p.head.pitch+=k*(0.51+0.18*w);}
        else if(id==='rabbit'||id==='raccoon'||id==='gecko') {
          settle(p,k,false);p.head.pitch+=0.36*k;
          p.legFL.y= k*(21+6*w);p.legFR.y=k*(21-6*w);p.legFL.x-=5*k;p.legFR.x+=5*k;
        } else {p.head.yaw+=0.61*w*k;p.earL.pitch+=k*cos(3*a);p.earR.pitch-=k*cos(3*a);}
        break;
      case 'pounce': {
        if(id==='dino') {
          const rush=smoothstep(0,0.1,q)*(1-smoothstep(0.46,0.62,q));
          const kick=smoothstep(0.55,0.7,q)*(1-smoothstep(0.75,0.96,q));
          const knee=bump(q,0.56,0.16), land=bump(q,0.91,0.09);
          const drive=Pose.lerp(p,stride(q*2.7,1),rush);
          drive.fx.kick=kick;
          drive.legBL.z+=14*knee+42*kick;
          drive.legBL.y+=15*knee+5*kick;
          drive.legBL.x-=6*kick;
          drive.legBR.z-=7*kick;
          drive.chest.z-=14*kick;
          drive.head.z-=15*kick;
          drive.head.pitch-=0.17*kick;
          drive.pelvis.y-=4*land; drive.chest.y-=5*land;
          drive.legFR.y+=17*kick;
          drive.tail.side-=0.84*kick;
          return drive;
        }
        const t=clamp((q-0.36)/0.37),air=4*t*(1-t);
        p.root.y+=air*(wing?38:ground?8:25);
        p.root.squash-=0.12*(bump(q,0.25,0.15)+bump(q,0.78,0.11));
        if(wing) flourish(p,air,a);
        return reach(p,0,bump(q,0.7,0.19));
      }
      case 'roll': case 'rollForward': case 'spinFall':
        p.root.pivotY=ground?17:24;
        if(wing||ground) {p.root.yaw=TAU*smoothstep(0,1,q);flourish(p,k,a);}
        else {p.root.roll=TAU*smoothstep(0,1,q)*(key==='roll'?-1:1);p.legBL.y+=k*14;p.legBR.y+=k*14;}
        p.root.y+=10*k;
        if(key==='spinFall') p.eyes.dizzy=k;
        break;
      case 'beg':
        p.head.pitch-=0.36*k;p.mouth.open=beat;p.root.y+=beat*(ground?1:4);
        if(bird||id==='gecko') flourish(p,beat,a);
        break;
      case 'drink': case 'eat':
        p.head.y-=(ground?23:bird?28:30)*(0.75+0.25*beat);
        p.head.z+=bird?16:10;p.chest.y-=7;p.head.pitch+=bird?0.75:0.54;
        p.mouth.open=key==='eat'?beat:0.32*beat;
        if(id==='chameleon'||id==='gecko'||id==='cornSnake') p.fx.flourish=0.28*beat;
        break;
    }
    return p;
  }
  const clips={};
  function clip(key,label,seconds,loop=false,next='idle') {
    clips[key]={label,duration:seconds,loop,frames:Math.max(24,Math.ceil(seconds*20)),pose:q=>action(key,q),...(!loop&&{next})};
  }
  clip('idle','待机',duration,true);clip('walk',walk,short/55,true);clip('run',run,long/145,true);
  Object.assign(clips.walk,{sync:'gait',stride:short});Object.assign(clips.run,{sync:'gait',stride:long});
  clip('sit',ground?'停驻':'歇脚',duration,true);clip('sleep','睡觉',duration*1.4,true);
  clip('lieDown','入睡',1.35,false,'sleep');clip('wake','醒来',1.1);
  clip('loading',watch,2.2,true);clip('groom',groom,1.94,false,'sit');
  clip('stretch',stretch,2.2,true);clip('greet','打招呼',1.23);clip('pet','轻抚',2.14,true);
  clip('pawLeft','左'+tap,0.56);clip('pawRight','右'+tap,0.56);clip('pawBoth',tap,0.64);
  clip('pounce',id==='dino'?'飞奔猛踹':wing?'扑翅接球':ground?'探身接球':'跃起接球',1.55);
  clip('roll',wing||ground?'旋身':'侧滚',0.85);clip('rollForward',wing||ground?'转身':'反向滚',0.85);
  clip('spinFall','转晕',1.5);clip('drink','喝水',1.9,true);clip('eat',bird?'啄食':'进食',1.55,true);clip('beg','讨食',1.96,true);
  return {clips,stride};
}

// Live locomotion and cursor cues use the same poses as the motion viewer.
export function companionDynamics(animal) {
  const {clips,id}=animal;
  const dog=animal.species==='犬';
  return {
    shotPursuit:id==='snail'?0.55:undefined,
    dodgeDistance:low.has(id)?36:isBird(id)||id==='bee'?68:94,
    update(s,dt,{scale,moved,maxWalk,heading,target}) {
      const blend=smoothstep(maxWalk*0.85,maxWalk*2.1,s.speed);
      s.gaitMix=mix(s.gaitMix,blend,follow(8,dt));
      const length=mix(clips.walk.stride,clips.run.stride,s.gaitMix);
      s.gaitPhase=frac(s.gaitPhase+moved/max(8,length*scale));
      s.lookYaw=mix(s.lookYaw,target?clamp(wrapAngle(heading-s.yaw),-0.62,0.62):0,follow(8,dt));
      if(dog) updateDogTail(s,dt,scale);
    },
    apply(s,p) {
      p.root.yaw=wrapAngle(p.root.yaw+s.yaw);
      if(dog) {
        p.tail.flexSide=s.tailChainSide.map((value,i)=>value+(p.tail.flexSide?.[i]??0));
        p.tail.flexUp=s.tailChainUp.map((value,i)=>value+(p.tail.flexUp?.[i]??0));
      }
      if(s.lift>0) {
        p.root.y+=s.lift;
        const air=smoothstep(0,18,s.lift);
        p.root.roll+=clamp(s.travelVx/900,-0.3,0.3)*air;
        if(isBird(id)) p.legFL.y=p.legFR.y=air*(16+7*sin(19*s.clipTime));
        else if(id==='snail'||id==='turtle') p.fx.flourish=air;
        else {p.legBL.y+=air*6;p.legBR.y+=air*6;p.tail.side+=0.36*sin(7*s.clipTime)*air;}
      }
      if(s.clip!=='sleep' && s.clip!=='lieDown') {
        p.head.yaw+=s.lookYaw*0.62;p.eyes.lookX+=s.lookYaw;
        if(s.meowTime>=0) {
          const voice=clips.greet.pose(clamp(s.meowTime/clips.greet.duration));
          p.mouth.open=voice.mouth.open;p.fx.meow=voice.fx.meow;p.head.pitch+=voice.head.pitch;
        }
      }
      return p;
    }
  };
}
