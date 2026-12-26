import test from 'node:test';
import assert from 'node:assert/strict';
import {siamese, cats} from '../src/animals/cat/index.js';
import {animals} from '../src/animals/catalog.js';
import {duckling} from '../src/animals/duckling/index.js';
import {createPlayer, frameIndex, frameProgress} from '../src/engine/runtime.js';
import {compileSkeleton} from '../src/engine/skeleton.js';
import {createPlayground} from '../src/playground/scene.js';
import {DIRS} from '../src/app/studio.js';
import {DEG, dot3, CAM_AXES} from '../src/engine/math.js';

function finite(joints) {
  for (const [name, p] of Object.entries(joints)) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), name);
  }
}

for (const [animal, expected] of [...cats.map(a => [a, 4624]), [duckling, 4272]]) {
  test(animal.id + ' | every preview frame at eight headings', () => {
    let count = 0;
    for (const [name, clip] of Object.entries(animal.clips)) {
      for (let i = 0; i < clip.frames; i++) {
        const q = frameProgress(clip, i);
        assert.equal(frameIndex(clip, q), i);
        for (const [, deg] of DIRS) {
          const pose = animal.sample(name, q, deg * DEG);
          const rig = animal.solve(pose);
          finite(rig.joints);
          assert.equal(Object.keys(rig.joints).length, animal.skeleton.bones.length + 1);
          count++;
        }
      }
    }
    assert.equal(count, expected);
  });
}

test('Shared player keeps clocks, pose channels and foot anchors isolated', () => {
  const a = createPlayer(siamese), b = createPlayer(siamese), c = createPlayer(duckling);
  assert.deepEqual([a, b, c].map(p => p.feet.legs.length), [4, 4, 2]);
  a.feet.plant(a.current(), 0, 0, 0, 0, 0, 0, 0.016, false);
  assert.ok(a.feet.legs[0].planted);
  assert.ok(!b.feet.legs[0].planted);
  a.current().head.y = -999;
  assert.ok(b.current().head.y > 0);
  a.play('lieDown');
  a.advance(siamese.clips.lieDown.duration);
  c.play('flap');
  c.advance(0.1);
  assert.deepEqual([a, b, c].map(p => p.state.clip), ['sleep', 'idle', 'flap']);
  assert.equal(b.state.clipTime, 0);
  assert.throws(() => c.play('meow'), /Unknown clip/);
  a.play('walk', 0);
  a.advance(0.19);
  a.play('run');
  assert.equal(a.state.clipTime / siamese.clips.run.duration, 0.25);
});

test('Biped feet alternate on the ground and wing tips inherit rotation with limits', () => {
  const rig = (name, phase) => duckling.solve(duckling.sample(name, phase)).joints;
  const altitude = p => dot3(p, CAM_AXES.up);
  for (const [t, support, swing] of [[0.25, 'leftFoot', 'rightFoot'], [0.75, 'rightFoot', 'leftFoot']]) {
    const j = rig('walk', t);
    assert.ok(Math.abs(altitude(j[support])) < 1e-6);
    assert.ok(altitude(j[swing]) > 1);
  }
  for (const side of ['left', 'right']) {
    const tip = side + 'Tip';
    assert.ok(altitude(rig('flap', 0.25)[tip]) - altitude(rig('flap', 0.75)[tip]) > 20);
  }
  const p = duckling.pose.make({leftWing: {roll: 10}});
  const limit = duckling.pose.make({leftWing: {roll: 1.3}});
  assert.deepEqual(duckling.solve(p).joints.leftTip, duckling.solve(limit).joints.leftTip);
});

test('Bad parent order, duplicate joints and missing channels fail at definition time', () => {
  const compile = bones => compileSkeleton({bones}, duckling.pose.rest());
  assert.throws(() => compile([{id: 'a', parent: 'b'}]), /parent/);
  assert.throws(() => compile([{id: 'root', parent: 'root'}]), /joint/);
  assert.throws(() => compile([{id: 'a', parent: 'root', channel: 'missing'}]), /channel/);
});

function playground() {
  const scene = createPlayground({random: () => 0.6});
  scene.resize(1280, 720, 1, 120, 600);
  return scene;
}

test('Rest, wake, chase and stop work without a DOM', () => {
  const scene = playground(), other = playground();
  const seen = new Set();
  for (let frame = 0; frame < 65 * 60; frame++) {
    if (frame === 55 * 60) scene.move(1100, 350, 55000, 1);
    scene.advance(1 / 60);
    seen.add(scene.cat.clip);
    if (frame % 8 === 0) finite(siamese.solve(scene.pose).joints);
  }
  for (const clip of ['sit', 'wash', 'knead', 'lieDown', 'sleep', 'wake', 'walk', 'run']) {
    assert.ok(seen.has(clip), clip);
  }
  assert.ok(scene.cat.x > 1000 && scene.cat.x < 1100);
  assert.equal(scene.cat.speed, 0);
  assert.equal(other.world.simTime, 0);
  assert.equal(other.cat.x, 640);
});

test('Petting and ball drag, release and collision stay within the playground', () => {
  const scene = playground();
  const {cat, world} = scene;
  for (let i = 0; i < 28; i++) {
    scene.move(cat.x + Math.sin(i / 3) * 10, cat.y - 32, i * 16, 1);
    scene.advance(0.016);
  }
  assert.equal(cat.clip, 'pet');
  const ball = world.toy;
  assert.equal(scene.press(ball.x, ball.y, 1000, 1), true);
  scene.move(1190, 370, 1060, 1);
  scene.release(1065, 1);
  assert.equal(world.dragId, null);
  assert.ok(ball.vx > 0 && ball.vx <= 1280);
  scene.advance(0.016);
  assert.ok(ball.vx < 0);
  for (let i = 0; i < 500; i++) scene.advance(0.016);
  assert.equal(cat.mode, 'tennis');
  assert.ok(ball.x > 0 && ball.x < world.width);
  finite(siamese.solve(scene.pose).joints);
});

test('Coats share all cat animation data and retain the running player and ball', () => {
  const scene = playground();
  scene.move(1040, 320, 100, 1);
  for (let i = 0; i < 29; i++) scene.advance(1 / 60);
  const actor = scene.actor, pose = scene.pose, ball = scene.world.toy;
  assert.equal(actor.clip, 'run');
  for (const pet of animals.filter(a => a.species === '猫')) {
    scene.switchAnimal(pet);
    assert.equal(scene.animal.clips, siamese.clips);
    assert.equal(scene.animal.skeleton, siamese.skeleton);
    assert.equal(scene.actor, actor);
    assert.equal(scene.pose, pose);
  }
  scene.switchAnimal(animals.find(a => a.id === 'duckling'));
  assert.notEqual(scene.actor, actor);
  assert.equal(scene.actor.x, actor.x);
  assert.equal(scene.actor.y, actor.y);
  assert.equal(scene.world.toy, ball);
  assert.equal(scene.actor.mode, 'follow');
  assert.ok(scene.pose.leftWing && !scene.pose.earL);
});

test('Each catalog action plays on its own animal, including duck jumps and tennis hits', () => {
  const scene = playground();
  for (const animal of animals) {
    scene.switchAnimal(animal);
    for (const [mode, , thumbnail] of animal.actions) {
      assert.ok(animal.clips[thumbnail]);
      scene.selectMode(mode);
      for (let frame = 0; frame < 95; frame++) {
        scene.advance(1 / 60);
        if (frame % 10 === 0) finite(animal.solve(scene.pose).joints);
      }
    }
  }
  scene.selectMode('jump');
  for (let i = 0; i < 33; i++) scene.advance(1 / 60);
  assert.ok(scene.pose.root.y > 30);
  for (let i = 0; i < 60; i++) scene.advance(1 / 60);
  assert.equal(scene.actor.mode, 'follow');
  scene.move(150, 400, 2000, 1);
  for (let i = 0; i < 360; i++) scene.advance(1 / 60);
  assert.ok(Math.hypot(scene.actor.x - 150, scene.actor.y - 414) < 65);
  scene.selectMode('tennis');
  Object.assign(scene.actor, {yaw: 0, turnRate: 0, speed: 0});
  Object.assign(scene.world.toy, {x: scene.actor.x, y: scene.actor.y + 15, vx: 0, vy: 0});
  for (let i = 0; i < 20; i++) scene.advance(1 / 60);
  assert.equal(scene.actor.clip, 'peck');
  assert.ok(scene.world.toy.vy > 100);
});

test('Duck sprint has a long push, two aerial phases and symmetric wing beats', () => {
  const {walk, jog, run} = duckling.clips;
  assert.ok(run.stride > jog.stride && jog.stride > walk.stride);
  const altitude = point => dot3(point, CAM_AXES.up);
  const phases = Array.from({length: 100}, (_, i) => duckling.sample('run', i / 100));
  for (const side of ['left', 'right']) {
    const feet = phases.map(p => p[side + 'Foot']);
    assert.ok(Math.max(...feet.map(f => f.z)) > 17);
    assert.ok(Math.min(...feet.map(f => f.z)) < -17);
    const heights = phases.map(p => altitude(duckling.solve(p).joints[side + 'Tip']));
    assert.ok(Math.max(...heights) - Math.min(...heights) > 30);
  }
  for (const q of [0.41, 0.91]) {
    const p = duckling.sample('run', q);
    assert.ok(p.leftFoot.y > 2 && p.rightFoot.y > 2);
  }
  for (const p of phases) assert.equal(p.leftWing.roll, -p.rightWing.roll);
});

function duckScene() {
  const scene = playground();
  scene.switchAnimal(animals.find(a => a.id === 'duckling'));
  return scene;
}

test('Duck accelerates through three gaits, flies across the field and lands', () => {
  for (const mode of ['follow', 'run', 'fly']) {
    const scene = duckScene();
    const x = scene.actor.x;
    scene.selectMode(mode);
    if (mode === 'follow') scene.move(1140, 360, 100, 1);
    const seen = new Set();
    let altitude = 0;
    for (let i = 0; i < 240; i++) {
      scene.advance(1 / 60);
      const {actor, pose, world} = scene;
      assert.deepEqual(world.bounds(actor.x, actor.y), {x: actor.x, y: actor.y});
      seen.add(actor.clip);
      altitude = Math.max(altitude, pose.root.y);
    }
    if (mode === 'fly') {
      assert.ok(altitude > 35);
      assert.equal(scene.pose.root.y, 0);
    } else {
      for (const gait of ['walk', 'jog', 'run']) assert.ok(seen.has(gait), mode + ' ' + gait);
    }
    assert.ok(scene.actor.x - x > 170);
    assert.equal(scene.actor.mode, 'follow');
    assert.equal(scene.actor.speed, 0);
  }
});

test('Duck pursues a moving ball, flies in and strikes once on landing', () => {
  const scene = duckScene();
  const {actor, world} = scene;
  scene.selectMode('tennis');
  Object.assign(world.toy, {x: 988, y: actor.y - 17, vx: 47, vy: 19});
  const seen = new Set();
  let hits = 0, airborne = false;
  for (let i = 0; i < 160; i++) {
    scene.advance(1 / 60);
    seen.add(actor.clip);
    if (scene.pose.root.y > 20) airborne = true;
    if (world.ripple?.t === world.simTime) {
      hits++;
      assert.ok(airborne);
      assert.equal(actor.clip, 'fly');
      assert.equal(scene.pose.root.y, 0);
      assert.ok(world.toy.vx > 450);
    }
    if (airborne && actor.clip !== 'fly') break;
  }
  assert.ok(seen.has('run') && seen.has('fly'));
  assert.equal(hits, 1);
  assert.equal(actor.mode, 'tennis');
});

test('Grabbing the ball interrupts a duck interception without an impact', () => {
  const scene = duckScene();
  const {actor, world} = scene;
  scene.selectMode('tennis');
  Object.assign(world.toy, {x: actor.x + 155, y: actor.y - 17, vx: 0, vy: 0});
  actor.yaw = Math.PI / 2;
  for (let i = 0; i < 32; i++) scene.advance(1 / 60);
  assert.equal(actor.clip, 'fly');
  assert.ok(scene.press(world.toy.x, world.toy.y, 540, 1));
  for (let i = 0; i < 110; i++) scene.advance(1 / 60);
  assert.equal(world.ripple, null);
  assert.equal(world.toy.vx, 0);
  assert.equal(world.toy.vy, 0);
  assert.equal(scene.pose.root.y, 0);
});
