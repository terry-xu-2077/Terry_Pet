import {drawBicycle} from '../engine/render/bicycle.js';
import {TAU,CE,frac,clamp} from '../engine/math.js';
import {drawSoftShadow} from '../engine/render/soft-shadow.js';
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
  const ink='#6b5148',ivory='#fff2ce';
  c.save();
  c.translate(x,y);
  c.scale(k,k);
  c.lineWidth=1.65;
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
  function gradient(top,bottom,...colors) {
    const fill=c.createLinearGradient(-12,top,12,bottom);
    colors.forEach((color,i)=>fill.addColorStop(i/(colors.length-1),color));
    return fill;
  }
  function highlight(d,color='#fff9e9a6') {
    c.save();
    c.lineWidth=1.2;
    path(d,null,color);
    c.restore();
  }
  function paw(x,y,k,color) {
    oval(x,y,5*k,3.7*k,color,false);
    for(const d of [-1,0,1]) oval(x+d*5*k,y-(7-2*Math.abs(d))*k,2*k,2.5*k,color,false);
  }
  function bubble(x,y,r) {
    oval(x,y,r,r,gradient(y-r,y+r,'#f1ffffe8','#b1e3f07d','#83b6d3c9'),'#7aabc7');
    oval(x-r*0.25,y-r*0.32,r*0.35,r*0.24,'#ffffffe0',false);
  }
  if (!front) {
    const width=id==='runningWheel'?77:id==='kibble'||id==='fountain'?39:61;
    drawSoftShadow(c,0,10,width,15);
  }
  if (id==='runningWheel') {
    const radius=wheelRadius, vertical=radius*CE;
    const axis=-(radius+wheelTread)*CE;
    const back=axis-7, lip=axis+7;
    const angle = Number.isFinite(t) ? wheelAngle(t,station) : 0;
    const light = busy ? wheelDrive(t).light : 0;
    if (!front) {
      box(-58,7,17,11,4,'#536f6c');
      box(42,7,17,11,4,'#536f6c');
      box(-67,-6,134,19,8,gradient(-6,13,'#b0d4c2','#749e8f','#507a73'),'#547a73');
      box(-63,-7,126,11,5,gradient(-7,4,'#eff0d7','#b6cbb0'),'#799d8b');
      path(`M-40-3L-15 ${back+4}Q0 ${back-14} 15 ${back+4}L40-3L27 0L0 ${back+12}L-27 0Z`,
        gradient(back,0,'#8eb4a5','#627e78'),'#5a7973');
      oval(0,back,radius+2,vertical+2,gradient(back-vertical,back+vertical,'#d9f1eabf','#a9d4c7c7','#75a59ec2'),'#648f87');
      oval(0,back,radius-8,vertical-8,gradient(back-vertical,back+vertical,'#f1faf0dd','#b5d9cde8'),'#92b6a9');
      for (let i=0;i<24;i++) {
        const spoke=angle+i*TAU/24;
        const px=cos(spoke)*radius, py=sin(spoke)*vertical;
        c.beginPath();
        c.moveTo(px*0.86,back+py*0.86);
        c.lineTo(px,back+py);
        c.lineTo(px,lip+py);
        c.strokeStyle=i%2?'#6c9f92a8':'#f3fff4b0';
        c.stroke();
      }
      oval(0,back,10,9,gradient(back-9,back+9,'#fff3c2','#c79457'),'#ad8459');
      oval(0,back,4,3.5,'#f7ebce','#b69969');
    } else {
      oval(0,lip,radius+2,vertical+2,null,'#547f76');
      oval(0,lip,radius-4,vertical-4,null,'#94bcb0');
      const rim=c.createLinearGradient(0,lip-vertical,0,lip+vertical);
      rim.addColorStop(0,'#eff9ed'); rim.addColorStop(0.52,'#bcdacb'); rim.addColorStop(1,'#729d90');
      c.beginPath(); c.ellipse(0,lip,radius-1,vertical-1,0,0,TAU);
      c.strokeStyle=rim; c.lineWidth=4; c.stroke(); c.lineWidth=1.65;
      path('M43 5H57V-4',null,'#8f7858');
      box(49,-6,17,9,3,gradient(-6,3,'#f5dfb4','#b28b56'),'#9d8159');
      if (light) {
        const glow=c.createRadialGradient(57,-13,2,57,-13,17);
        glow.addColorStop(0,`rgba(255,218,121,${light*0.72})`);
        glow.addColorStop(1,'#ffda7900');
        oval(57,-13,17,17,glow,false);
      }
      oval(57,-13,6.5,8,light>0.2?gradient(-21,-5,'#fffae5','#ffd076'):gradient(-21,-5,'#f7f7dc','#c6bc95'),'#9e855d');
      oval(55,-16,2,2.4,'#ffffe6c7',false);
    }
  } else if (id==='hideout') {
    if (!front) {
      path('M27-50L52-48V-5L38 8H26Z',gradient(-50,8,'#e7b77e','#bc855a'),'#9d7254');
      box(-41,-51,82,60,9,gradient(-51,9,'#fff0c6','#efc28d','#d49e6f'),'#a67657');
      for (const py of [-28,-14,0]) {
        highlight(`M-38 ${py}h12m52 0h12`,'#9e6b4c55');
        highlight(`M42 ${py}l8 -5`,'#9e6b4c55');
      }
      path('M-27 8V-19A27 25 0 0 1 27-19V8Z',gradient(-42,9,'#f7dfad','#b77d56'),'#ab7e58');
      path('M-22 7V-19A22 20 0 0 1 22-19V7Z',gradient(-38,7,'#533b38','#82604b'),'#725043');
      path('M0-76L14-81L59-47L47-38L0-66Z',gradient(-81,-38,'#e09274','#b85847'),'#9b5646');
      path('M-47-42L-4-76Q0-79 5-76L47-42Q54-33 42-32L0-61L-42-32Q-54-33-47-42Z',
        gradient(-76,-32,'#f5ae87','#dc765e','#ba5d4e'),'#a6614c');
      highlight('M-43-41L0-73L43-41');
      oval(0,-51,10,7.5,gradient(-58,-44,'#fff5d4','#e8b985'),'#bb875e');
      paw(0,-49,0.67,'#aa6b51');
    } else {
      box(-32,4,64,8,4,gradient(4,12,'#e6bc8e','#b6815e'),'#a97959');
      if (busy) {
        const q=frac(t*0.9);
        c.globalAlpha*=sin(Math.PI*q);
        c.fillStyle='#8a5051'; c.font='bold 14px sans-serif';
        c.fillText('?',32+4*sin(t*6),-54-16*q);
      }
    }
  } else if (id==='cushion') {
    if (!front) {
      oval(0,-5,49,24,gradient(-29,19,'#f7c1b1','#e29289','#bc7277'),'#a66d71');
      oval(0,-7,39,16,gradient(-23,9,'#b97879','#ebaf9f','#ffe3c5'),'#c98e83');
      oval(0,-5,34,12,gradient(-17,7,'#f6c3ae','#ffdfc3'),'#d1a092');
      for(const d of [-1,1]) {
        highlight(`M${d*36} -20q${-d*3} 2 ${-d*4} 6`,'#b770776f');
        highlight(`M${d*43} -11l${-d*5} 2`,'#b770776f');
      }
    } else {
      path('M-47-7Q-48 1-36 1Q0 17 36 1Q48 1 47-7Q54 17 0 19Q-54 17-47-7Z',
        gradient(-7,19,'#ffd1bc','#efa596','#c88083'),'#ad7476');
      c.setLineDash([2,3]); highlight('M-38 6Q0 23 38 6','#ffe4d0'); c.setLineDash([]);
      if (busy && t>1) {
        c.fillStyle='#735460'; c.font='bold 15px sans-serif';
        c.fillText('Z',32,-45-10*frac(t));
      }
    }
  } else if (id==='kibble'||id==='fountain') {
    const food=id==='kibble';
    if (!front) {
      oval(0,-10,26,11,gradient(-21,1,'#fff9e3','#d6bc99'),food?'#a97e62':'#639da3');
      oval(0,-10,22,7.6,food?gradient(-18,-3,'#764e40','#bd8757'):gradient(-18,-3,'#368eaf','#9ae7e7'),false);
      if (food) {
        for(let i=0;i<15;i++) {
          const px=16*cos(i*2.4)*(i/15), py=-13+sin(i*2.4)*5;
          oval(px,py,3.7,2.6,gradient(py-3,py+3,i%2?'#e9ab68':'#ffda91','#ac6847'),'#9c623d');
          oval(px-0.7,py-0.8,1,0.45,'#ffdda18c',false);
        }
      } else {
        highlight('M-16-11Q-5-16 9-12M2-8q7 0 11-3','#d8f8f5');
        oval(-8,-12,4,1.1,'#f4ffffbb',false);
      }
    } else {
      path('M-25-10Q0 6 25-10L29 5Q27 14 0 14Q-27 14-29 5Z',
        food?gradient(-10,14,'#ffc596','#e68969','#bb6557'):gradient(-10,14,'#a3e2dc','#5abac0','#498c9b'),
        food?'#a76a55':'#538e97');
      highlight('M-24-8Q0 4 24-8');
      highlight('M-22 8Q0 15 22 8',food?'#a95f4d66':'#427d8b66');
      paw(0,6,0.63,ivory);
      if (busy) for(let i=0;i<3;i++) {
        const q=frac(t*1.6+i/3),d=i%2?1:-1;
        if (food) oval(d*(10+20*q),-9-17*sin(Math.PI*q),3,2.5,'#eda652');
        else bubble(d*(8+10*q),-12-45*q,2+3*q);
      }
    }
  } else if (id==='bounceMat') {
    if (!front) {
      for (const [px,py] of [[-27,-13],[27,-13],[-34,0],[34,0]]) {
        box(px-4,py,8,16,4,gradient(py,py+16,'#bdcec6','#6b938c'),'#648b85');
        oval(px,py+15,6.5,2.6,'#61827a','#57776f');
      }
      const dip=busy ? 6*(1-Math.abs(sin(t*Math.PI)))**4 : 0;
      oval(0,-6,49,18,gradient(-24,12,'#8ab6bb','#577f96'),'#557d8c');
      oval(0,-12,49,17,gradient(-29,5,'#ffe5ac','#f5bc78','#d88e59'),'#b9865c');
      oval(0,-12+dip,39,12,gradient(-24+dip,dip,'#488595','#73b2b4'),'#548793');
      c.save();
      c.setLineDash([2,3]); oval(0,-12+dip,34,9,null,'#b2ddd0'); c.restore();
      highlight('M-40-17Q0-39 40-17');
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
      for (const d of [-1,1]) ballFoot(d);
      oval(0,-22,47,16,gradient(-38,-6,'#fff9ee','#d7e7e5'),'#88aab5');
      oval(0,-22,42,12,gradient(-34,-10,'#4f9fba','#a7e5e6'),'#79b8c4');
      highlight('M-31-23Q-17-30 0-25M2-19q12 2 22-4','#e3fcf3bd');
    } else {
      path('M-46-23Q0-6 46-23Q41 12 0 10Q-41 12-46-23Z',
        gradient(-23,10,'#e2f2eb','#9fcadb','#6d99b8'),'#739bb3');
      highlight('M-46-22Q0-2 46-22','#f6fdff');
      highlight('M-34-9Q-22 2 4 1','#ebfaf6b8');
      highlight('M-26 5Q0 13 26 5','#547fa854');
      for(let i=0;i<5;i++) oval(-36+i*8,-19-sin(i)*3,6,5,'#fffdf7','#a4c3da');
      oval(29,-21,9,6,gradient(-27,-15,'#fff0a4','#e2a750'),'#bd9360');
      oval(24,-28,6,6,gradient(-34,-22,'#fff0b5','#ecc162'),'#bd9360');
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
  function ballFoot(d) {
    box(d*28-5,1,10,14,4,gradient(1,15,'#f8ddab','#c19b73'),'#af8c70');
  }
  c.restore();
}
