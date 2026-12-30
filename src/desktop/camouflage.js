import {readCoat} from '../animals/coat-colors.js';
import {clamp,mix,smoothstep} from '../engine/math.js';

function nearby(map,actor,scale) {
  let best=40*scale, color;
  for(const [x,y,rgb] of map?.tones??[]) {
    const distance=Math.hypot(x-actor.x,y-actor.y+27*scale);
    if(distance<best) {best=distance;color=rgb;}
  }
  return color;
}

const channels=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
export function tintedCoat(colors,tone,amount) {
  return colors.map((color,i)=>'#'+channels(color).map((c,j)=>{
    const t=tone[j];
    // Even on a white or black background retain the belly and stripes.
    const target=i===1?t*0.72:i===2?t*0.75+63:t;
    return Math.round(mix(c,target,amount*0.91)).toString(16).padStart(2,'0');
  }).join(''));
}

// A transient skin belongs to one instance. Never edit a shared skin or
// persist the sampled color in the wardrobe, roster or LAN profile.
export function camouflage(animal,outfit,decoration) {
  const base=readCoat(animal.id,outfit.coat?.colors);
  const overlay=Object.assign((s,r,m)=>decoration?decoration(s,r,m):m,decoration);
  let time=0,amount=0,tone,last;
  return (dt,map,actor,scale,held=false)=>{
    const sample=nearby(map,actor,scale);
    if(!sample) {time=amount=0;tone=undefined;return decoration;}
    const still=!held && actor.speed<10*scale && !actor.lift;
    time=still?time+dt:0;
    amount=clamp(amount+(time>1.25?dt/1.4:-dt/0.48));
    tone=tone?tone.map((c,i)=>mix(c,sample[i],1-Math.exp(-dt*3.2))):sample;
    if(!amount) return decoration;
    const colors=tintedCoat(base,tone,smoothstep(0,1,amount));
    if(!last || colors.some((c,i)=>c!==last[i])) {
      overlay.skin=animal.createSkin(colors);
      last=colors;
    }
    return overlay;
  };
}
