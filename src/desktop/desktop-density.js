import {clamp} from '../engine/math.js';
import {coversInput} from './input-avoidance.js';
import {pointInPolygon} from './play-zone.js';

export const densityKey='TerryPet.desktop.preferQuiet.v1';
const refreshMs=1500;
const fits=(m,d)=>m.left===d.workLeft && m.top===d.workTop &&
  m.width===d.workRight-d.workLeft && m.height===d.workBottom-d.workTop;

// Some compositors include the transparent window in a screen copy. Estimate
// the covered cells from a ring around each pet instead of chasing its outline.
export function maskPets(map,actors) {
  const {left,top,cols,rows,width,height,cells}=map;
  const dx=width/cols,dy=height/rows;
  const masked=new Set();
  for(const p of actors) {
    if (p.hidden) continue;
    const x=(p.x-left)/dx, y=(p.y-top-35*p.scale)/dy;
    const rx=49*p.scale/dx+0.5,ry=51*p.scale/dy+0.5;
    for(let j=Math.max(0,Math.floor(y-ry)); j<Math.min(rows,y+ry);j++)
      for(let i=Math.max(0,Math.floor(x-rx));i<Math.min(cols,x+rx);i++)
        if (((i+0.5-x)/rx)**2+((j+0.5-y)/ry)**2<=1) masked.add(j*cols+i);
  }
  for (const index of masked) {
    const x=index%cols, y=Math.floor(index/cols);
    let count=0,sum=0;
    for (const [u,v] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) {
      let i=x+u,j=y+v;
      while(i>=0 && i<cols && j>=0 && j<rows) {
        const k=j*cols+i;
        if (!masked.has(k)) {sum+=cells[k];count++;break;}
        i+=u; j+=v;
      }
    }
    // A clean sample can already exclude the overlay. Do not paint nearby
    // text back into an empty pocket in that case.
    if (count) cells[index]=Math.min(cells[index],Math.round(sum/count));
  }
  return map;
}

// Single nonblocking sampler shared across the roster. An expired grid must
// never steer pets after a display change, pause or failed capture.
export function createDensitySampler(invoke) {
  let maps=[],pending=false,next=0,expires=0,version=0;
  function clear() {
    maps=[];
    next=expires=0;
    version++;
  }
  function update(now,actors) {
    if (now>=expires) maps=[];
    if (pending || now<next) return;
    pending=true;
    next=now+refreshMs;
    const token=version, positions=Array.from(actors);
    const chameleons=positions.filter(p=>p.species==='变色龙' && !p.hidden)
      .map(p=>[p.x,p.y-27*p.scale,p.scale]);
    return invoke('desktop_density',{chameleons}).then(data=>{
      if (token!==version) return;
      maps=data.filter(m=>m.cols>0 && m.rows>0 && m.cells.length===m.cols*m.rows)
        .map(m=>maskPets(m,positions));
      expires=now+refreshMs*3;
    }).catch(()=>{ if(token===version) maps=[]; }).finally(()=>{ pending=false; });
  }
  return {update,clear,forDisplay:d=>maps.find(m=>fits(m,d)),get maps(){return maps;}};
}

// Screen coordinates are at the feet. Score the whole occupied rectangle, so
// even a small group of glyphs under the head counts against a resting place.
export function footprint(m,p,scale) {
  if (!m) return 0;
  const {left,top,width,height,cols,rows,cells}=m;
  const x0=Math.max(0,Math.floor((p.x-left-40*scale)*cols/width));
  const x1=Math.min(cols,Math.ceil((p.x-left+40*scale)*cols/width));
  const y0=Math.max(0,Math.floor((p.y-top-76*scale)*rows/height));
  const y1=Math.min(rows,Math.ceil((p.y-top+7*scale)*rows/height));
  let count=0,sum=0,peak=0;
  for(let j=y0;j<y1;j++) for(let i=x0;i<x1;i++) {
    const n=cells[j*cols+i];
    sum+=n; peak=Math.max(peak,n); count++;
  }
  return count ? 0.72*sum/count+0.28*peak : 0;
}

// Keep interesting destinations when they are already quiet. Otherwise look
// for a nearby substitute, without turning any tile into a wall.
export function quietSpot(m,actor,goal,{scale,bounds,zone,input,cursor,peers=[]}) {
  if (!m) return goal;
  const original=goal??actor;
  const baseline=footprint(m,original,scale);
  const nearCursor=p=>cursor && Math.hypot(p.x-cursor.x,p.y-34*scale-cursor.y)<110*scale;
  if (goal && baseline<22 && !nearCursor(goal) && !coversInput(goal,input)) return goal;
  const {left,top,width,height,cols,rows,cells}=m;
  let best=goal, bestCost=Infinity;
  for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
    if (cells[j*cols+i]>55) continue;
    const p=bounds(left+(i+0.5)*width/cols, top+(j+0.5)*height/rows+34*scale);
    const distance=Math.hypot(p.x-original.x,p.y-original.y)/scale;
    const travel=Math.hypot(p.x-actor.x,p.y-actor.y)/scale;
    if (distance>=bestCost || travel<62 || nearCursor(p) || coversInput(p,input)) continue;
    const density=footprint(m,p,scale);
    if (density>40 || (!goal && density>baseline-20)) continue;
    const cost=distance+density*9+0.13*travel;
    if (cost>=bestCost || (zone && !pointInPolygon(p.x,p.y,zone))) continue;
    if (peers.some(q=>!q.hidden && Math.hypot(p.x-q.x,p.y-q.y)<79*scale)) continue;
    bestCost=cost;
    best=p;
  }
  return best;
}

export function crossingWeight(value) {
  return clamp((value-24)/45);
}

export function paintDensity(ctx,maps,origin,dpr) {
  for(const {left,top,width,height,cols,rows,cells} of maps) {
    const dx=width/cols/dpr, dy=height/rows/dpr;
    for(let i=0;i<cells.length;i++) {
      const value=cells[i];
      if(value>18 && value<45) continue;
      ctx.fillStyle=value<=18?'rgba(42,176,126,0.10)':'rgba(246,139,47,0.21)';
      ctx.fillRect((left-origin.x)/dpr+(i%cols)*dx,(top-origin.y)/dpr+Math.floor(i/cols)*dy,dx,dy);
    }
  }
}
