import test from 'node:test';
import assert from 'node:assert/strict';
import {footprint,quietSpot,crossingWeight,maskPets,createDensitySampler} from '../src/desktop/desktop-density.js';

const display={workLeft:-1440,workTop:-120,workRight:0,workBottom:840,scale:1.5};
const map=(fn=()=>0)=>({
  left:-1440,top:-120,width:1440,height:960,cols:30,rows:20,
  cells:Array.from({length:600},(_,i)=>fn(i%30,Math.floor(i/30)))
});
const at=(i,j)=>({x:-1440+(i+0.5)*48,y:-120+(j+0.5)*48+51});
const actor=at(6,10);
const options={bounds:(x,y)=>({x,y}),scale:1.5};

test('The head and torso matter, with physical DPI and negative monitor coordinates',()=>{
  const m=map((x,y)=>x===6 && y===9?100:0);
  assert.ok(footprint(m,actor,1.5)>25);
  assert.equal(footprint(m,at(20,10),1.5),0);
  assert.equal(footprint(null,actor,1.5),0);
  assert.equal(crossingWeight(0),0);
  assert.equal(crossingWeight(100),1);
});

test('Keep a quiet destination across a busy strip, move a crowded one and respect zone, input and cursor',()=>{
  const m=map(x=>x<10?100:0);
  const goal=at(23,10);
  assert.equal(quietSpot(m,actor,goal,options),goal);
  const zone=[[-750,140],[-250,140],[-250,650],[-750,650]].map(([x,y])=>({x,y}));
  const input={left:-800,right:-620,top:50,bottom:750},cursor={x:-560,y:390};
  const next=quietSpot(m,actor,null,{...options,zone,input,cursor});
  assert.ok(next.x>=-620 && next.x<-250 && next.y>140 && next.y<650);
  assert.ok(Math.hypot(next.x-cursor.x,next.y-51-cursor.y)>=165);
  assert.equal(footprint(m,next,1.5),0);
  assert.notDeepEqual(quietSpot(m,actor,actor,options),actor);
  assert.equal(quietSpot(map(()=>100),actor,null,options),null);
  assert.equal(quietSpot(map(()=>100),actor,goal,options),goal);
});

test('A pet does not count its own silhouette as text or hide a dense page behind it',()=>{
  for(const background of [0,100]) {
    const m=map((x,y)=>Math.abs(x-6)<=1 && Math.abs(y-10)<=1 ? 100 : background);
    maskPets(m,[{...actor,scale:1.5}]);
    assert.equal(footprint(m,actor,1.5),background);
  }
  const pocket=map((x,y)=>Math.abs(x-6)<=1 && Math.abs(y-10)<=1?0:100);
  maskPets(pocket,[{...actor,scale:1.5}]);
  assert.equal(footprint(pocket,actor,1.5),0);
});

test('Sampling is shared, bounded, invalidated on disable and falls back on failure',async()=>{
  let release,calls=0;
  const sampler=createDensitySampler(async command=>{
    assert.equal(command,'desktop_density');
    calls++;
    if(calls===1) return new Promise(resolve=>{release=resolve;});
    if(calls===3) throw Error('unavailable');
    return [map()];
  });
  const pending=sampler.update(0,[]);
  sampler.update(2100,[]);
  assert.equal(calls,1);
  sampler.clear();
  release([map()]);
  await pending;
  assert.equal(sampler.forDisplay(display),undefined);
  await sampler.update(2300,[]);
  assert.ok(sampler.forDisplay(display));
  assert.equal(sampler.forDisplay({...display,workRight:55}),undefined);
  sampler.update(3000,[]);
  assert.equal(calls,2);
  await sampler.update(4100,[]);
  assert.equal(sampler.maps.length,0);
});
