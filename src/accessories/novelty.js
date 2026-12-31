import {ball,oval,frame,applyCenteredFit} from './geometry.js';
import {TAU} from '../engine/math.js';
const {sin,cos}=Math;
const sides=[-1,1];
const hatCenters = {
  parting: [0, -2, 5], greenBud: [0, 8, 1], sprout: [0, 10, 0],
  egg: [0, 1, 0], citrus: [0, 8, 0], mushroom: [0, 7, 0],
  chef: [0, 11, 0], party: [0, 15, 0], beret: [-2, 4, 0],
  halo: [0, 16, 0], horns: [0, 6, 6], antenna: [0, 11, 1],
  propeller: [0, 6, 0]
};

export function noveltyHat(s,rig,choice,[a,b],pet,fit) {
  const frog=pet.species==='青蛙';
  const height=pet.id==='snail'?15:frog?19:pet.species==='仓鼠'?15:pet.species==='鸭'?16:18;
  const mount = frame(rig.joints.head,rig.axes.head).offset(0,height,frog?-5:1,0,frog?0.34:0);
  const h = applyCenteredFit(mount, fit, hatCenters[choice]);
  switch(choice) {
    case 'parting':
      for (const d of sides) {
        const lock=h.offset(d*10,-1,5,0,-0.16,-d*0.49);
        oval(s,a,lock,0,0,0,12,10,14);
        oval(s,a,lock,d*8,-3,1,6,10,10);
        oval(s,b,lock,-d*1,4,12,5,1.3,1.3);
      }
      break;
    case 'greenBud': {
      const crest=pet.id==='cockatiel'||pet.id==='chick';
      const stalks=pet.id==='bee'||pet.id==='snail'||pet.id==='crab';
      const wind=sin(rig.pose.tail?.phase??rig.pose.root?.yaw??0);
      const stem=h.offset(crest?4:0,0,crest?7:stalks?-5:1,0.16,0.04,0.052*wind);
      const longEars=pet.species==='猫'||pet.species==='犬'||pet.id==='rabbit';
      const fork=0.3*(stalks||crest?23:longEars?17:13);
      for(let i=0;i<=7;i++) {
        const t=i/7;
        ball(s,stem,-0.39*sin(t*3.7),(fork+4)*t-4,0,1.56-0.37*t,a);
      }
      for(const d of sides) {
        const large=d>0,len=large?19:16;
        const blade=stem.offset(0.2,fork-(large?0:2),0,-d*0.11,-0.09,d*(large?0.63:0.5)+0.045*wind);
        oval(s,a,blade,2*d,0,0,3,1.16,1.15);
        const w=large?6.2:4.9;
        oval(s,b,blade,d*(len*0.56+2),0,0,len*0.49,w,3.25);
        oval(s,b,blade,d*(len*0.97+2),0.35,0,len*0.119,w*0.47,1.61);
        oval(s,a,blade,d*(len*0.47+2),-0.53,2.76,len*0.34,0.61,0.63);
      }
      break;
    }
    case 'sprout':
      oval(s,a,h,0,6,0,1.5,9,1.5);
      for (const d of sides) oval(s,d>0?a:b,h.offset(d*7,14,0,0,0,d*0.51),0,0,0,10,4.8,3.8);
      break;
    case 'egg':
      for(let i=0;i<5;i++) ball(s,h,9*sin(TAU*i/5),-1,8*cos(TAU*i/5),6.8,a);
      oval(s,b,h,0,4,1,8,6.2,8);
      break;
    case 'citrus':
      oval(s,a,h,0,7,0,11,9.5,10);
      oval(s,b,h.offset(5,17,0,0,0,0.38),0,0,0,7,2.5,3.8);
      break;
    case 'mushroom':
      oval(s,b,h,0,1,0,12,6,11);
      oval(s,a,h,0,7,0,21,10,18);
      for(let i=0;i<7;i++) ball(s,h,16*sin(TAU*i/7),11,13*cos(TAU*i/7),3.5,b);
      ball(s,h,0,15,5,4.7,b);
      break;
    case 'chef':
      oval(s,a,h,0,6,0,15,10,14);
      oval(s,b,h,0,3,0,16,2.6,15);
      for (const i of [-1,0,1]) oval(s,a,h,i*10,i?14:17,0,10,10,14);
      break;
    case 'party':
      for(let i=0;i<15;i++) oval(s,i===5||i===10?b:a,h,0,2*i,0,15-i,2.5,15-i);
      ball(s,h,0,29,0,4.5,b);
      break;
    case 'beret': {
      const tilted=h.offset(0,2,0,0,0,-0.23);
      oval(s,b,tilted,0,-1,0,17,5,15);
      oval(s,a,tilted,-2,5,0,21,8,18);
      ball(s,tilted,-2,13,0,3,b);
      break;
    }
    case 'halo':
      for(let i=0;i<40;i++) ball(s,h,20*sin(TAU*i/40),16,18*cos(TAU*i/40),2.4,a);
      oval(s,b,h,12,16,15,1.7,6,1.8);
      oval(s,b,h,12,16,15,5,1.7,1.8);
      break;
    case 'horns':
      for(const d of sides) for(let i=0;i<10;i++) {
        ball(s,h,d*(10+sin(i*0.24)*7),-1+i*1.75,6,7-i*0.61,i<6?a:b);
      }
      break;
    case 'antenna':
      for(const d of sides) {
        const stalk=h.offset(d*8,0,1,0,0,-d*0.41);
        oval(s,a,stalk,0,8,0,1.6,12,1.6);
        ball(s,stalk,0,19,0,5,b);
      }
      break;
    case 'propeller': {
      oval(s,a,h,0,1,0,17,7,15);
      oval(s,b,h,0,9,0,2,7,2);
      const rot=h.offset(0,15,0,rig.pose.tail?.phase*3||0);
      for(const d of sides) oval(s,b,rot,d*10,0,0,10,1.8,4.5);
      ball(s,rot,0,0,0,3.2,a);
    }
  }
}

export function pendant(s,rig,h,choice,[a,b,c],pet,fit) {
  switch(choice) {
    case 'tie':
      ball(s,h,0,-1,2,3.8,a);
      oval(s,a,h,0,-9,2,4,7.5,2);
      oval(s,b,h.offset(0,-10,3.8,0,0,0.48),0,0,0,4.3,1,1);
      break;
    case 'fish':
      oval(s,b,h,-1,-4,1,7,4.4,3);
      for(const d of sides) oval(s,b,h.offset(6,d*2-4,1,0,0,-d*0.58),0,0,0,2.6,3,1.7);
      ball(s,h,-4,-3,3.8,1,a);
      break;
    case 'medal':
      oval(s,b,h,0,-6,2,6.6,7,2.5);
      oval(s,a,h,0,-6,4.5,1.1,3.7,0.7);
      break;
    case 'scarf':
      oval(s,a,h,0,-1,0,14,4,4);
      for(const d of sides) {
        const tip=h.offset(d*7,-1,2,0,0,d*0.3);
        oval(s,a,tip,0,-5,0,4,8,3);
        oval(s,b,tip,0,-11,0,4,1.9,3);
      }
      break;
    case 'carrot':
      for(let i=0;i<8;i++) ball(s,h,0,-3-1.6*i,2,4.5-i*0.47,b);
      for(const d of sides) oval(s,a,h.offset(d*2,1,3,0,0,-d*0.45),0,0,0,2,4,1.6);
      break;
    case 'jersey': {
      const chest=rig.joints.chest ?? rig.joints.body;
      const body=applyCenteredFit(frame(chest,rig.axes.root),fit,[0,-3,4]);
      oval(s,b,body,0,-4,1,19,16,19);
      for(const d of sides) {
        const strap=body.offset(d*9,1,15,0,-0.11,-d*0.18);
        oval(s,a,strap,0,0,0,2.7,14,3.8);
        ball(s,strap,0,-5,3,2,b);
      }
      const t=rig.pose.tail?.phase || rig.pose.fx.phase || 0;
      const hoop=body.offset(20,-8+4*cos(3*t),13,0,0,sin(t));
      ball(s,hoop,0,0,0,9.5,c);
      oval(s,b,hoop,0,0,0,9.8,0.92,9.9);
      oval(s,b,hoop,0,0,0,0.92,9.9,9.9);
      for (const d of sides) oval(s,b,hoop,d*5.6,0,0,2.25,6.2,7.9);
      break;
    }
  }
}

export function facePiece(s,h,choice,[a,b],{y,z}) {
  if (choice==='patch') {
    oval(s,a,h,10,y,z,9,8.5,2);
    oval(s,a,h.offset(-4,y+5,z-2,0,0,-0.34),0,0,0,18,1.35,1.5);
    ball(s,h,14,y+3,z+1.5,1.4,b);
  } else if (choice==='blush') {
    for(const d of sides) {
      const cheek=h.offset(d*14,y-7,z-6,d*0.55);
      oval(s,a,cheek,0,0,0,5.7,2.8,2.1);
      for(const x of [-1.7,1.7]) ball(s,cheek,x,0,2,0.8,b);
    }
  } else if (choice==='moustache') {
    const nose=h.offset(0,y-7,z+4);
    for(const d of sides) for(let i=0;i<9;i++) ball(s,nose,d*i*1.6,-2*sin(i*0.5),0,3.5-i*0.27,a);
    ball(s,nose,0,2,2,2.3,b);
  } else if (choice==='visor') {
    oval(s,a,h,0,y,z,24,7.4,5);
    oval(s,b,h,0,y,z+3,22,2.6,2.8);
    for(const d of sides) oval(s,a,h,d*21,y,9,2.5,3,13);
  }
}
