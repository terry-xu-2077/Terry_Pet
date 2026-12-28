import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {createBrain} from '../src/behavior/brain.js';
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

  test(id + ' cannot hit a redirected ball or finish a strike after being picked up', () => {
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
