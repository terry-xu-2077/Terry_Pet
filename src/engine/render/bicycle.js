import {wheelRadius,grip,pedal} from '../../behavior/antics/bicycle.js';
import {TAU,CAM_AXES,turnAxes,xfAxesXYZ} from '../math.js';

export function drawBicycle(c,yaw,{angle,spin}) {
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
  c.lineCap=c.lineJoin='round';
  const rim=(z,t,r)=>pt(z+r*Math.sin(t),wheelRadius+r*Math.cos(t));
  const rear=pt(-27,15),front=pt(30,15),hub=pt(0,17),saddle=pt(-10,31),stem=pt(23,35);
  for(const z of [-27,30]) {
    const circle=r=>Array.from({length:41},(_,i)=>rim(z,i*TAU/40,r));
    const shadow=pt(z,0);
    c.beginPath();c.ellipse(shadow.x,shadow.y,12,3,0,0,TAU);c.fillStyle='#52363632';c.fill();
    for(let i=0;i<4;i++) line([rim(z,angle+i*TAU/8,13),rim(z,angle+(i+4)*TAU/8,13)],1.35,'#917f74');
    line(circle(wheelRadius),4.5,ink);
    line(circle(12.7),1.5,cream);
    dot(rim(z,angle,11),2.1,orange);
    dot(pt(z,15),3.7,ink);
  }
  tube([rear,saddle,hub,rear],3);
  tube([saddle,stem,hub],3.6);
  tube([front,stem,pt(26,46)],3.2);
  tube([pt(-16,31),pt(-5,31)],4.5,'#b95a43');
  for(const d of [-1,1]){
    const p=pedal(d,spin),g=grip(d);
    tube([hub,pt(p.z,p.y,p.x)],2,cream);
    tube([pt(p.z-4,p.y,p.x),pt(p.z+4,p.y,p.x)],2,orange);
    tube([pt(26,46),pt(g.z,g.y,g.x)],2.2,cream);
    dot(pt(g.z,g.y,g.x),3.1,ink);
  }
  dot(hub,5.4,ink);dot(hub,3.6,orange);dot(hub,1.5,cream);
  dot(pt(26,49,4),3.8,ink);dot(pt(26,49,4),2.5,'#ffd352');
  c.restore();
}
