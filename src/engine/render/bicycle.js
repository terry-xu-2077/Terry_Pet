import {TAU,CAM_AXES,turnAxes,xfAxesXYZ,smoothstep} from '../math.js';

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
  const ink='#3e3032',mint='#4dccb6',cream='#fff2ca',orange='#f19a47';
  const tube=(pts,w,col=mint)=>{line(pts,w+2.6,ink);line(pts,w,col);};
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
    c.beginPath();c.ellipse(shadow.x,shadow.y,12,3,0,0,TAU);c.fillStyle='#52363632';c.fill();
    for(let i=0;i<4;i++) line([rim(z,angle+i*TAU/8,radius-2),rim(z,angle+(i+4)*TAU/8,radius-2)],1.35,'#917f74');
    line(circle(radius),4.5,ink);
    line(circle(radius-2.3),1.5,cream);
    dot(rim(z,angle,radius-4),2.1,orange);
    dot(pt(z,radius),3.7,ink);
  }
  tube([rear,saddle,hub,rear],3);
  tube([saddle,stem,hub],3.6);
  tube([front,stem,bar],3.2);
  tube([pt(saddleZ-6,saddleY),pt(saddleZ+5,saddleY)],4.5,'#b95a43');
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
