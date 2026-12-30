import {pointInPolygon,polygonBounds,distanceToPolygonEdge} from './play-zone.js';

export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const xy=({x,y})=>({x,y});
const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
export const between=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});

// All coordinates are physical desktop pixels. Bounds may already include
// asymmetric screen margins (e.g. space above a seated rider).
export function createNavigator({zone=null,bounds=zone && polygonBounds(zone),clearance=0}) {
  if(zone) {
    const b=polygonBounds(zone);
    bounds={left:Math.max(bounds.left,b.left),right:Math.min(bounds.right,b.right),
      top:Math.max(bounds.top,b.top),bottom:Math.min(bounds.bottom,b.bottom)};
  }
  const {left,right,top,bottom}=bounds;
  const contains=p=>p.x>=left && p.x<=right && p.y>=top && p.y<=bottom &&
    (!zone || (pointInPolygon(p.x,p.y,zone) && distanceToPolygonEdge(p.x,p.y,zone)>clearance));
  function clear(a,b) {
    if(!contains(a)||!contains(b)) return false;
    if(!zone) return true;
    const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
    if(!len) return true;
    // Endpoints alone miss narrow notches. Check edge crossings and the
    // perpendicular distance from each polygon vertex to the segment.
    for(let i=0,j=zone.length-1;i<zone.length;j=i++) {
      const c=zone[j],d=zone[i];
      const t=((c.x-a.x)*dx+(c.y-a.y)*dy)/len;
      if(t>0 && t<1 && cross(a,b,c)**2<=clearance**2*len) return false;
      if(cross(a,b,c)*cross(a,b,d)<0 && cross(c,d,a)*cross(c,d,b)<=0) return false;
    }
    return true;
  }
  function findPath(start,end) {
    const a=xy(start),b=xy(end);
    if(clear(a,b)) return [a,b];
    if(!contains(a)||!contains(b)) return null;
    // Search a bounded grid only for obstructed paths. Connect both ends
    // by visibility and remove redundant waypoints after reconstruction.
    const step=Math.max(6,(right-left)/72,(bottom-top)/72);
    const queue=[{...a,i:0,j:0}],seen=new Set([0]);
    for(let n=0;n<queue.length;n++) {
      const p=queue[n];
      if(clear(p,b)) {
        const path=[b];
        let next=p;
        while(next) {
          while(next.parent && clear(next.parent,path.at(-1))) next=next.parent;
          path.push(xy(next));
          next=next.parent;
        }
        return path.reverse();
      }
      for(let x=-1;x<=1;x++) for(let y=-1;y<=1;y++) {
        const i=p.i+x,j=p.j+y,key=i*256+j;
        if(seen.has(key)) continue;
        const q={i,j,x:a.x+i*step,y:a.y+j*step,parent:p};
        if(!contains(q)) {seen.add(key);continue;}
        if(clear(p,q)) {seen.add(key);queue.push(q);}
      }
    }
    return null;
  }
  return {contains,clear,findPath,bounds};
}

// Sample by travelled distance, including paths sent to another desktop window.
const metrics=new WeakMap();
function lengths(points) {
  if(!metrics.has(points)) {
    const values=[0];
    for(let i=1;i<points.length;i++) values.push(values[i-1]+distance(points[i-1],points[i]));
    metrics.set(points,values);
  }
  return metrics.get(points);
}
export const pathLength=points=>lengths(points).at(-1);
export function alongPath(points,d) {
  const ends=lengths(points);
  if(d<=0) return points[0];
  if(d>=ends.at(-1)) return points.at(-1);
  let lo=0,hi=points.length-1;
  while(hi-lo>1) {
    const mid=(lo+hi)>>1;
    if(ends[mid]<=d) lo=mid;
    else hi=mid;
  }
  return between(points[lo],points[hi],(d-ends[lo])/(ends[hi]-ends[lo]));
}
