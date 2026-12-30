import {frame} from '../../accessories/geometry.js';
import {addSurfacePatch} from '../../engine/render/surface.js';
import {TAU,V3,invAxes,lerp3,sampleSpline,smoothstep,sub3} from '../../engine/math.js';

const {atan2,cos,max,sin}=Math;
const BASE=60,BIB=62;

export function drawDinoBody(s,rig) {
  const body=frame(rig.hips,rig.bodyAxes);
  const local=p=>invAxes(body.axes,sub3(p,body.origin));
  const chest=local(rig.chest),head=local(rig.head);
  const neck=lerp3(chest,head,0.53);
  const centers=[V3(0,-13,-2),V3(0,-6,-2),lerp3(V3(),chest,0.30),
    chest,neck,lerp3(neck,head,0.74)];
  const radii=[V3(),V3(13,13.3),V3(18.1,18.4),V3(14,13.8),V3(10.7,11.2),V3()];
  const lean=atan2(rig.forward.z,max(0.56,rig.forward.y));

  const rows=24;
  const rings=Array.from({length:rows+1},(_,i)=>{
    const t=i/rows;
    const pitch=lean*smoothstep(1,0.35,t);
    const {x,y}=sampleSpline(radii,t);
    return {center:sampleSpline(centers,t),width:x,depth:y,pitch};
  });
  const seam=t=>1.05+0.32*sin(Math.PI*t);
  for(const [part,columns] of [[BIB,24],[BASE,40]]) {
    addSurfacePatch(s,part,columns,rows,(u,t)=>{
      const edge=seam(t);
      const a=part===BIB ? (2*u-1)*edge : edge+u*(TAU-2*edge);
      const {center,width,depth,pitch}=rings[Math.round(t*rows)];
      const z=depth*cos(a);
      return body.at(center.x+width*sin(a),center.y-z*sin(pitch),center.z+z*cos(pitch));
    });
  }
  for(const i of [11,15,19]) {
    const {center,width,depth}=rings[i];
    rig.neckGeom.bodyBalls.push({c:body.at(center.x,center.y,center.z),r:(width+depth)/2});
  }
}
