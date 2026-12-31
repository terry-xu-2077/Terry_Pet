import {playsBall} from '../src/animals/ball-play.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {createBrain} from '../src/behavior/brain.js';
import {createCareStore, careKey} from '../src/behavior/care.js';
import {readBall} from '../src/behavior/ball.js';
import {createPlayground} from '../src/playground/scene.js';
import {createPet} from '../src/desktop/pet-instance.js';
import {coversInput, desktopInputZone} from '../src/desktop/input-avoidance.js';
import {ballTravel} from '../src/toys/ball.js';

const dt = 1 / 60;
const species = ['siamese', 'duckling'];

function incoming(id, traits = {}, memory) {
  const scene = createPlayground({autonomous:true, random:() => 0.5, memory});
  scene.switchAnimal(animals.find(a => a.id === id));
  scene.resize(1000, 800, 1, 80, 700);
  scene.selectMode('follow');
  scene.setPersonality({...animals[0].personality, agility:1, endurance:0.4, shyness:0.1, ...traits});
  const {actor, world} = scene;
  actor.yaw = 0;
  Object.assign(world.toy, {x:actor.x, y:actor.y + 115, vx:0, vy:-400});
  scene.noticeBall();
  return scene;
}

function step(scene, count) {
  const trace = [];
  for (let i = 0; i < count; i++) {
    scene.advance(dt);
    const {intent} = scene.decision;
    trace.push([intent, scene.play?.phase, scene.playedBall, scene.actor.x, scene.actor.y]);
  }
  return trace;
}

test('Rolling prediction includes drag, misses and the space left to sidestep', () => {
  const actor = {x:10, y:0, yaw:0};
  const ball = {x:10, y:120, vx:0, vy:-400};
  const predicted = readBall(actor, ball, 1);
  assert.ok(Math.abs(400 * ballTravel(predicted.eta) - 120) < 1e-6);
  assert.ok(predicted.escape((x,y) => ({x:Math.min(x, 20), y})).x < 0);
  assert.equal(predicted.escape((x,y) => ({x:10,y})), null);
  assert.equal(readBall(actor, {...ball, vx:400, vy:0}, 1).incoming, false);
  assert.equal(readBall(actor, {...ball, vy:-70}, 1).incoming, false);
});

for (const id of species) {
  if (id === 'siamese') {
  test(id + ' observes, intercepts once on contact and resumes play reproducibly', () => {
    const events = [];
    const scene = incoming(id, {}, {record:event => events.push(event)});
    const trace = step(scene, 220);
    assert.deepEqual(trace, step(incoming(id), 220));
    assert.equal(trace[0][0], 'watch');
    const hit = trace.findIndex(frame => frame[2]);
    assert.ok(hit > 0 && hit < 20);
    assert.equal(trace[hit - 1][1], 'swat');
    assert.equal(trace[hit][1], 'recover');
    assert.ok(trace.slice(hit + 1).some(frame => frame[1] === 'pounce'));
    assert.equal(events.filter(e => e.intent === 'intercept' && e.result === 'contact').length, 1);
  });

  test(id + ' uses agility for timing and shyness for the choice to evade', () => {
    const slow = step(incoming(id, {agility:0.1}), 35);
    const shy = step(incoming(id, {shyness:1}), 35);
    const firstMove = frames => frames.findIndex(frame => frame[0] !== 'watch');
    assert.ok(firstMove(slow) > firstMove(shy));
    assert.equal(shy[firstMove(shy)][0], 'evade');
    assert.ok(Math.abs(shy.at(-1)[3] - shy[0][3]) > 30);
    assert.ok(!slow.concat(shy).some(frame => frame[2]));
  });

  }
  test(id + ' walks when tired and recovers after a run', () => {
    for (const endurance of [0.1, 1]) {
      const scene = incoming(id, {endurance});
      scene.resize(12000, 900, 1, 100, 800);
      Object.assign(scene.world.toy, {x:100, vy:0});
      scene.world.pointer = {x:11000, y:450};
      step(scene, 300);
      assert.equal(scene.actor.runTired, endurance < 1);
      assert.equal(scene.actor.clip, endurance < 1 ? 'walk' : 'run');
      scene.world.pointer = null;
      step(scene, 240);
      assert.equal(scene.actor.runTired, false);
      assert.ok(scene.actor.runFatigue < 0.3);
    }
  });

  if (id === 'siamese') test(id + ' cannot hit a redirected ball or finish a strike after being picked up', () => {
    const scene = incoming(id);
    step(scene, 7);
    assert.equal(scene.play.phase, 'swat');
    scene.world.toy.x += 300;
    assert.ok(step(scene, 20).every(frame => !frame[2]));
    const grabbed = incoming(id);
    step(grabbed, 7);
    grabbed.world.grabId = 2;
    assert.ok(step(grabbed, 20).every(frame => !frame[2] && frame[0] === 'idle'));
    assert.equal(grabbed.play, null);
  });
}

test('Ducks and hamsters do not start a pursuit in response to a rolling toy', () => {
  for (const id of ['duckling','goldenHamster']) {
    const scene=incoming(id);
    assert.equal(scene.requestBallPlay('fetch'),false);
    assert.equal(scene.requestBallPlay('pass'),false);
    const trace=step(scene,220);
    assert.ok(trace.every(([intent,phase,hit])=>!['chase','intercept'].includes(intent)&&!phase&&!hit),id);
  }
});

test('The catalog only offers pursuit to approved species and keeps dog ball play grounded',()=>{
  assert.deepEqual(new Set(animals.filter(a=>playsBall(a.species)).map(a=>a.species)),new Set(['猫','犬','青蛙','小恐龙']));
  for(const animal of animals){
    const canPlay=playsBall(animal.species);
    assert.equal(animal.actions.some(([key])=>key==='tennis'),canPlay,animal.id);
    if(!canPlay||animal.species==='犬'){
      assert.equal(animal.clips.pounce,undefined,animal.id);
      assert.equal(Boolean(animal.intercept),false,animal.id);
    }
  }
  const scene=createPlayground({random:()=>.5});
  scene.switchAnimal(animals.find(a=>a.id==='retriever'));
  scene.resize(1200,750,1,90,620);
  const {actor,world}=scene;
  actor.yaw=Math.PI/2;
  Object.assign(world.toy,{x:actor.x+145,y:actor.y,vx:0,vy:0});
  scene.selectMode('tennis');
  let nudged=false;
  for(let i=0;i<180;i++){
    scene.advance(dt);
    if(actor.clip==='ballNudge'){
      assert.equal(scene.pose.root.y,0);
      nudged||=scene.pose.head.y<38;
    }
  }
  assert.ok(nudged);
});

test('Mouse following cannot trigger a hunting lunge',()=>{
  const scene=createPlayground({random:()=>0});
  const {actor,world}=scene;
  scene.resize(1200,750,1,90,620);
  actor.yaw=Math.PI/2;
  world.pointer={x:actor.x+64,y:actor.y};
  step(scene,10);
  world.pointer={x:actor.x+240,y:actor.y};
  for(let frame=0;frame<45;frame++){
    scene.advance(dt);
    assert.notEqual(actor.clip,'pounce');
  }
  assert.ok(actor.speed>0);
});

test('Decision scores are throttled, input wakes them and memory can only bias eligible actions', () => {
  let reads = 0;
  const brain = createBrain({preference() { reads++; return 100; }});
  const facts = {actor:{ballInterest:0.6}, traits:{}, toy:{vx:0,vy:0}, scale:1, nearby:true, engaged:true};
  assert.equal(brain.decide({...facts, time:0}).intent, 'chase');
  assert.ok(brain.state.scores.chase < 0.8);
  for (let i = 1; i < 10; i++) brain.decide({...facts, time:i * dt});
  assert.equal(reads, 1);
  assert.equal(brain.decide({...facts, time:0.16, working:true, cling:1}).intent, 'accompany');
  assert.equal(brain.decide({...facts, time:0.17, blocked:true}).intent, 'idle');
});

function desktop(animalId, clingy) {
  const profile = {username:'tester', uuid:'test', petName:'pet', animalId,
    personality:{talkative:0.2, playful:0.2, ballDrive:0.6, agility:0.5, endurance:0.5, lazy:0.5, clingy}};
  const display = {left:0,right:1920,top:0,bottom:1080,workLeft:0,workTop:0,workRight:1920,workBottom:1040,scale:1};
  const frame = {visible:true,paused:false,ready:true,displays:[display],peers:[],cursor_x:1550,cursor_y:130,
    typing_active:true,typing_rate:0,text_input:{caret:{x:160,y:260}}};
  const storage = globalThis.localStorage;
  try {
    globalThis.localStorage = {getItem:key => key === 'TerryPet.desktop.profile.v1' ? JSON.stringify(profile) : null};
    const pet = createPet({releaseCapture() {}}, 0);
    pet.init(frame);
    function run(seconds, rate) {
      frame.typing_rate = rate;
      frame.typing_active = rate !== null;
      for (let i = 0; i < seconds * 60; i++) {
        pet.receiveForeground(frame);
        pet.update(frame, dt, false);
      }
    }
    return {pet, frame, run};
  } finally {
    if (storage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = storage;
  }
}

for (const id of species) {
  test(id + ' approaches the caret, keeps the keyboard during pauses and follows a new workspace', () => {
    const {pet, frame, run} = desktop(id, 1);
    const aloof = desktop(id, 0.1);
    run(1, 0);
    aloof.run(1, 0);
    assert.equal(pet.decision.intent, 'accompany');
    assert.notEqual(aloof.pet.decision.intent, 'accompany');
    run(2, 0);
    assert.equal(pet.typing, false);
    run(4, 5);
    assert.equal(pet.typing, true);
    assert.ok(!coversInput(pet.actor, desktopInputZone(frame.text_input, 1.18)));
    const x = pet.actor.x;
    run(2, null);
    frame.text_input.caret.x += 12;
    run(0.1, 3);
    assert.equal(pet.typing, true);
    assert.equal(pet.actor.x, x);
    frame.text_input.caret.x = 1550;
    run(0.25, 4);
    assert.equal(pet.typing, false);
    run(6, 4);
    assert.ok(pet.actor.x > 1100 && pet.typing);
    run(3.2, null);
    assert.equal(pet.typing, false);
  });
}

test('A nearby idle pet reacts on the first frame with confirmed typing', () => {
  const {pet, frame, run} = desktop('siamese', 0.1);
  frame.text_input = null;
  frame.cursor_x = pet.actor.x + 80;
  frame.cursor_y = pet.actor.y;
  run(0.5, 0);
  assert.equal(pet.typing, false);
  run(dt, 4);
  assert.equal(pet.typing, true);
});

test('Missing caret falls back to the mouse, picking up immediately stops typing', () => {
  const {pet, frame, run} = desktop('siamese', 1);
  frame.text_input = null;
  frame.cursor_x = 230;
  run(3, 0);
  run(5, 4);
  assert.equal(pet.typing, true);
  assert.ok(Math.hypot(pet.actor.x - frame.cursor_x, pet.actor.y - frame.cursor_y) < 500);
  const {x, y} = pet.areas().grab;
  assert.ok(pet.pointerDown(x, y, 8));
  run(dt, 4);
  assert.equal(pet.typing, false);
  assert.equal(pet.decision.reason, 'blocked');
});

test('Brain scores rest, explore, and social by traits, state, and priority', () => {
  const events = [];
  const brain = createBrain({
    preference: intent => (intent === 'explore' ? 0.5 : 0),
    record: event => events.push(event)
  });
  const base = {
    actor: {ballInterest: 0, runFatigue: 0, runTired: false},
    toy: {x: 500, y: 500, vx: 0, vy: 0},
    scale: 1,
    nearby: false,
    engaged: false
  };
  // Curious, rested pet chooses explore when ready (and memory bias is clamped to +0.08).
  const exploring = brain.decide({
    ...base, time: 0, traits: {curiosity: 0.8, lazy: 0.2, shyness: 0.2},
    explore: {available: true, active: false, ready: true, interest: 0.6}
  });
  assert.equal(exploring.intent, 'explore');
  assert.ok(exploring.scores.explore > 0.35 && exploring.scores.explore < 0.6);

  // A direct greeting invitation preempts exploration.
  const greeting = brain.decide({
    ...base, time: 0.3, traits: {curiosity: 0.7, talkative: 0.7, shyness: 0.2},
    explore: {available: true, active: true, ready: false, interest: 0.6},
    social: {available: true, active: false, invited: true, candidate: false, preferred: false}
  });
  assert.equal(greeting.intent, 'social');
  assert.equal(greeting.reason, 'greet');

  // Entering sleep overrides social and records the switch.
  const sleeping = brain.decide({
    ...base, time: 0.6, traits: {curiosity: 0.7, lazy: 0.6},
    social: {available: true, active: true, invited: false, candidate: false, preferred: false},
    rest: {active: false, enter: true, wake: false, canRest: true}
  });
  assert.equal(sleeping.intent, 'rest');
  assert.equal(sleeping.reason, 'sleep');

  // Tired pet prefers rest over explore.
  const tired = brain.decide({
    ...base, time: 1.0,
    actor: {ballInterest: 0, runFatigue: 0.85, runTired: true},
    traits: {curiosity: 0.6, lazy: 0.5},
    rest: {active: false, enter: false, wake: false, canRest: true},
    explore: {available: true, active: false, ready: true, interest: 0.6}
  });
  assert.equal(tired.intent, 'rest');
  assert.equal(tired.reason, 'rest');

  // Very shy, low-curiosity pet stays idle instead of approaching a peer candidate.
  const shyBrain = createBrain();
  const shy = shyBrain.decide({
    ...base, time: 0, traits: {curiosity: 0.1, talkative: 0.1, shyness: 1},
    social: {available: true, active: false, invited: false, candidate: true, preferred: false}
  });
  assert.equal(shy.intent, 'idle');
  assert.ok(events.some(e => e.intent === 'explore' && e.result === 'switched'));
});

test('Playground migrates rest/wake, explore, and social into brain decisions with feedback', () => {
  const events = [];
  const scene = createPlayground({autonomous: true, random: () => 0.2, memory: {record: e => events.push(e)}});
  scene.resize(1000, 800, 1, 80, 700);
  scene.selectMode('follow');
  scene.setPersonality({...animals[0].personality, curiosity: 0.9, talkative: 0.8, lazy: 0.2, shyness: 0.1});
  Object.assign(scene.world.toy, {x: 920, y: 650, vx: 0, vy: 0});
  const landmarks = [{x: 220, y: 600, kind: 'edge', interest: 0.8}];

  // Advance until the curious pet chooses explore and completes inspection.
  let sawExplore = false;
  for (let i = 0; i < 1200; i++) {
    scene.advance(dt, {landmarks});
    if (scene.decision.intent === 'explore') sawExplore = true;
    if (events.some(e => e.intent === 'explore' && e.result === 'explored')) break;
  }
  assert.equal(sawExplore, true);
  assert.ok(events.some(e => e.intent === 'explore' && e.result === 'explored'));

  // Place a companion face-to-face; the friendlier pet chooses social and greets it.
  scene.actor.yaw = Math.PI / 2;
  const peer = {
    slot: 1, x: scene.actor.x + 150, y: scene.actor.y, yaw: -Math.PI / 2, scale: 1, curiosity: 0.3,
    moving: true, available: true, airborne: false, species: '猫', is_duck: false
  };
  let sawSocial = false;
  for (let i = 0; i < 600; i++) {
    scene.advance(dt, {companions: [peer], socializing: true});
    if (scene.decision.intent === 'social') sawSocial = true;
    if (events.some(e => e.intent === 'social' && e.result === 'greeted')) break;
  }
  assert.equal(sawSocial, true);
  assert.ok(events.some(e => e.intent === 'social' && e.result === 'greeted'));

  // Let greeting hold finish, then gently stroke the pet to sleep -> intent becomes rest (sleep),
  // then bump with ball -> wakes & records feedback.
  for (let i = 0; i < 200; i++) scene.advance(dt);
  const {actor} = scene;
  scene.move(actor.x, actor.y - 30, 100, 1);
  for (let i = 1; i <= 200; i++) {
    const t = i * dt * 1000 + 100;
    scene.move(actor.x + (i % 2 === 0 ? -3 : 3), actor.y - 30, t, 1);
    scene.advance(dt);
    if (scene.napping) break;
  }
  assert.equal(scene.napping, true);
  assert.equal(scene.decision.intent, 'rest');
  assert.equal(scene.decision.reason, 'sleep');

  Object.assign(scene.world.toy, {x: actor.x - 10, y: actor.y, vx: 120, vy: 0});
  scene.advance(dt);
  assert.equal(scene.napping, false);
  assert.ok(events.some(e => e.intent === 'rest' && e.result === 'woke'));
});

test('All species provide a valid beg clip and persistent care drives beg, feed, memory, and offline progression', () => {
  for (const id of ['siamese', 'duckling', 'frog', 'goldenHamster']) {
    const animal = animals.find(a => a.id === id);
    assert.ok(animal.clips.beg, `${id} missing beg clip`);
    for (const q of [0, 0.25, 0.5, 0.75]) {
      const pose = animal.sample('beg', q, 0.4);
      const rig = animal.solve(pose);
      assert.ok(rig && Number.isFinite(rig.joints.head.y), `${id} beg pose invalid at ${q}`);
    }
  }

  // Persistent care store with controlled clock & storage.
  const bag = new Map();
  const storage = {getItem: k => bag.get(k) ?? null, setItem: (k, v) => bag.set(k, String(v))};
  let clock = 1_700_000_000_000;
  const care = createCareStore('pet-alpha', {storage, now: () => clock});
  assert.ok(care.hunger > 0.7 && care.energy > 0.7);
  care.record({intent: 'chase', result: 'contact', since: 0});
  assert.ok(care.preference('chase') > 0);
  const afterContact = care.preference('chase');
  // Switching without completion must not auto-inflate preference weight.
  care.record({intent: 'chase', result: 'switched', since: 1});
  assert.equal(care.preference('chase'), afterContact);
  // Repeated reinforcement stays strictly bounded by ±0.08.
  for (let i = 0; i < 30; i++) care.record({intent: 'chase', result: 'contact', since: i});
  assert.ok(care.preference('chase') <= 0.08);
  assert.ok(bag.has(careKey('pet-alpha')));

  // Simulate 10 hours offline -> reloading restores energy, drops hunger to floor, decays preference.
  clock += 10 * 3600 * 1000;
  const reloaded = createCareStore('pet-alpha', {storage, now: () => clock});
  assert.equal(reloaded.energy, 1);
  assert.ok(reloaded.hunger >= 0.18 && reloaded.hunger < 0.35);
  assert.ok(reloaded.preference('chase') < 0.08);

  // Hungry pet in Playground begs, then feeding plays eat and satisfies hunger.
  const scene = createPlayground({autonomous: true, random: () => 0.4, care: reloaded});
  scene.resize(1000, 800, 1, 80, 700);
  scene.selectMode('follow');
  Object.assign(scene.world.toy, {x: 920, y: 650, vx: 0, vy: 0});
  scene.move(scene.actor.x, scene.actor.y + 70, 100, 1);
  for (let i = 0; i < 20; i++) scene.advance(dt);
  assert.equal(scene.decision.intent, 'beg');
  assert.equal(scene.decision.reason, 'hungry');
  assert.equal(scene.actor.mode, 'beg');
  assert.equal(scene.actor.clip, 'beg');

  const beforeAffinity = reloaded.affinity;
  assert.equal(scene.feed(0.5), true);
  assert.ok(reloaded.hunger >= 0.65);
  assert.ok(reloaded.affinity > beforeAffinity);
  scene.advance(dt);
  assert.equal(scene.actor.mode, 'eat');
});
