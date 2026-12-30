import test from 'node:test';
import assert from 'node:assert/strict';
import {riders} from '../src/behavior/antics/bicycle.js';
import {animals} from '../src/animals/catalog.js';
import {createEnsemble} from '../src/behavior/antics/ensemble.js';
import {createJournal} from '../src/behavior/antics/journal.js';
import {roleMotion,rolePose} from '../src/behavior/antics/choreography.js';
import {sceneDuration} from '../src/behavior/antics/surprises.js';
import {createFurnishings,furnitureIds,readFurniture} from '../src/desktop/furnishings.js';

const pet={pet_id:'one',species:'猫',x:210,y:300,yaw:0,speed:0,clip:'idle',available:true,scale:1};
const bowl={id:'kibble',x:330,y:300,scale:1};

test('Every breed can approach, perform and leave eligible invited visits with automatic events disabled',()=>{
  for(const animal of animals) for(const id of furnitureIds) {
    const journal=createJournal({percent:()=>0});
    const director=createEnsemble(journal);
    const frame={pets:[{...pet,species:animal.species,scale:1.25}],furnishings:[{...bowl,id,requested:12}]};
    const scene=director.advance(0,frame);
    if (id==='bicycle' && !riders.has(animal.species)) {
      assert.equal(scene,null);
      continue;
    }
    assert.equal(scene.id,id);
    const duration=sceneDuration(scene);
    for(const t of [0,scene.station.arrive/2,...[0.26,1.45,2.45,3.6].map(u=>scene.station.arrive+u),duration]) {
      const r=roleMotion({...scene,t},0);
      const rig=animal.solve(rolePose(animal,r,t));
      const coords=Object.values(rig.joints).flatMap(({x,y,z})=>[x,y,z]);
      assert.ok([r.x,r.y,r.yaw,...coords].every(Number.isFinite),animal.id+'/'+id);
    }
    assert.equal(director.advance(duration,frame),null);
    assert.equal(journal.snapshot().events[id].count,1);
  }
});

test('Visits respect proximity, reservations and alternate exits, and moving an item cancels its visit',()=>{
  const journal=createJournal({random:()=>0});
  const director=createEnsemble(journal);
  const frame={pets:[pet],furnishings:[{...bowl,x:600}]};
  assert.equal(director.advance(0,frame),null);
  frame.furnishings=[bowl];
  frame.fits=scene=>scene.station.side===1;
  assert.equal(director.advance(0,frame).station.side,1);
  assert.equal(journal.begin('kibble',[pet]),null);
  const manual=journal.begin('kibble',[pet],{invited:true});
  assert.ok(manual);
  manual.cancel();
  frame.furnishings=[{...bowl,moving:true}];
  assert.equal(director.advance(1,frame),null);
  assert.deepEqual(journal.snapshot().events,{});
  frame.furnishings=[{...bowl,requested:12}];
  assert.ok(director.advance(0,frame));
  frame.furnishings=[];
  assert.equal(director.advance(1,frame),null);
  assert.deepEqual(journal.snapshot().events,{});
});

test('Furniture dragging persists positions, taps invite once and toggling returns items to the box',()=>{
  const map=new Map();
  const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  const options={storage,boxPosition:()=>({x:920,y:690}),insideZone:(x,y)=>({x,y}),
    displayAt:()=>({workLeft:0,workRight:1000,workTop:0,workBottom:750,scale:1})};
  const shelf=createFurnishings(options);
  shelf.toggle('kibble');
  const item=shelf.items[0];
  assert.ok(shelf.down(item.x,item.y,1));
  assert.ok(shelf.move(445,370,1));
  assert.ok(shelf.finish(1,true));
  assert.equal(item.requested,0);
  assert.deepEqual(readFurniture(storage),[{id:'kibble',x:445,y:370}]);
  const restored=createFurnishings(options);
  restored.update(0);
  assert.ok(restored.down(445,370,2));
  restored.finish(2,true);
  const requested=restored.items[0];
  assert.ok(requested.requested>0);
  assert.equal(requested.hint.text,'正在召唤最近的宠物');
  let hintArea;
  restored.render(true,null,{x:0,y:0},1,(key,area)=>{
    if (key==='furnishing-hint-kibble') hintArea=area;
  },()=>{},0);
  assert.equal(hintArea.x+hintArea.w/2,requested.x);
  assert.ok(hintArea.y>requested.y);
  restored.update(1,{station:{id:'kibble',arrive:0.42},t:0.2});
  assert.equal(restored.items[0].requested,0);
  restored.toggle('kibble');
  assert.deepEqual(readFurniture(storage),[]);
});
