import {TAU,CAM_AXES,turnAxes,xfAxesXYZ,smoothstep} from '../math.js';
import {drawSoftShadow} from './soft-shadow.js';

export const wheelRadius=15;
export const standardBicycle={
  radius:wheelRadius,rear:-27,front:30,saddleY:31,saddleZ:-10,
  crankY:17,crankRadius:7,pedalWidth:11,gripX:12,gripY:46,gripZ:26
};
export function pedal(sign,angle,bike=standardBicycle) {
  return {
    x:sign*bike.pedalWidth,
    y:bike.crankY+sign*bike.crankRadius*Math.cos(angle),
    z:sign*bike.crankRadius*Math.sin(angle)
  };
}
export function grip(sign,bike=standardBicycle) {
  return {x:sign*bike.gripX,y:bike.gripY,z:bike.gripZ};
}

function paintBicycle(c,yaw,{angle,spin,bike=standardBicycle,viewScale=1},handleOnly) {
  const axes=turnAxes(CAM_AXES,yaw,0,0);
  const pt=(z,y,x=0)=>xfAxesXYZ(axes,x,y,z);
  const dot=({x,y},r,color)=>{
    c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();
  };
  const line=(points,width,color)=>{
    c.beginPath();
    for(const p of points) c.lineTo(p.x,p.y);
    c.lineWidth=width;c.strokeStyle=color;c.stroke();
  };
  const ink='#4e484a',mint='#6db6a6',cream='#fff2d8',orange='#e6a162';
  const tube=(pts,w,col=mint)=>{
    line(pts,w+1.9,ink);
    line(pts,w,col);
    line(pts.map(p=>({x:p.x,y:p.y-w*0.24})),Math.max(0.55,w*0.26),'#fff9df91');
  };
  c.save();
  if (viewScale !== 1) c.scale(viewScale,viewScale);
  c.lineCap=c.lineJoin='round';
  const {radius,gripY,gripZ,gripX,saddleY,saddleZ,crankY}=bike;
  const columnZ=gripZ+4;
  const stem=pt(columnZ-3,gripY-11),bar=pt(columnZ,gripY-2);
  const bend=d=>pt(columnZ,gripY-2,d*(gripX-5));
  const end=d=>{
    const g=grip(d,bike);
    return pt(g.z,g.y,g.x);
  };
  if(handleOnly) {
    // Paint the crossbar over the chest. Leave each grip under the paw or wing.
    tube([pt(columnZ,gripY-8),bar],3.2);
    tube([bend(-1),bend(1)],2.2,cream);
    c.restore();
    return;
  }
  const rim=(z,t,r)=>pt(z+r*Math.sin(t),radius+r*Math.cos(t));
  const rear=pt(bike.rear,radius),front=pt(bike.front,radius),hub=pt(0,crankY),saddle=pt(saddleZ,saddleY);
  for(const z of [bike.rear,bike.front]) {
    const circle=r=>Array.from({length:41},(_,i)=>rim(z,i*TAU/40,r));
    const shadow=pt(z,0);
    drawSoftShadow(c,shadow.x,shadow.y+1,16,5,0.23);
    for(let i=0;i<4;i++) line([rim(z,angle+i*TAU/8,radius-2),rim(z,angle+(i+4)*TAU/8,radius-2)],1.35,'#917f74');
    line(circle(radius),4.7,ink);
    line(circle(radius+0.35).map(p=>({x:p.x,y:p.y-0.55})),1.15,'#968987');
    line(circle(radius-2),1.5,cream);
    dot(rim(z,angle,radius-4),2.1,orange);
    dot(pt(z,radius),3.7,ink);
  }
  tube([rear,saddle,hub,rear],3);
  tube([saddle,stem,hub],3.6);
  tube([front,stem,bar],3.2);
  tube([pt(saddleZ-6,saddleY),pt(saddleZ+5,saddleY)],4.5,'#b95a43');
  const mudguard=(z,start,end)=>Array.from({length:15},(_,i)=>rim(z,start+(end-start)*i/14,radius+3));
  tube(mudguard(bike.rear,-1.38,0.8),2.3);
  tube(mudguard(bike.front,-0.69,1.1),2.1);
  tube([end(-1),bend(-1),bend(1),end(1)],2.2,cream);
  for(const d of [-1,1]){
    const p=pedal(d,spin,bike);
    tube([hub,pt(p.z,p.y,p.x)],2,cream);
    tube([pt(p.z-4,p.y,p.x),pt(p.z+4,p.y,p.x)],2,orange);
    dot(end(d),3.1,ink);
  }
  dot(hub,5.4,ink);dot(hub,3.6,orange);dot(hub,1.5,cream);
  dot(pt(columnZ,gripY+1),3.8,ink);dot(pt(columnZ,gripY+1),2.5,'#ffd352');
  c.restore();
}

export function drawBicycle(c,yaw,bike) {
  paintBicycle(c,bike.yaw??yaw,bike,false);
}

export function drawBicycleHandlebar(c,yaw,bike) {
  yaw=bike.yaw??yaw;
  const front=smoothstep(.25,.64,Math.cos(yaw));
  if (!front) return;
  c.save();
  c.globalAlpha*=front;
  paintBicycle(c,yaw,bike,true);
  c.restore();
}
