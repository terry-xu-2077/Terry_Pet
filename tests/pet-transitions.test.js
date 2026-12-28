import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {createCareStore, careKey} from '../src/behavior/care.js';
import {aerialLeap, createBallPlay, moveAerial} from '../src/behavior/play.js';
import {createPet} from '../src/desktop/pet-instance.js';
import {profileKey, rosterKey, sessionStateKey, ballTypeKey} from '../src/desktop/profile.js';
import {createPlayground} from '../src/playground/scene.js';
import {wrapAngle} from '../src/engine/math.js';

const dt = 1 / 60;
const display = {left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:680, scale:1};
const animalFor = id => animals.find(a => a.id === id);

function desktop(t, id, {hungry = false, slot = 0, saved} = {}) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  const storage = {getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value))};
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:storage});
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  });
  const enabled = ['main','other'];
  const key = enabled[slot];
  data.set(rosterKey, JSON.stringify({enabled, pets:enabled.map(id => ({id})), size:100}));
  data.set(profileKey(key), JSON.stringify({animalId:id, username:'QA', petName:'团子'}));
  data.set(ballTypeKey, JSON.stringify({visible:false}));
  if (hungry) data.set(careKey(key), JSON.stringify({hunger:0.04, updatedAt:Date.now()}));
  if (saved) data.set(sessionStateKey(key), JSON.stringify(saved));
  const frame = {ready:true, visible:true, paused:false, displays:[display], cursor_x:200, cursor_y:200,
    typing_active:false, typing_rate:0, music_playing:false, peers:[], yarn_events:[], extra_balls:[]};
  const pet = createPet({scanCircle:async () => null, paintCircle:() => false, status() {}, releaseCapture() {}}, slot);
  pet.init(frame);
  const {actor} = pet;
  const point = pet.petPoint();
  assert.equal(point.is_duck, animalFor(id).species === '鸭');
  assert.equal(point.ball_reach, animalFor(id).ballReach);
  const step = () => pet.update(frame, dt, false);
  return {pet, frame, actor, step, storage, scale:point.scale};
}

for (const id of ['siamese', 'duckling', 'frog', 'goldenHamster']) {
  test(id + ' approaches and faces the cursor before asking, then gives up without waiting for food', t => {
    const {pet, actor, frame, step, scale, storage} = desktop(t, id, {hungry:true, saved:{x:780,y:455,mode:'beg'}});
    assert.notEqual(actor.mode, 'beg');
    let start, end, moving = false;
    for (let i = 0; i < 1000; i++) {
      step();
      if (actor.speed > 10) moving = true;
      if (actor.mode === 'beg') {
        start ??= i;
        assert.equal(actor.clip, 'beg');
        const dx = frame.cursor_x - actor.x, dy = frame.cursor_y - actor.y;
        assert.ok(Math.hypot(dx, dy) <= 89 * scale);
        assert.ok(Math.abs(wrapAngle(Math.atan2(dx, dy) - actor.yaw)) < 0.2);
      } else if (start != null) {
        end = i;
        break;
      }
    }
    assert.ok(moving && start > 0);
    assert.ok(Math.abs((end - start) * dt - animalFor(id).clips.beg.duration * 2) < 0.05);
    assert.equal(actor.mode, 'follow');
    const now = Date.now();
    const other = createCareStore('other', {storage, now:() => now + 29 * 60000});
    assert.equal(other.foodRequestMuted, true);
    assert.equal(createCareStore('main', {storage, now:() => now + 31 * 60000}).foodRequestMuted, false);
    for (let i = 0; i < 240; i++) {
      step();
      assert.notEqual(pet.decision.intent, 'beg');
    }
  });
}

test('Typing takes priority and moving away dismisses an active request', t => {
  const {pet, actor, frame, step} = desktop(t, 'siamese', {hungry:true});
  Object.assign(actor, {x:200, y:130, yaw:0});
  frame.typing_active = true;
  for (let i = 0; i < 30; i++) step();
  assert.notEqual(pet.decision.intent, 'beg');
  frame.typing_active = false;
  for (let i = 0; i < 60; i++) step();
  assert.equal(actor.clip, 'beg');
  frame.cursor_x = 1000;
  step();
  assert.equal(actor.mode, 'follow');
  assert.ok(pet.care.foodRequestMuted);
});

test('A bowl is one meal, independent of frame rate and direct drag-feeding', t => {
  for (const fps of [30, 60, 120]) {
    const store = createCareStore('meal', {storage:null});
    const start = store.affinity;
    for (let i = 0; i < 3.4 * fps; i++) store.eatFromBowl(1 / (3.4 * fps));
    assert.ok(Math.abs(store.affinity - start - 0.04) < 1e-8);
  }
  const {pet, frame, actor, step} = desktop(t, 'goldenHamster', {hungry:true});
  frame.treat = {x:actor.x + 25, y:actor.y, remaining:1, fedSlot:0};
  pet.feed(0.45);
  const affinity = pet.care.affinity;
  for (let i = 0; i < 190; i++) step();
  assert.equal(pet.care.affinity, affinity);
  assert.ok(Math.abs(pet.care.hunger - 0.49) < 0.001);
});

function extraBall(frame, actor) {
  Object.assign(actor, {x:300, y:420, yaw:Math.PI / 2});
  const ball = {id:9, x:560, y:420, vx:30, vy:0, ballType:'soccer', freshCue:true, cueId:'throw'};
  frame.extra_balls = [ball];
  return ball;
}

test('A manual hamster sprint covers ground, then releases control without looping in place', () => {
  const scene = createPlayground({random:() => 0.5});
  scene.switchAnimal(animalFor('goldenHamster'));
  scene.resize(1200, 800, 1, 80, 720);
  const {actor} = scene;
  const {x, y} = actor;
  scene.selectMode('run');
  let ran = false;
  for (let i = 0; i < 210; i++) {
    scene.advance(dt);
    if (actor.clip === 'run' && actor.speed > 230) ran = true;
  }
  assert.ok(ran && Math.hypot(actor.x - x, actor.y - y) > 220);
  assert.equal(actor.mode, 'follow');
  assert.equal(actor.speed, 0);
});

test('The shared ball coordinator keeps a running hamster grounded', t => {
  const {pet} = desktop(t, 'goldenHamster', {slot:1});
  const point = {...pet.petPoint(),slot:1,x:0,y:0,yaw:0,play_available:true,want_yarn:true,keeps_yarn:true,
    running:true,ball_interest:0.98};
  const controller = createBallPlay(() => 0.5);
  const toy = {x:0,y:170,vx:0,vy:90};
  const world = {toy,pets:[point],land:(x,y)=>({x,y}),invited:'interested'};
  assert.equal(controller.advance(dt, world).job.phase, 'seek');
  Object.assign(toy, {y:35,vy:0});
  assert.equal(controller.advance(dt, world).job.phase, 'swat');
  assert.equal(controller.advance(0.33, world).launched, true);
});

for (const id of ['goldenHamster', 'silverHamster', 'greyHamster']) {
  test(id + ' sprints on the ground in a secondary slot and pushes an extra ball', t => {
    const {pet, actor, frame, step, scale} = desktop(t, id, {slot:1});
    extraBall(frame, actor);
    let sprint = false, hit;
    for (let i = 0; i < 160 && !hit; i++) {
      step();
      if (actor.clip === 'run' && actor.speed > 230 * scale) sprint = true;
      assert.equal(pet.petPoint().aerial_clear, false);
      assert.equal(pet.aerialPouncing, false);
      hit = pet.consumeExtraBallHit();
    }
    assert.ok(sprint && hit?.id === 9);
    assert.equal(aerialLeap('仓鼠'), null);
  });
}

test('An extra ball moved out of reach during the windup cannot be struck', t => {
  const {pet, actor, frame, step} = desktop(t, 'goldenHamster');
  const ball = extraBall(frame, actor);
  ball.x = actor.x + 35;
  for (let i = 0; i < 30; i++) {
    if (i === 8) ball.x += 250;
    step();
    assert.equal(pet.consumeExtraBallHit(), null);
  }
});

test('Frog tongue contact on an extra ball uses the full leap clock', t => {
  const {pet, actor, frame, step} = desktop(t, 'frog');
  extraBall(frame, actor);
  let takeoff, hit;
  for (let i = 0; i < 160; i++) {
    step();
    if (pet.aerialPouncing) takeoff ??= i;
    if (pet.consumeExtraBallHit()) { hit = i; break; }
  }
  assert.ok(Math.abs((hit - takeoff) * dt - aerialLeap('青蛙').impact) <= dt);
  assert.equal(animalFor('frog').sample('pounce', aerialLeap('青蛙').impact / animalFor('frog').clips.pounce.duration).tongue.extend, 1);
});

test('A duck can pursue again on the first frame after folding its wings', () => {
  const duck = animalFor('duckling');
  const pet = {slot:0,x:0,y:0,yaw:Math.PI/2,scale:1,play_available:true,want_yarn:true,keeps_yarn:true,
    is_duck:true,aerial_clear:true,running:true,ball_interest:0.9};
  const toy = {x:165,y:0,vx:0,vy:0};
  const world = {toy,pets:[pet],land:(x,y)=>({x,y}),invited:'interested'};
  const controller = createBallPlay(() => 0.5);
  let result = controller.advance(dt, world), hits = 0, frames = 0;
  while (result.job?.phase === 'pounce' && frames < 120) {
    moveAerial(duck, result.job, pet, toy, 1, dt, world.land);
    result = controller.advance(dt, world);
    if (result.launched) hits++;
    frames++;
  }
  assert.equal(hits, 1);
  assert.ok(Math.abs(frames * dt - duck.clips.fly.duration) <= dt);
  assert.equal(result.job.phase, 'seek');
});

for (const id of ['duckling', 'frog', 'goldenHamster']) {
  test(id + ' can follow again when petting ends', () => {
    const scene = createPlayground({random:() => 0.5});
    scene.switchAnimal(animalFor(id));
    scene.resize(1100, 720, 1, 90, 650);
    const {actor, world} = scene;
    Object.assign(world.rawCursor, {x:actor.x, y:actor.y - 26, speed:100});
    for (let i = 0; i < 25; i++) scene.advance(dt);
    assert.equal(actor.mode, 'sit');
    Object.assign(world.rawCursor, {x:900, speed:0});
    for (let i = 0; i < 40; i++) scene.advance(dt);
    assert.equal(actor.mode, 'follow');
    const x = actor.x;
    scene.move(900, actor.y, 1600, 1);
    for (let i = 0; i < 55; i++) scene.advance(dt);
    assert.ok(actor.x > x + 20);
  });
}
