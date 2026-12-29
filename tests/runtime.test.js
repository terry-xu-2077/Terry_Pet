import test from 'node:test';
import assert from 'node:assert/strict';
import {siamese, cats} from '../src/animals/cat/index.js';
import {desktopTypingPose} from '../src/desktop/typing.js';
import {frog} from '../src/animals/frog/index.js';
import {tongueTip} from '../src/animals/frog/tongue.js';
import {strikePhase, pouncePhase, grabTime, pickupDuration} from '../src/toys/ball.js';
import {yarnCarryWeight, yarnInMouth} from '../src/toys/yarn-play.js';
import {animals} from '../src/animals/catalog.js';
import {duckling, ducks} from '../src/animals/duckling/index.js';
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

for (const [animal, expected] of [...cats.map(a => [a, 5520]), ...ducks.map(a => [a, 4976]), [frog, 5152]]) {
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

test('Ducks sit and sleep with the same level body and tucked feet', () => {
  for (const animal of ducks) {
    for (const phase of [0, 0.25, 0.55, 0.8]) {
      const sitting = animal.sample('sit', phase);
      const sleeping = animal.sample('sleep', phase);
      for (const joint of Object.keys(sitting).filter(key => !['head','face','fx'].includes(key))) {
        assert.deepEqual(sitting[joint], sleeping[joint]);
      }
      assert.equal(sitting.body.roll, 0);
      assert.equal(sitting.body.pitch, 0);
      assert.equal(sitting.feet.tucked, 1);
      assert.ok(sitting.leftFoot.y < 2 && sitting.rightFoot.y < 2);
      assert.ok(sitting.leftFoot.z > sitting.body.z && sitting.rightFoot.z > sitting.body.z);
      assert.ok(sitting.leftFoot.z - sitting.body.z <= 5 && sitting.rightFoot.z - sitting.body.z <= 5);
      assert.equal(sleeping.face.blink, 1);
      assert.notEqual(sleeping.head.roll, sitting.head.roll);
      assert.equal(sitting.fx.zzz, 0);
      assert.equal(sleeping.fx.zzz, 1);
      assert.equal(sleeping.fx.phase, phase);
    }
  }
});

test('The duck quack clip emits the same kind of visual call cue as the cat meow clip', () => {
  assert.ok(siamese.sample('meow', 0.42).fx.meow > 0.5);
  for (const animal of ducks) {
    assert.equal(animal.sample('quack', 0).fx.quack, 0);
    assert.ok(animal.sample('quack', 0.28).fx.quack > 0.8);
    assert.equal(animal.sample('quack', 1).fx.quack, 0);
  }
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
    if (frame === 55 * 60) scene.press(1100, 350, 55000, 1);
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

test('A cat finishes rolls on the ground in both directions and does not roll at rest', () => {
  const scene = playground();
  const y = scene.actor.y;
  const x = scene.actor.x;
  scene.actor.yaw = Math.PI / 2;
  scene.selectMode('rollForward');
  for (let i = 0; i < 47; i++) scene.advance(1 / 60);
  assert.ok(scene.actor.x > x + 110 && Math.abs(scene.actor.y - y) < 0.1);
  assert.notEqual(scene.actor.clip, 'rollForward');
  scene.selectMode('roll');
  for (let i = 0; i < 47; i++) scene.advance(1 / 60);
  assert.ok(Math.abs(scene.actor.x - x) < 1);
  scene.world.allowIdleBallPlay = false;
  for (let i = 0; i < 1200; i++) {
    scene.advance(1 / 60);
    assert.ok(!['roll','rollForward'].includes(scene.actor.clip));
  }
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
  scene.switchAnimal(animals.find(a => a.id === 'duckling'));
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

function seeded(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('Cat breed personalities drive idle meow, stretch, autonomous ball play and fatigue return', () => {
  const catBreeds = animals.filter(a => a.species === '猫');
  assert.equal(catBreeds.length, 9);
  for (const pet of catBreeds) {
    assert.ok(pet.personality && typeof pet.personality.label === 'string', pet.id);
    assert.ok(pet.personality.ballThreshold > 0 && pet.personality.ballThreshold < 1, pet.id);
  }

  function simulate(id, seconds = 180) {
    const scene = createPlayground({random: seeded(42)});
    scene.resize(1280, 720, 1, 120, 600);
    scene.switchAnimal(animals.find(a => a.id === id));
    let meows = 0, stretches = 0, playFrames = 0, returned = 0;
    let prevClip = '', wasReturning = false, wasMeowing = false;
    for (let f = 0; f < seconds * 60; f++) {
      scene.advance(1 / 60);
      const {cat} = scene;
      const meowing = cat.meowTime >= 0;
      if (meowing && !wasMeowing) meows++;
      if (cat.clip === 'stretch' && prevClip !== 'stretch') stretches++;
      if (cat.autoPlay) playFrames++;
      if (wasReturning && !cat.returning && !cat.autoPlay) returned++;
      wasReturning = cat.returning;
      wasMeowing = meowing;
      prevClip = cat.clip;
    }
    return {meows, stretches, playFrames, returned};
  }

  const tuxedo = simulate('tuxedo');
  const british = simulate('british');
  const siameseStats = simulate('siamese');

  assert.ok(tuxedo.meows > 0 && tuxedo.stretches > 0 && tuxedo.playFrames > 0, 'tuxedo idle variety');
  assert.ok(tuxedo.returned > 0, 'tuxedo tires of ball and returns to idle');
  assert.ok(tuxedo.playFrames > british.playFrames, 'tuxedo plays ball more than british');
  assert.ok(siameseStats.meows > british.meows, 'siamese meows more than british');

  // Post-wake stretch must be the highest-probability action for every cat breed.
  for (const pet of catBreeds) {
    let stretches = 0, others = 0;
    for (let trial = 0; trial < 30; trial++) {
      const scene = createPlayground({random: seeded(100 + trial * 17)});
      scene.resize(1280, 720, 1, 120, 600);
      scene.switchAnimal(pet);
      scene.selectMode('sleep');
      for (let i = 0; i < 180; i++) scene.advance(1 / 60);
      scene.selectMode('follow'); // wakes up
      let firstAct = null;
      for (let i = 0; i < 300 && !firstAct; i++) {
        scene.advance(1 / 60);
        if (scene.cat.clip === 'stretch') firstAct = 'stretch';
        else if (scene.cat.meowTime >= 0) firstAct = 'meow';
        else if (scene.cat.autoPlay) firstAct = 'ball';
      }
      if (firstAct === 'stretch') stretches++;
      else others++;
    }
    assert.ok(stretches > others, pet.id + ' stretches most after waking (' + stretches + '/30)');
  }

  // Head-only meow overlays cleanly onto sit, stretch and walk without breaking body posture.
  for (const mode of ['sit', 'stretch']) {
    const scene = createPlayground({random: seeded(7)});
    scene.resize(1280, 720, 1, 120, 600);
    scene.selectMode(mode);
    for (let i = 0; i < 20; i++) scene.advance(1 / 60);
    scene.selectMode('meow');
    for (let i = 0; i < 25; i++) scene.advance(1 / 60);
    assert.equal(scene.cat.clip, mode);
    assert.ok(scene.pose.mouth.open > 0.5 && scene.pose.fx.meow > 0.5);
  }
});

test('Mouse can grab and lift cat and duckling with inertial limb/tail swing and vocalization', () => {
  for (const id of ['siamese', 'duckling']) {
    const scene = createPlayground({random: seeded(99)});
    scene.resize(1280, 720, 1, 120, 600);
    scene.switchAnimal(animals.find(a => a.id === id));
    const {actor} = scene;
    const bx = actor.x, by = actor.y - 32;
    assert.equal(scene.canGrabPet(bx, by), true, id + ' grab zone');
    assert.equal(scene.press(bx, by, 100, 1), true, id + ' press grabs');
    assert.equal(actor.grabbed, true);
    for (let i = 1; i <= 15; i++) {
      scene.move(bx + i * 14, by - 20, 100 + i * 16, 1);
      scene.advance(1 / 60);
    }
    assert.ok(actor.lift > 20, id + ' lifted into air');
    assert.ok(actor.yaw > 0.4, id + ' turns toward rightward drag direction');
    assert.ok(Math.abs(actor.swingX) > 0.05, id + ' inertial limb swing');
    if (id === 'siamese') {
      assert.ok(Math.abs(actor.tailSwingX) > 0.05, 'cat inertial tail swing');
      assert.ok(scene.pose.legBL.y < -5 && scene.pose.legFL.y < -3, 'cat limbs dangle');
      scene.selectMode('meow');
      for (let i = 0; i < 20; i++) scene.advance(1 / 60);
      assert.ok(actor.grabbed && scene.pose.mouth.open > 0.5 && scene.pose.fx.meow > 0.5, 'cat meows while grabbed');
    } else {
      assert.ok(scene.pose.leftFoot.y >= 0, 'duck feet stay tucked rather than drooping');
      assert.ok(actor.flapSpeed > 20, 'duck wing flap speeds up with mouse drag velocity');
      scene.selectMode('quack');
      for (let i = 0; i < 20; i++) scene.advance(1 / 60);
      assert.ok(actor.grabbed && scene.pose.face.open > 0.3 && scene.pose.fx.quack > 0.5, 'duck quacks while grabbed');
    }
    // Drag one more step right before release to verify inertial horizontal glide during fall
    const rx = actor.x + 120;
    scene.move(rx, by - 20, 480, 1);
    scene.advance(1 / 60);
    const dropX = actor.x;
    const flapBefore = actor.flapPhase || 0;
    scene.release(500, 1);
    assert.equal(actor.grabbed, false);
    for (let i = 0; i < 60; i++) scene.advance(1 / 60);
    assert.equal(actor.lift, 0, id + ' lands softly on ground');
    assert.ok(actor.x > dropX + 10, id + ' glides forward with inertia while falling');
    if (id === 'duckling') assert.ok(actor.flapPhase > flapBefore + 1, 'duck keeps flapping while falling');
  }
});

test('Duckling performs autonomous quack, idle emotes, ball play and returns when bored', () => {
  const scene = createPlayground({random: seeded(77)});
  scene.resize(1280, 720, 1, 120, 600);
  scene.switchAnimal(animals.find(a => a.id === 'duckling'));
  let quacks = 0, emotes = 0, playFrames = 0, returned = 0;
  let wasQuacking = false, wasReturning = false;
  for (let f = 0; f < 180 * 60; f++) {
    scene.advance(1 / 60);
    const {actor} = scene;
    const quacking = actor.quackTime >= 0;
    if (quacking && !wasQuacking) quacks++;
    if (actor.autoEmoteTimer > 0) emotes++;
    if (actor.autoPlay) playFrames++;
    if (wasReturning && !actor.returning && !actor.autoPlay) returned++;
    wasQuacking = quacking;
    wasReturning = actor.returning;
  }
  assert.ok(quacks > 0, 'duckling random quacks');
  assert.ok(emotes > 0, 'duckling random idle emotes');
  assert.ok(playFrames > 0, 'duckling autonomous ball play');
  assert.ok(returned > 0, 'duckling returns to idle below ball-interest threshold');
});

test('Frog crawls on diagonal pairs at close range, then hops at medium range', () => {
  const world = {scale:1.5, speedFactor:0.75, simTime:0, managedBallInterest:true,
    pointer:{x:0, y:82 * 1.5}, bounds:(x,y) => ({x,y})};
  const b = frog.createBehavior(frog, world);
  const swings = new Set();
  let previous;
  for (let i = 0; i < 55; i++) {
    b.update(1/60);
    const p = b.evaluate();
    assert.equal(b.actor.clip, 'walk');
    assert.equal(p.root.y, 0);
    for (const foot of frog.feet) {
      if (p[foot].y > 2) swings.add(foot);
      if (i > 7 && p[foot].y === 0 && previous[foot].y === 0) {
        assert.ok(Math.abs(previous[foot].z - p[foot].z - b.actor.speed/60/world.scale) < 1e-6);
      }
    }
    assert.ok(p.leftHand.y === 0 || p.rightHand.y === 0);
    assert.ok(p.leftFoot.y === 0 || p.rightFoot.y === 0);
    previous = p;
  }
  assert.equal(swings.size, 4);
  for (let i = 0; i < 30; i++) b.update(1/60);
  assert.equal(b.actor.speed, 0);
  world.pointer.y = b.actor.y + 110 * world.scale;
  b.update(1/60);
  assert.equal(b.actor.clip, 'jog');
});

test('Frog tongue snaps out and retracts quickly without moving the contact frame', () => {
  for (const [name, impact, before, after] of [['tap', strikePhase, 0.12, 0.15], ['pounce', pouncePhase, 0.055, 0.07]]) {
    assert.equal(frog.sample(name, impact - before).tongue.extend, 0);
    assert.equal(frog.sample(name, impact).tongue.extend, 1);
    assert.equal(frog.sample(name, impact + after).tongue.extend, 0);
  }
  assert.equal(frog.sample('pickup', 0.22 / pickupDuration).tongue.extend, 0);
  assert.equal(frog.sample('pickup', grabTime / pickupDuration).tongue.extend, 1);
});

test('Frog strikes on tongue contact and reels a fetched ball to the mouth', () => {
  for (const mode of ['solo', 'tennis', 'fetch']) {
    const scene = createPlayground({random:() => 0.42});
    scene.resize(1200, 800, 1.4, 100, 700);
    scene.switchAnimal(animals.find(a => a.id === 'frog'));
    const {actor, world} = scene;
    const {toy, scale} = world;
    actor.yaw = Math.PI/2;
    Object.assign(toy, {x:actor.x + 220*scale, y:actor.y});
    if (mode === 'tennis') scene.selectMode(mode);
    else scene.requestBallPlay(mode);
    const bodyScale = scale * frog.bodyScale;
    let windingUp = false, contact = false, reeling = false, done = false;
    for (let i = 0; i < 210 && !done; i++) {
      scene.advance(1/60);
      const p = scene.pose, tip = tongueTip(frog.solve(p));
      if (!contact && p.tongue.extend > 0.1 && p.tongue.extend < 0.9) {
        windingUp = true;
        assert.equal(Math.hypot(toy.vx, toy.vy), 0);
      }
      const grip = yarnCarryWeight(scene.play);
      if (!contact && (grip !== null || Math.hypot(toy.vx, toy.vy) > 0)) {
        assert.ok(windingUp && p.tongue.extend > 0.97, mode);
        assert.ok(Math.hypot(tip.x * bodyScale - (toy.x-actor.x), tip.y * bodyScale - (toy.y-actor.y)) < 12 * scale);
        contact = true;
      }
      if (mode === 'fetch' && grip !== null) {
        const mouth = yarnInMouth(frog, p);
        const x = (toy.x-actor.x)/bodyScale * (1-grip) + mouth.x * grip;
        const y = (toy.y-actor.y)/bodyScale * (1-grip) + mouth.y * grip;
        assert.ok(Math.abs(p.tongue.grip - grip) < 1e-6);
        assert.ok(Math.hypot(tip.x-x, tip.y-y) <= 10.01);
        if (grip > 0.1 && grip < 0.9) reeling = true;
        done = scene.play.phase === 'carry' && reeling && grip === 1;
      } else if (contact && p.tongue.extend === 0) done = true;
    }
    assert.ok(contact && done, mode);
  }
});

test('Frog advances in the air, plants on landing and abandons its hop when lifted', () => {
  const world = {scale:1, speedFactor:1, simTime:0, managedBallInterest:true,
    pointer:{x:0, y:156}, bounds:(x,y) => ({x,y})};
  const b = frog.createBehavior(frog, world);
  const step = dt => { world.simTime += dt; b.update(dt); return b.evaluate(); };
  step(0.01);
  assert.equal(b.actor.clip, 'run');
  assert.equal(step(0.05).root.y, 0);
  assert.equal(b.actor.y, 0);
  assert.ok(step(0.14).root.y > 19);
  assert.ok(b.actor.y > 0 && b.actor.y < 114);
  assert.equal(step(0.13).root.y, 0);
  assert.equal(b.actor.y, 114);
  step(0.06);
  assert.equal(b.actor.speed, 0);
  world.pointer.y = 400;
  step(0.02);
  b.grab(30, 60);
  assert.ok(step(0.14).root.y > 20);
  b.drop();
  world.pointer = null;
  for (let i = 0; i < 60; i++) step(1 / 60);
  assert.deepEqual([b.actor.x, b.actor.y, b.actor.lift], [30, 115, 0]);
});

test('Pose.clone deep-copies array channels without mutating the source pose', () => {
  const pose = siamese.pose.rest();
  pose.tail.wave = [1, 2, 3];
  const copy = siamese.pose.clone(pose);
  copy.tail.wave[0] = 99;
  assert.deepEqual(pose.tail.wave, [1, 2, 3]);
});

test('White odd-eyed cat and new frog variants are registered with expected coats', () => {
  const white = animals.find(a => a.id === 'whiteCat');
  const naiwa = animals.find(a => a.id === 'naiwaFrog');
  const orange = animals.find(a => a.id === 'orangeFrog');
  assert.equal(white?.species, '猫');
  assert.equal(naiwa?.species, '青蛙');
  assert.equal(orange?.species, '青蛙');
  assert.equal(white.createSkin().gpuSpec.variant, 8);
  assert.equal(naiwa.createSkin().gpuSpec.variant, 1);
  assert.equal(orange.createSkin().gpuSpec.variant, 2);
});

test('Frog crawls smoothly while curving into turns and bounces softly on landing', () => {
  const world = {scale:1, simTime:0, speedFactor:1, pointer:null, dragId:null,
    toy:{x:0, y:0, vx:0, vy:0}, bounds:(x, y) => ({x, y})};
  const b = frog.createBehavior(frog, world, () => 0.4);
  // Target 45 degrees off heading at close crawl range: frog should begin crawling immediately while turning.
  world.pointer = {x:48, y:48};
  b.update(1 / 60);
  assert.equal(b.actor.clip, 'walk');
  assert.ok(b.actor.speed > 0);
  // Dragging while grabbed turns the frog toward drag direction based on mouse speed.
  b.grab(0, -80);
  const yawBefore = b.actor.yaw;
  for (let i = 1; i <= 8; i++) {
    b.drag(i * 18, -80);
    b.update(1 / 60);
  }
  assert.ok(b.actor.yaw > yawBefore + 0.3, 'frog should turn toward drag direction');
  b.drop();
  let squashed = false;
  const restY = frog.sample('idle', 0).body.y;
  for (let i = 0; i < 60; i++) {
    b.update(1 / 60);
    if (b.actor.lift === 0 && b.evaluate().body.y < restY - 0.8) squashed = true;
  }
  assert.ok(squashed);
});

test('The frog croak clip emits a visual call cue like cat meow and duck quack', () => {
  assert.equal(frog.sample('idle', 0).fx.croak, 0);
  assert.ok(frog.sample('croak', 0.31).fx.croak > 0.8);
});

test('Frog has duck accessory slots, alternating typing hands and a stable roll exit', () => {
  const entry = id => animals.find(a => a.id === id);
  assert.deepEqual(entry('frog').slots, entry('duckling').slots);
  const left = desktopTypingPose(frog, 0, 0.45), right = desktopTypingPose(frog, 0, 1.45);
  assert.ok(left.leftHand.y < left.rightHand.y && right.rightHand.y < right.leftHand.y);
  finite(frog.solve(left).joints);
  const player = createPlayer(frog);
  player.play('roll');
  player.advance(frog.clips.roll.duration);
  player.advance(0.08);
  assert.ok(Math.cos(player.current().root.roll) > 0.999);
});

test('Hamster variants are registered with coats, scurry locomotion, squeak cue, typing and stable roll', () => {
  const golden = animals.find(a => a.id === 'goldenHamster');
  const silver = animals.find(a => a.id === 'silverHamster');
  const grey = animals.find(a => a.id === 'greyHamster');
  assert.equal(golden?.species, '仓鼠');
  assert.equal(silver?.species, '仓鼠');
  assert.equal(grey?.species, '仓鼠');
  assert.equal(golden.createSkin().gpuSpec.kind, 'hamster');
  assert.equal(golden.createSkin().gpuSpec.variant, 0);
  assert.equal(silver.createSkin().gpuSpec.variant, 1);
  assert.equal(grey.createSkin().gpuSpec.variant, 2);
  assert.equal(golden.sample('idle', 0).fx.squeak, 0);
  assert.ok(golden.sample('squeak', 0.34).fx.squeak > 0.8);
  assert.equal(golden.sample('nibble', 0.35).fx.seed, 1);

  const world = {scale:1, simTime:0, speedFactor:1, pointer:{x:0, y:160}, dragId:null,
    toy:{x:0, y:0, vx:0, vy:0}, bounds:(x, y) => ({x, y})};
  const b = golden.createBehavior(golden, world, () => 0.4);
  b.update(1 / 60);
  assert.ok(['walk', 'jog', 'run'].includes(b.actor.clip));
  assert.ok(b.actor.speed > 0);

  const left = desktopTypingPose(golden, 0, 0.45), right = desktopTypingPose(golden, 0, 1.45);
  assert.ok(left.leftHand.y < left.rightHand.y && right.rightHand.y < right.leftHand.y);
  finite(golden.solve(left).joints);
  const player = createPlayer(golden);
  player.play('roll');
  player.advance(golden.clips.roll.duration);
  player.advance(0.08);
  assert.ok(Math.cos(player.current().root.roll) > 0.999);
});
