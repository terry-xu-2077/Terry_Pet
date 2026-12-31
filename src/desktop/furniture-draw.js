import {drawBicycle} from '../engine/render/bicycle.js';
import {TAU,frac,clamp} from '../engine/math.js';
import {wheelAngle,wheelDrive,wheelRadius,wheelTread} from '../behavior/antics/running-wheel.js';

// The back and front layers straddle the pet sprite. Every prop shares a ground anchor.
export function drawFurniture(c,id,x,y,k,t,front=false,end=3.1,station) {
  const busy=t>=0 && t<end;
  if(id==='bicycle') {
    if(!front && !busy) {
      c.save(); c.translate(x,y); c.scale(k,k);
      drawBicycle(c,Math.PI/2,{angle:0,spin:0});
      c.restore();
    }
    return;
  }
  const {sin,cos}=Math;
  const ink='#4d3633',ivory='#fff2ce';
  c.save();
  c.translate(x,y);
  c.scale(k,k);
  c.lineWidth=2.3;
  c.lineJoin=c.lineCap='round';
  function paint(color,stroke=ink) {
    if (color) { c.fillStyle=color; c.fill(); }
    if (stroke) { c.strokeStyle=stroke; c.stroke(); }
  }
  function path(d,color,stroke) {
    const p=new Path2D(d);
    if (color) { c.fillStyle=color; c.fill(p); }
    if (stroke!==false) { c.strokeStyle=stroke||ink; c.stroke(p); }
  }
  function oval(x,y,w,h,color,stroke) {
    c.beginPath();
    c.ellipse(x,y,w,h,0,0,TAU);
    paint(color,stroke);
  }
  function box(x,y,w,h,r,color,stroke) {
    c.beginPath();
    c.roundRect(x,y,w,h,r);
    paint(color,stroke);
  }
  function paw(x,y,k,color) {
    oval(x,y,5*k,3.7*k,color,false);
    for(const d of [-1,0,1]) oval(x+d*5*k,y-(7-2*Math.abs(d))*k,2*k,2.5*k,color,false);
  }
  function bubble(x,y,r) {
    oval(x,y,r,r,'#b9eff7de','#599fbe');
    oval(x-r*0.25,y-r*0.32,r*0.35,r*0.24,'white',false);
  }
  if (!front) oval(0,6,id==='kibble'||id==='fountain'?32:53,12,'#60433029',false);
  if (id==='runningWheel') {
    const axis = -(wheelRadius + wheelTread);
    const angle = Number.isFinite(t) ? wheelAngle(t,station) : 0;
    const light = busy ? wheelDrive(t).light : 0;
    if (!front) {
      box(-47,2,95,9,4,'#316d70');
      path('M-34 3L-13-53H6L29 3Z','#539692');
      oval(0,axis,wheelRadius+2,wheelRadius+2,'#bce2d9');
      oval(0,axis,wheelRadius-4,wheelRadius-4,'#d7f0e8','#79aaa1');
      for (let i=0;i<18;i++) {
        const spoke = angle + i * TAU / 18;
        const inner = wheelRadius - 10, outer = wheelRadius - 1;
        c.beginPath();
        c.moveTo(cos(spoke)*inner,axis+sin(spoke)*inner);
        c.lineTo(cos(spoke)*outer,axis+sin(spoke)*outer);
        c.strokeStyle='#568a83';
        c.stroke();
      }
      oval(0,axis,7,7,'#fdcd75');
    } else {
      oval(0,axis,wheelRadius+2,wheelRadius+2,null,'#386f70');
      c.beginPath();
      c.arc(0,axis,wheelRadius+1,0.13,Math.PI-0.13);
      c.strokeStyle='#66a6a0';
      c.lineWidth=4;
      c.stroke();
      path('M34 4H47V-4',null,'#7d633b');
      box(43,-5,13,6,2,'#cb9354');
      if (light) {
        c.save();
        c.globalAlpha*=light*0.45;
        oval(49.5,-12,12,12,'#ffdb69',false);
        c.restore();
      }
      oval(49.5,-12,6,7,light>0.2?'#ffe286':'#beb8a3');
    }
  } else if (id==='hideout') {
    if (!front) {
      box(-41,-51,82,60,9,'#ecae70');
      box(-36,-47,72,50,7,'#ffda99',false);
      path('M-25 7V-20A25 25 0 0 1 25-20V7Z','#634038');
      path('M-47-42L-4-76Q0-79 5-76L47-42Q54-33 42-32L0-61L-42-32Q-54-33-47-42Z','#df6b4b');
      path('M-43-41L0-73L43-41',null,'#ffac78');
      oval(0,-51,12,10,ivory);
      paw(0,-49,0.95,'#c16743');
    } else {
      box(-32,4,64,8,4,'#ca794d');
      if (busy) {
        const q=frac(t*0.9);
        c.globalAlpha*=sin(Math.PI*q);
        c.fillStyle='#8a5051'; c.font='bold 14px sans-serif';
        c.fillText('?',32+4*sin(t*6),-54-16*q);
      }
    }
  } else if (id==='cushion') {
    if (!front) {
      oval(0,-6,48,23,'#bf696e');
      oval(0,-5,42,19,'#faad99',false);
      oval(0,-4,35,13,'#ffddbb');
      for(const d of [-1,1]) path('M'+(d*36)+' -20l'+(d*-4)+' 6',null,'#d27f78');
    } else {
      path('M-47-7Q-48 1-36 1Q0 17 36 1Q48 1 47-7Q54 17 0 19Q-54 17-47-7Z','#ed8b89');
      path('M-32 9Q0 21 32 9',null,'#ffcdb2');
      if (busy && t>1) {
        c.fillStyle='#735460'; c.font='bold 15px sans-serif';
        c.fillText('Z',32,-45-10*frac(t));
      }
    }
  } else if (id==='kibble'||id==='fountain') {
    const food=id==='kibble';
    if (!front) {
      oval(0,-10,25,10,ivory);
      oval(0,-10,21,7,food?'#8d5035':'#60d4e6',false);
      if (food) {
        for(let i=0;i<15;i++) oval(16*cos(i*2.4)*(i/15),-13+sin(i*2.4)*5,3.7,3,i%2?'#cc7433':'#f5c75e','#9c5736');
      } else {
        oval(0,-10,16,4,null,'#d1f8ff');
        oval(-8,-12,4,1.5,'white',false);
      }
    } else {
      path('M-25-10Q0 6 25-10L29 5Q27 14 0 14Q-27 14-29 5Z',food?'#ec7c53':'#47b7c1');
      path('M-24-8Q0 4 24-8',null,ivory);
      paw(0,8,0.78,ivory);
      if (busy) for(let i=0;i<3;i++) {
        const q=frac(t*1.6+i/3),d=i%2?1:-1;
        if (food) oval(d*(10+20*q),-9-17*sin(Math.PI*q),3,2.5,'#eda652');
        else bubble(d*(8+10*q),-12-45*q,2+3*q);
      }
    }
  } else if (id==='bounceMat') {
    if (!front) {
      for (const d of [-1,1]) box(d*32-4,-8,8,23,4,'#498582');
      const dip=busy ? 6*(1-Math.abs(sin(t*Math.PI)))**4 : 0;
      oval(0,-6,49,18,'#457993');
      oval(0,-12,49,17,'#ffba50');
      oval(0,-12+dip,39,12,'#378d9c');
      c.setLineDash([3,4]); oval(0,-12+dip,34,9,null,'#97d4cc');
    } else if (busy) {
      for(const d of [-1,1]) {
        const q=frac(t);
        c.globalAlpha=sin(q*Math.PI);
        for (let i=0;i<2;i++) {
          const px=d*(31+7*i),py=-15-25*q-5*i;
          path('M'+px+' '+py+'v-12',null,'#fff3aa');
        }
      }
    }
  } else if (id==='bubbleTub') {
    if (!front) {
      oval(0,-22,47,16,ivory);
      oval(0,-22,42,12,'#8adeea');
      for (const d of [-1,1]) ballFoot(d);
    } else {
      path('M-46-23Q0-6 46-23Q41 12 0 10Q-41 12-46-23Z','#90bada');
      path('M-46-22Q0-2 46-22',null,'#f6fdff');
      path('M-24-3Q-15 1 0 1',null,'#d9f7f8');
      for(let i=0;i<5;i++) oval(-36+i*8,-19-sin(i)*3,6,5,'#fffdf7','#a4c3da');
      oval(29,-21,9,6,'#ffd25a');
      oval(24,-28,6,6,'#ffe17c');
      oval(18,-27,3,1.7,'#ef823a',false);
      oval(23,-29,1.3,1.3,ink,false);
      if (busy) {
        for(let i=0;i<5;i++) {
          const q=frac(i*0.2+t*0.65);
          bubble((i%2?1:-1)*(25+8*sin(t+i)),-18-52*q,3+3*q);
        }
        if (t>0.38 && t<2.85) {
          const r=clamp(Math.min((t-0.38)*2.7,(2.85-t)*5));
          for(let i=-2;i<=2;i++) oval(i*6,-53+i*i*1.4,7*r,7*r,'#fffcf5','#b2dce7');
        }
      }
    }
  }
  function ballFoot(d) { box(d*28-5,1,10,14,4,'#dd9354'); }
  c.restore();
}
