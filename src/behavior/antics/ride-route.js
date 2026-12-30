import {createNavigator,distance,alongPath,pathLength,between} from '../../desktop/navigation.js';
import {TAU,clamp,smoothstep,wrapAngle} from '../../engine/math.js';

const {sin,cos,atan2,min,max}=Math;
export const rideKinds=['circle','s','zone'];
const valid=(nav,path)=>path.every((p,i)=>!i || nav.clear(path[i-1],p));

// Start on the rim. Rotate the loop toward open space, shrinking it only
// when none of the orientations fit the screen and the drawn play zone.
function loop(nav,start,kind,side,scale) {
  const {left,right,top,bottom}=nav.bounds;
  const home={x:start.x,y:start.y};
  const span=min(780*scale,max(right-left,bottom-top)*.76);
  const aspect=clamp(min(right-left,bottom-top)/(.74*span),.5,1);
  for(let size=span;size>=68*scale;size*=.76) {
    for(let i=0;i<12;i++) {
      const a=i*TAU/12,dx=cos(a),dy=sin(a);
      const points=[home];
      for(let n=1;n<=48;n++) {
        const t=TAU*n/48,x=(1-cos(t))*.5;
        const y=side*aspect*(kind==='s' ? .15*sin(t)+.20*sin(TAU*x)*sin(t)**2 : .36*sin(t));
        const p=n===48?home:{x:home.x+size*(dx*x-dy*y),y:home.y+size*(dy*x+dx*y)};
        if(!nav.clear(points.at(-1),p)) break;
        points.push(p);
      }
      if(points.length===49) return points;
    }
  }
  return null;
}

// Visit outlying parts of the usable region, routing around concavities.
// Round corners only if the new chords still fit.
function tour(nav,start,side) {
  const {left,right,top,bottom}=nav.bounds;
  const samples=[];
  for(let i=1;i<12;i++) for(let j=1;j<10;j++) {
    const p={x:left+(right-left)*i/12,y:top+(bottom-top)*j/10};
    if(nav.contains(p)) samples.push(p);
  }
  const home={x:start.x,y:start.y},stops=[home];
  for(let i=0;i<4 && samples.length;i++) {
    const score=p=>min(...stops.map(s=>distance(s,p)));
    samples.sort((a,b)=>score(b)-score(a));
    stops.push(samples.shift());
  }
  if(stops.length<3) return null;
  const cx=stops.reduce((s,p)=>s+p.x,0)/stops.length,cy=stops.reduce((s,p)=>s+p.y,0)/stops.length;
  const angle=p=>atan2(p.y-cy,p.x-cx);
  stops.sort((a,b)=>side*(angle(a)-angle(b)));
  const k=stops.indexOf(home),path=[home];
  for(let i=1;i<=stops.length;i++) {
    const section=nav.findPath(path.at(-1),stops[(i+k)%stops.length]);
    if(!section) return null;
    path.push(...section.slice(1));
  }
  const points=[home];
  for(let i=1;i<path.length-1;i++) {
    const p=path[i];
    let rounded=false;
    for(const f of [.32,.14,.05]) {
      const a=between(p,path[i-1],f),b=between(p,path[i+1],f);
      const arc=Array.from({length:7},(_,j)=>between(between(a,p,j/6),between(p,b,j/6),j/6));
      if(valid(nav,arc)) {points.push(...arc);rounded=true;break;}
    }
    if(!rounded) points.push(p);
  }
  points.push(home);
  return valid(nav,points)?points:null;
}

export function planRide(s,p,{zone=null,bounds,kind='circle',random=Math.random}={}) {
  const k=p.scale;
  // Standalone motion previews use a compact stage around the parking spot.
  if(!zone && !bounds) bounds={left:s.x-112*k,right:s.x+112*k,top:s.y-49*k,bottom:s.y+49*k};
  const nav=createNavigator({bounds,zone,clearance:1.5});
  if(nav.bounds.right<=nav.bounds.left || nav.bounds.bottom<=nav.bounds.top) return null;
  if(!nav.contains(s)) return null;
  let path=kind==='zone'?tour(nav,s,s.side):loop(nav,s,kind,s.side,k);
  if(!path && kind!=='circle') {kind='circle';path=loop(nav,s,kind,s.side,k);}
  if(!path || pathLength(path)<100*k) return null;
  const approach=zone?createNavigator({zone}).findPath(p,s):[{x:p.x,y:p.y},{x:s.x,y:s.y}];
  if(!approach) return null;
  const arrive=clamp(pathLength(approach)/(198*k),.42,4.8);
  const seconds=30+random()*(60-arrive-1.02-.68-30);
  const laps=max(1,Math.round(seconds*152*k/pathLength(path)));
  let exit={x:s.x+s.side*88*s.scale,y:s.y+8*s.scale};
  if(!nav.clear(s,exit)) exit=alongPath(path,min(76*k,pathLength(path)*.2));
  if(!nav.clear(s,exit)) exit=path[1];
  return {...s,arrive,approach,exit,ride:{kind,path,laps,seconds}};
}

export function rideAt(ride,u,scale) {
  const {path,laps,seconds}=ride;
  const t=clamp(u-.34,0,seconds),ramp=.8;
  // Integral of a linear speed ramp, with a constant cruising speed.
  const elapsed=t<ramp?t*t/(2*ramp):t>seconds-ramp?
    seconds-ramp-(seconds-t)**2/(2*ramp):t-ramp/2;
  const length=pathLength(path),travel=length*laps*elapsed/(seconds-ramp);
  const sample=d=>alongPath(path,((d%length)+length)%length);
  const pos=sample(travel),look=min(14*scale,length*.04);
  const heading=d=>{
    const a=sample(d-look),b=sample(d+look);
    return atan2(b.x-a.x,b.y-a.y);
  };
  const turn=clamp(wrapAngle(heading(travel+look)-heading(travel-look)),-1,1);
  return {...pos,yaw:heading(travel),bike:{distance:travel,turn,
    weight:smoothstep(0,.34,u)*(1-smoothstep(seconds+.34,seconds+.68,u))}};
}
