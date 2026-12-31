import {TAU,bump,mix,smoothstep} from '../../engine/math.js';
import {addDogWag} from './dog-tail.js';
import {canine,paws} from './locomotion.js';

const {sin,cos,PI}=Math;
const pulse=(q,a,b,c,d)=>smoothstep(a,b,q)*(1-smoothstep(c,d,q));
const fore=(p,d)=>p[d<0?'legFR':'legFL'];
const pecks=q=>sin(3*PI*q)**4;

// Each profile owns its bearing posture, manipulation, self-care and feeding.
const dog={
  idle(p,q,a){p.chest.y+=.8*sin(a);p.earR.pitch=.36*bump(q,.7,.11);addDogWag(p.tail,2*a,.34);},
  settle(p,k,s){p.pelvis.y-=k*(s?13:11);p.pelvis.z+=6*k;p.chest.y-=k*(s?11:1);
    p.head.y-=k*(s?24:2);p.head.z+=k*(s?10:0);
    for(const name of paws.slice(2)) p[name].z+=k*(s?3:13);
    if(s) for(const name of paws.slice(0,2)) p[name].z+=8*k;},
  touch(p,k,d){p.chest.x-=3*d*k;p.head.x-=1.8*d*k;p.chest.roll=-.15*d*k;
    Object.assign(fore(p,d),{y:11*k,z:15.5+9*k,curl:.38*k});},
  groom(p,k,a){p.head.yaw=.44*sin(5*a)*k;p.head.roll=.22*cos(5*a)*k;
    p.earL.pitch=.7*k*sin(5*a-.7);p.earR.pitch=.7*k*sin(5*a-1.2);},
  display(p,k,a){p.chest.y-=12*k;p.head.y-=16*k;p.legFL.z+=10*k;p.legFR.z+=10*k;addDogWag(p.tail,4*a,.85*k);},
  feed(p,b,d){p.chest.y-=7;p.head.y-=22;p.head.z+=9;p.head.pitch+=.58;p.mouth.open=d?.22+.16*b:.4+.32*b;p.mouth.tongue=d?b:0;},
  nudge(p,k){p.chest.y-=6*k;p.head.y-=16*k;p.head.z+=9*k;p.head.pitch+=.47*k;p.mouth.open=k;}
};
const rabbit={
  idle(p,q,a){p.pelvis.y-=5;p.chest.y-=3;p.legBL.z+=7;p.legBR.z+=7;p.head.z+=.85*sin(7*a);
    p.earL.pitch=.48*bump(q,.36,.15);p.earR.pitch=.41*bump(q,.66,.17);},
  settle(p,k,s){p.pelvis.y-=4*k;p.chest.y-=k*(s?10:4);p.head.y-=k*(s?17:5);
    p.legFL.z+=8*k;p.legFR.z+=8*k;p.earL.pitch-=k*(s?1.05:.3);p.earR.pitch-=k*(s?.99:.26);},
  touch(p,k,d){p.chest.z+=7*k;p.head.z+=8*k;p.legFL.y=p.legFR.y=5*k;
    p.legFL.z+=9*k;p.legFR.z+=9*k;p.head.yaw=.16*d*k;},
  groom(p,k,a){p.pelvis.y-=3*k;p.chest.y+=4*k;p.chest.z-=6*k;p.head.z-=9*k;p.head.y-=8*k;p.head.pitch+=.49*k;
    for(const d of [-1,1]) {const f=fore(p,d);f.x-=3*d*k;f.y=(20+4*sin(4*a+d*.6))*k;}},
  display(p,k){p.chest.y+=8*k;p.chest.z-=12*k;p.head.z-=14*k;p.legFL.y=p.legFR.y=14*k;
    p.legBL.z+=6*k;p.legBR.z+=6*k;},
  feed(p,b,d){p.head.y-=d?22:17;p.head.z+=10;p.head.pitch+=d?.56:.32;p.mouth.open=.13+.31*b;}
};
const raccoon={
  idle(p,q,a){p.chest.y-=3;p.head.z+=4;p.head.y-=2;p.head.yaw=.25*sin(2*a);p.tail.side=.37*sin(a);p.tail.lift=.19;p.tail.curlUp=.18;},
  settle(p,k,s){p.pelvis.y-=9*k;p.pelvis.z+=7*k;p.chest.y-=k*(s?9:2);p.head.y-=k*(s?21:4);
    p.legBL.z+=10*k;p.legBR.z+=10*k;p.tail.side+=k*(s?1.1:.32);},
  touch(p,k,d){p.chest.x-=2*d*k;p.head.pitch+=.38*k;
    for(const sign of [-1,1]) if(!d||sign===d){const f=fore(p,sign);f.x-=3*sign*k;f.y=10*k;f.z+=11*k;f.curl=.62*k;}},
  groom(p,k,a){p.pelvis.y-=8*k;p.chest.z-=9*k;p.chest.y+=4*k;p.head.z-=7*k;p.head.pitch+=.38*k;
    for(const d of [-1,1]){const f=fore(p,d);f.x-=4*d*k;f.y=(16+4*d*sin(5*a))*k;f.z+=(4+3*d*cos(5*a))*k;f.curl=.62*k;}},
  display(p,k){p.pelvis.y-=5*k;p.pelvis.z+=8*k;p.chest.z-=9*k;p.chest.y+=8*k;p.head.y+=6*k;p.head.z-=10*k;p.legFL.y=p.legFR.y=18*k;},
  feed(p,b,d){if(d){p.head.y-=23;p.head.pitch=.53;p.head.z+=7;}else{this.groom(p,.72,b*.28);p.head.y-=9;p.head.z+=3;}p.mouth.open=.13+.35*b;}
};
const lamb={
  idle(p,q,a){p.head.pitch=.17+.05*cos(a);p.earL.pitch=.23*bump(q,.32,.13);p.earR.pitch=.28*bump(q,.68,.12);p.tail.lift=.28;},
  settle(p,k,s){p.chest.y-=11*k;p.pelvis.y-=10*k;p.legFL.z-=9*k;p.legFR.z-=9*k;p.legBL.z+=9*k;p.legBR.z+=9*k;p.head.y-=k*(s?21:10);},
  touch(p,k,d,q){p.chest.x-=2.8*d*k;p.head.pitch+=.26*k;const f=fore(p,d);f.y=8*k;f.z+=k*10*cos(PI*q);f.curl=.39*k;},
  groom(p,k,a){p.head.yaw=.43*k*sin(5*a);p.chest.roll=.18*k*sin(5*a-.8);p.pelvis.roll=.13*k*sin(5*a-1.4);
    p.earL.pitch+=.54*k*sin(5*a-1.1);p.earR.pitch-=.54*k*sin(5*a-1.3);},
  display(p,k){p.head.y+=6*k;p.head.pitch-=.29*k;p.tail.side=.6*k;},
  feed(p,b){p.head.y-=25;p.head.z+=12;p.head.pitch+=.69;p.head.yaw+=.12*b;p.mouth.open=.15+.26*b;}
};

function bird(chick){
  return {
    idle(p,q,a){p.legBL.x=6.7;p.legBR.x=-6.7;p.legBL.z=p.legBR.z=-14;
      p.head.yaw=(chick?.42:.61)*sin(a)**3;p.head.pitch=(chick?.11:.08)*sin(2*a);
      p.head.roll=(chick?.16:.29)*bump(q,.52,.14);p.earL.pitch=chick?.1*cos(a):.39+.23*cos(a);},
    settle(p,k,s){p.pelvis.y-=k*(chick?12:s?6:3);p.chest.y-=k*(chick?5:3);p.head.y-=k*(s?(chick?15:10):3);
      p.head.yaw+=k*(s?(chick?.99:2.05):.08);p.head.pitch+=k*(s?.56:.15);
      if(!chick){p.chest.x+=3*k;p.legBR.y+=k*(s?7:5);p.legBR.curl=.7*k;}},
    touch(p,k,d){p.head.y-=k*(chick?22:12);p.head.z+=k*(chick?13:10);p.head.yaw=.24*d*k;
      p.head.pitch+=k*(chick?1:.56);p.chest.z+=4*k;p.mouth.open=(chick?.24:.52)*k;},
    groom(p,k,a){p.head.yaw+=k*(chick?1.25:1.62);p.head.pitch+=k*(.49+.24*sin(5*a));p.legFL.y=k*(chick?9:14);p.legFL.z+=9*k;p.earL.pitch-=.35*k;},
    display(p,k,a){if(chick)p.legFL.y=p.legFR.y=k*(12+9*cos(5*a));else{p.legFL.y=k*24;p.legFL.z+=13*k;p.legBR.z-=9*k;p.tail.side=-.48*k;p.earL.pitch+=k*.61;}},
    feed(p,b,d,q){const down=d?bump(q,.22,.19):chick?b:.68+.28*b;const swallow=d?bump(q,.65,.23):0;
      p.head.y-=down*(chick?27:20);p.head.z+=down*(chick?12:15);p.head.pitch+=.98*down-.64*swallow;p.mouth.open=.43*down;}
  };
}

const turtle={
  idle(p,q,a){p.head.z+=2.6*sin(a);p.head.pitch=.12+.1*cos(a);},
  settle(p,k,s){p.fx.flourish=k*(s?1:.38);p.chest.y-=5*k;p.head.y-=10*k;},
  touch(p,k,d){p.head.z+=11*k;p.head.yaw=.31*d*k;fore(p,d).y=4*k;},
  groom(p,k){p.fx.flourish=k;p.head.y-=10*k;},
  display(p,k){p.head.z+=12*k;p.head.y+=5*k;p.head.pitch-=.3*k;},
  feed(p,b,d){p.head.z+=13;p.head.y-=18;p.head.pitch+=.34;p.mouth.open=(d?.25:.65)*b;}
};
const gecko={
  idle(p,q,a){p.chest.y-=3;p.head.y-=8;p.head.pitch=.07*cos(a);p.tail.side=.23*sin(a);},
  settle(p,k,s){p.chest.y-=6*k;p.head.y-=k*(s?13:6);p.legFL.x+=3*k;p.legFR.x-=3*k;p.tail.side+=.85*k;},
  touch(p,k,d){p.chest.x-=2*d*k;p.head.yaw=.28*d*k;const f=fore(p,d);f.y=5*k;f.z+=10*k;},
  groom(p,k,a){p.head.pitch+=.11*k;p.head.z+=2*k;p.fx.flourish=k*(.5+.5*cos(4*a));},
  display(p,k){p.chest.y+=4*k;p.head.y+=6*k;p.head.pitch-=.18*k;p.tail.side+=.85*k;},
  feed(p,b,d){p.head.y-=15;p.head.z+=7;p.head.pitch+=.32;p.mouth.open=.3*b;p.fx.flourish=(d?.7:.3)*b;}
};
const chameleon={
  idle(p,q,a){p.chest.x=.85*sin(a);p.head.yaw=.07*cos(a);p.tail.side=.2;},
  settle(p,k,s){p.chest.y-=4*k;p.head.y-=k*(s?11:6);p.head.pitch+=.18*k;p.tail.side-=.65*k;},
  touch(p,k,d){p.head.yaw=.14*d*k;p.head.z+=4*k;p.fx.flourish=k**3;p.mouth.open=k**3;},
  groom(p,k,a){p.head.yaw=.1*k*sin(a);p.eyes.lookX=k*sin(3*a);p.eyes.lookY=.7*k*cos(2*a);},
  display(p,k){p.head.y+=8*k;p.head.pitch-=.26*k;p.tail.side-=1.1*k;fore(p,1).y=4*k;},
  feed(p,b,d){p.head.y-=10;p.head.pitch+=.18;p.fx.flourish=(d?.16:.7)*b**2;p.mouth.open=b;}
};
const snail={
  idle(p,q,a){p.head.z+=1.2*sin(a);p.head.x+=1.1*cos(a);p.head.pitch+=.07*cos(a);},
  settle(p,k,s){p.fx.flourish=k*(s?1:.52);p.head.y-=k*(s?20:8);},
  touch(p,k,d){p.head.x+=9*d*k;p.head.z+=8*k;p.head.yaw=.26*d*k;},
  groom(p,k,a){p.fx.flourish=k*(.65+.35*sin(2*a));},
  display(p,k){p.head.y+=6*k;p.head.z+=10*k;},
  feed(p,b){p.head.y-=25;p.head.z+=10;p.head.pitch+=.4;p.mouth.open=.15*b;}
};
const cornSnake={
  idle(p,q,a){p.tail.wave=.43;p.tail.side=.22;p.head.yaw=.19*cos(a);},
  settle(p,k,s){p.tail.side=mix(.22,s?1:.8,k);p.head.y-=14*k;p.head.z-=8*k;},
  touch(p,k,d){p.head.x+=5*d*k;p.head.z+=7*k;p.head.yaw=.21*d*k;p.fx.flourish=k;},
  groom(p,k,a){p.tail.side+=.66*k;p.head.yaw=.4*k*sin(2*a);},
  display(p,k){p.head.y+=28*k;p.head.pitch-=.24*k;p.tail.side+=.42*k;},
  feed(p,b,d){p.head.y-=12;p.head.z+=7;p.head.pitch+=.27;p.mouth.open=(d?.22:.75)*b;}
};
const bee={
  idle(p,q,a){p.root.x=1.8*sin(a);p.root.y=3.3+2*cos(2*a);p.root.roll=.09*sin(a);},
  settle(p,k){p.root.x*=1-k;p.root.y=mix(p.root.y,.65,k);p.root.roll*=1-k;p.fx.flourish=k;},
  touch(p,k,d){p.root.x+=4*d*k;p.root.y-=8*k;p.root.pitch+=.36*k;p.head.z+=5*k;p.mouth.open=k;},
  groom(p,k,a){p.root.y-=6*k;p.legFL.y=k*(15+4*sin(4*a));p.legFR.y=k*(15-4*sin(4*a));p.fx.flourish=k;},
  display(p,k,a){p.root.y+=19*k;p.root.roll+=.21*k*sin(a);p.root.x+=9*k*sin(a);},
  feed(p,b){p.root.y-=8;p.head.y-=15;p.head.pitch+=.46;p.mouth.open=.7+.3*b;p.fx.flourish=.78;}
};
const crab={
  idle(p,q,a){p.eyes.lookX=.6*sin(a);p.legFL.curl=.82*bump(q,.34,.105);p.legFR.curl=.82*bump(q,.66,.105);},
  settle(p,k,s){p.chest.y-=10*k;p.head.y-=k*(s?28:17);p.eyes.lookY-=4*k;},
  touch(p,k,d){p.head.roll=.17*d*k;for(const sign of [-1,1]) if(!d||sign===d){
    const f=fore(p,sign);f.y+=21*k;f.z+=10*k;f.curl=k;}},
  groom(p,k,a){p.legFL.z+=8*k;p.legFR.z+=8*k;p.legFL.curl=k*(.65+.35*sin(5*a));p.legFR.curl=k*(.65-.35*sin(5*a));p.eyes.lookY-=2*k;},
  display(p,k){p.legFL.y+=27*k;p.legFR.y+=27*k;p.legFL.curl=p.legFR.curl=.96*k;},
  feed(p,b){p.legFL.y+=8*b;p.legFR.y+=8*(1-b);p.legFL.curl=b;p.legFR.curl=1-b;p.eyes.lookY=-2;}
};

const profiles={rabbit,raccoon,lamb,chick:bird(true),cockatiel:bird(false),turtle,gecko,chameleon,snail,cornSnake,bee,crab};
const low=new Set(['crab','turtle','snail','gecko','chameleon','cornSnake']);

export function speciesAction(id,key,p,q) {
  const profile=canine[id]?dog:profiles[id],a=TAU*q,k=sin(PI*q)**2;
  const d=key==='pawLeft'?1:key==='pawRight'?-1:0;
  const beat=.5-.5*cos(3*a);
  p.tail.phase=a;p.eyes.open=1-bump(q,.85,.038);p.fx.phase=q;
  profile.idle(p,q,a);
  switch(key) {
    case 'sit': case 'sleep': case 'lieDown': case 'wake': {
      const t=smoothstep(0,1,q),amount=key==='lieDown'?t:key==='wake'?1-t:1,sleep=key!=='sit';
      profile.settle(p,amount,sleep);
      if(sleep){p.eyes.open*=1-amount;p.tail.wagSin*=1-amount;p.tail.wagCos*=1-amount;p.fx.zzz=amount;}
      break;
    }
    case 'loading':
      p.eyes.lookX+=.63*sin(a);
      if(id==='turtle'||id==='snail'||id==='bee') profile.display(p,.7*k,a);
      else if(id==='crab') p.eyes.lookY+=2*k;
      else if(id==='chameleon') profile.groom(p,k,a);
      else{p.head.roll+=.31*k;p.head.yaw+=.28*k;p.earL.pitch+=.56*k;}
      break;
    case 'greet':
      if(profile===dog||id==='chick'||id==='cockatiel'||id==='lamb'){
        p.mouth.open=k*beat;p.head.pitch-=.3*k*beat;
        if(profile===dog)addDogWag(p.tail,4*a,.8*k);
        if(id==='cockatiel')p.earL.pitch+=.9*k;
      }else profile.display(p,.65*k,a);
      p.fx.meow=k;
      break;
    case 'pet':
      p.eyes.happy=.72*k;
      if(profile===dog)addDogWag(p.tail,3*a,.78*k);
      else if(low.has(id))profile.settle(p,.36*k,false);
      else p.head.roll+=.27*k;
      break;
    case 'pawLeft': case 'pawRight': case 'pawBoth':profile.touch(p,bump(q,.41,.37),d,q);break;
    case 'groom':profile.groom(p,k,a);break;
    case 'stretch':profile.display(p,k,a);break;
    case 'ballNudge':dog.nudge(p,bump(q,.41,.36));break;
    case 'spinFall': {
      p.root.yaw+=TAU*smoothstep(.12,.9,q);
      p.eyes.dizzy=k;
      if(id==='bee'){p.root.roll+=.4*k;p.root.y+=8*k;}
      else if(id==='cornSnake')p.tail.side+=.75*k;
      else if(id==='crab'){p.tail.phase=-a;p.fx.stride=k;}
      else if(id==='snail')p.head.x+=6*k;
      else for(const [i,name] of paws.entries())p[name].y+=4*k*Math.max(0,(-1)**i*sin(3*a));
      break;
    }
    case 'beg':
      if(profile===dog){profile.settle(p,k,false);p.head.pitch-=.34*k;addDogWag(p.tail,3*a,.47*k);}
      else if(id==='chick'||id==='cockatiel'){p.head.y+=4*k;p.earL.pitch+=.55*k;p.mouth.open=.55*pecks(q);}
      else profile.display(p,.45*k,a);
      break;
    case 'eat': case 'drink':profile.feed(p,id==='chick'&&key==='eat'?pecks(q):beat,key==='drink',q);break;
    case 'peck':profile.touch(p,pecks(q),0,q);break;
    case 'trick':
      if(id==='rabbit'){p.earL.pitch+=.7*k*sin(a);p.earR.pitch-=.75*k*sin(a);p.head.roll=.29*k*cos(a);}
      else if(id==='cornSnake'){profile.display(p,k);p.fx.flourish=k*(.5+.5*cos(4*a));}
      else if(id==='cockatiel'){p.earL.pitch+=1.18*k;p.head.pitch+=.32*k*sin(4*a);p.mouth.open=k*pecks(q);}
      else if(id==='crab'){
        p.fx.flourish=pulse(q,.18,.24,.31,.42)+pulse(q,.42,.48,.56,.68)+pulse(q,.69,.75,.81,.92);
        p.legFL.curl=p.legFR.curl=0;p.legFL.y=p.legFR.y=14*k;
      }else if(id==='bee'){profile.display(p,k,a);p.root.pitch=.25*k*sin(2*a);}
      else if(id==='chameleon')profile.touch(p,pulse(q,.32,.44,.52,.68),0,q);
      else profile.groom(p,k,a);
      break;
  }
  return p;
}
