import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatMouse, chasePose} from '../src/behavior/cat-mouse.js';
import {createObserver} from '../src/ecology/world.js';
import {animals} from '../src/animals/catalog.js';
import {createPet} from '../src/desktop/pet-instance.js';
import {profileKey, rosterKey} from '../src/desktop/profile.js';

function controller(id, species, peers) {
  const observer = createObserver(id);
  const ai = createCatMouse(id,observer);
  const actor = {x:0,y:0,yaw:0};
  let time = 0;
  function tick(overrides={},force) {
    time += 1/60;
    const facts = {time, actor, peers, species, scale:1, bounds:(x,y)=>({x,y}), available:true,
      traits:{agility:0.5,playful:0.6,curiosity:0.4},energy:1,...overrides};
    const option = ai.prepare(facts,observer.sample(time,actor,peers,species,facts.scale,facts.available));
    return ai.advance(force ?? option?.intent,facts.available);
  }
  return {ai,actor,tick,observer};
}
function chasing() {
  const mouse = {pet_id:'a',species:'仓鼠',x:0,y:210,speed:125,yaw:0,available:true};
  const other = {...mouse,pet_id:'b',speed:0};
  const state = controller('cat','猫',[mouse,other]);
  for (let i=0;i<90 && !state.ai.active;i++) state.tick();
  assert.equal(state.ai.snapshot().phase,'windup');
  assert.equal(state.ai.snapshot().target,'a');
  assert.equal(state.ai.snapshot().interest.b,undefined);
  return {...state,mouse};
}

test('A still hamster, fatigue, input and a more interesting toy end a chase',()=>{
  for (const reason of ['still','tired','interrupted','distracted']) {
    const {ai,tick,actor,mouse,observer} = chasing();
    if (reason === 'still') mouse.speed = 0;
    if (reason === 'tired') actor.runTired = true;
    for (let i=0;i<80 && ai.active;i++) tick({available:reason !== 'interrupted'},reason === 'distracted'?'chase':undefined);
    assert.equal(observer.lastResult.reason,reason);
    mouse.speed = 170;
    for (let i=0;i<120;i++) assert.equal(tick(),undefined);
  }
});

test('Leaving sight and hiding both lead only to the last visible point',()=>{
  for (const hidden of [false,true]) {
    const {ai,tick,mouse,observer} = chasing();
    Object.assign(mouse,{hidden,y:-380,x:120});
    assert.deepEqual(tick().face,{x:0,y:210});
    mouse.x = 350;
    assert.deepEqual(tick().face,{x:0,y:210});
    for (let i=0;i<180 && ai.active;i++) tick();
    assert.equal(observer.lastResult.reason,hidden?'hidden':'lost');
  }
});

test('Front and rear contact produce opposite rolls with one continuous impulse per signal',()=>{
  const animal = animals.find(a=>a.id==='goldenHamster');
  for (const direction of [1,-1]) {
    const cat = {pet_id:'c',species:'猫',pursuing:'h',x:0,y:-50,available:true,swat:{serial:4,yaw:0,turns:2}};
    const {tick,actor,ai} = controller('h','仓鼠',[cat]);
    actor.yaw = direction===1 ? 0 : Math.PI;
    let last=0;
    for (let i=0;i<60;i++) {
      const g = tick();
      assert.equal(g.phase,direction===1?'rollForward':'roll');
      assert.ok(g.move.y >= last);
      const pose = chasePose(animal,animal.pose.rest(),g);
      assert.ok(Number.isFinite(pose.root.pitch));
      if (i===26) assert.equal(pose.root.pivotY,18);
      last = g.move.y;
      Object.assign(actor,g.move);
    }
    assert.ok(last>165);
    for (let i=0;i<100;i++) tick();
    assert.equal(ai.snapshot().hits,1);
    assert.equal(ai.snapshot().phase,'escape');
  }
});

test('A hamster stays wary of its pursuer, avoids its path and eventually relaxes',()=>{
  for (const scale of [1,1.5]) {
    const cat = {pet_id:'cat',species:'猫',x:0,y:105*scale,pursuing:'h',available:true};
    const {ai,tick,actor,observer} = controller('h','仓鼠',[cat]);
    const step = (options={})=>tick({scale,...options});
    assert.equal(step().phase,'escape');
    cat.pursuing = null;
    for(let i=0;i<48;i++) step();
    const result = observer.lastResult;
    assert.equal(result.reason,'escaped');
    assert.equal(ai.active,false,'caution is separate from a live chase');
    const retreat = step();
    assert.equal(retreat.phase,'withdraw');
    assert.ok(retreat.target.y < actor.y);
    assert.equal(ai.snapshot().cautiousOf,'cat');
    cat.y = 305*scale;
    const watch = step();
    assert.equal(watch.phase,'wary');
    const hamster = animals.find(p=>p.id==='goldenHamster');
    const pose = chasePose(hamster,hamster.pose.rest(),watch);
    assert.ok(pose.face.earFold>0.1 && Number.isFinite(pose.head.yaw));
    for(let i=0;i<240;i++) step();
    assert.equal(ai.snapshot().phase,undefined,'resume normal activity at a safe distance');
    const through = {x:0,y:540*scale}, away = {x:0,y:-320*scale};
    const bypass = ai.safeRoute(through);
    assert.ok(Math.abs(bypass.x)>50*scale);
    assert.equal(ai.safeRoute(away),away);
    cat.y = 135*scale;
    assert.equal(step().phase,'withdraw','approaching again renews the alarm');
    assert.equal(step({available:false}),undefined,'user input takes priority');
    assert.equal(step().phase,'withdraw');
    assert.equal(observer.lastResult,result,'do not record another chase when merely keeping distance');
    for(let i=0;i<1200;i++) step();
    assert.equal(ai.snapshot().cautiousOf,undefined);
    assert.equal(ai.safeRoute(through),through);
  }
});

test('Wary hamsters use only the last seen point and wait when cornered',()=>{
  const cat = {pet_id:'cat',species:'猫',x:0,y:85,pursuing:'h',available:true};
  const {ai,tick} = controller('h','仓鼠',[cat]);
  tick();
  cat.pursuing=null;
  const stuck = {bounds:()=>({x:0,y:0})};
  for(let i=0;i<55;i++) tick(stuck);
  assert.equal(tick(stuck).phase,'wary');
  cat.hidden = true;
  cat.x = 200;
  assert.deepEqual(tick(stuck).face,{x:0,y:85});
  assert.equal(ai.safeRoute({x:0,y:220}),null);
  for(let i=0;i<240;i++) tick(stuck);
  assert.equal(ai.snapshot().phase,undefined);
});

test('A cat camping at the box delays emergence but cannot trap a hamster forever',()=>{
  const cat = {pet_id:'c',species:'猫',x:0,y:90,pursuing:'h',available:true};
  const {tick} = controller('h','仓鼠',[cat]);
  const shelter = {x:0,y:0};
  assert.equal(tick({shelter}).phase,'hide');
  cat.pursuing = null;
  for(let i=0;i<190;i++) assert.ok(tick({shelter}).hidden);
  for(let i=0;i<180;i++) tick({shelter});
  assert.equal(tick({shelter}).phase,'withdraw');
});

test('Desktop peers complete pursuit, impact, recovery and shelter using delayed snapshots',t=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{ if(old) Object.defineProperty(globalThis,'localStorage',old); else delete globalThis.localStorage; });
  const display={scale:1,left:0,top:0,right:1280,bottom:800,workLeft:0,workTop:0,workRight:1280,workBottom:800};
  for (const side of [-1,1]) {
    const data=new Map();
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value))}});
    const enabled=['main','hamster'];
    data.set(rosterKey,JSON.stringify({pets:enabled.map(id=>({id})),enabled,size:100}));
    for (const [id,animalId] of [['main','siamese'],['hamster','goldenHamster']]) {
      data.set(profileKey(id),JSON.stringify({animalId,username:'user',petName:'pet',pointBudget:32}));
    }
    const frame={ready:true,visible:true,paused:false,cursor_x:0,cursor_y:0,typing_active:false,typing_rate:0,
      peers:[],yarn_events:[],displays:[display],shelter:{x:1206,y:734}};
    const pets=[0,1].map(i=>createPet({anticRandom:()=>1,scanCircle:async()=>null,paintCircle:()=>{},status(){},releaseCapture(){}},i));
    const [cat,hamster]=pets;
    cat.init(frame,{x:640-108*side,y:440,yaw:side*Math.PI/2,ball:{x:330,y:590}});
    hamster.init(frame,{x:640+108*side,y:349,yaw:0,goal:{x:640+108*side,y:699}});
    const seen=new Set();
    for(let i=0;i<850;i++) {
      const points=pets.map(p=>({...p.petPoint(),slot:p.slot}));
      pets.forEach((p,j)=>p.update({...frame,peers:[points[1-j]],yarn_motion:j?cat.yarnMotion():null},1/60,false));
      for (const pet of pets) {
        const round=pet.ecology.round;
        if(round.phase) seen.add(round.phase);
        assert.ok(round.hits<=3);
      }
      if(hamster.petPoint().hidden) {
        assert.equal(hamster.areas().grab,null);
        assert.equal(hamster.canRender(),false);
      }
      if (hamster.ecology.round.cautiousOf) {
        assert.equal(hamster.petPoint().fleeing_from,null);
        assert.ok(hamster.petPoint().protected);
      }
      if (seen.has('wary') && !hamster.ecology.round.phase && !cat.ecology.round.phase) break;
    }
    for(const name of ['stalk','windup','chase','escape','wary',...(side<0?['pounce','rollForward','daze']:['hide','search'])]) {
      assert.ok(seen.has(name),name+' missing in '+[...seen]);
    }
    assert.ok(hamster.petPoint().protected);
    assert.ok(hamster.canRender());
    assert.equal(cat.ecology.round.intent,undefined);
  }
});
