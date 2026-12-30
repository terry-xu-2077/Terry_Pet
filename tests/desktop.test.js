import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceRunFatigue, ballAimSpreadFactor, ballReactionDelay} from '../src/engine/athletic-traits.js';
import {closestPreset, personalityPresets} from '../src/behavior/presets.js';
import {desktopTraits} from '../src/desktop/traits.js';
import {createDesktopRoutine} from '../src/desktop/routine.js';
import {DESKTOP_BALL_TYPES, randomDesktopBall, readDesktopBall, readPetBehavior, readPetSessionState, readPlayZone, readPlayZoneState, readRoster, setPlayZoneEnabled, writeDesktopBall, writePetBehavior, writePlayZone} from '../src/desktop/profile.js';
import {bounceBallInPlayZone, buildControlPoints, buildPlayZone, clampToPlayZone, hitControlPoint, insertControlPoint, playZoneCenter, pointInPolygon, removeControlPoint, zoneFromControls} from '../src/desktop/play-zone.js';
import {clampPropBoxPosition, defaultPropBoxPosition, hitsPropBox, readPropBoxState, writePropBoxState} from '../src/desktop/prop-box.js';
import {pickDesktopBall} from '../src/desktop/ball-target.js';
import {createPet} from '../src/desktop/pet-instance.js';
import {createDesktopYarnPlay, desktopYarnBounds, desktopYarnOpenEdges, desktopYarnPose, desktopYarnPursuit, moveDesktopYarnAerial} from '../src/desktop/yarn-play.js';
import {createYarnCue, createYarnInterest, visibleYarnCue} from '../src/desktop/yarn-interest.js';
import {desktopTypingPose, wagDesktopTail, withinDesktopTypingRange} from '../src/desktop/typing.js';
import {createDesktopActions, desktopActionSequences} from '../src/desktop/actions.js';
import {createDesktopIdleFacing, createDesktopObservation, isDesktopIdle} from '../src/desktop/observation.js';
import {createPetSocial, petSpacing, socialCuriosity, steerAroundPeers} from '../src/playground/social.js';
import {createDuckPetting} from '../src/playground/duck-petting.js';
import {createFrogPetting} from '../src/playground/frog-petting.js';
import {userFacingYaw} from '../src/playground/pet-grab.js';
import {createScreenToy, screenToyCracks} from '../src/desktop/screen-toy.js';
import {createPetNap, yarnTouchesPet} from '../src/playground/nap.js';
import {chooseInterestPoint} from '../src/playground/curiosity.js';
import {carriedBallScale, createYarnPlay, createYarnPoseLayer, moveYarnPounce, yarnChaseGuide, yarnInMouth, yarnNoticeRadius, yarnPursuit} from '../src/toys/yarn-play.js';
import {animals} from '../src/animals/catalog.js';
import {DEG, dot3, follow, smoothstep, sub3} from '../src/engine/math.js';
import {coversInput, crossesInput, desktopInputZone, routeAroundInput} from '../src/desktop/input-avoidance.js';
import {steer} from '../src/engine/motion.js';
import {createPlayer, createPoseLayer} from '../src/engine/runtime.js';
import {createPlayground} from '../src/playground/scene.js';
import {createBall, dragBall, grabTime, throwBall, updateBall} from '../src/toys/ball.js';
import {BALL_TYPES, getBallSpec} from '../src/lan/balls.js';

test('Legacy pet sizes migrate to one global scale from the first enabled pet', () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let stored = {pets:[{id:'main', size:85}, {id:'duck', size:125}], enabled:['duck', 'main']};
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{getItem:() => JSON.stringify(stored)}});
  try {
    assert.deepEqual(readRoster(), {pets:[{id:'main'}, {id:'duck'}], enabled:['duck','main'], size:125, anticPercent:100, outlinePercent:100});
    stored = {...stored, size:105};
    assert.equal(readRoster().size, 105);
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('Desktop routine alternates between rest and wandering without assigning the ball', () => {
  const routine = createDesktopRoutine(() => 0);
  assert.equal(routine.advance(1), 'rest');
  assert.equal(routine.advance(1), 'wander');
  assert.equal(routine.advance(1, {arrived: true}), 'rest');
  assert.equal(routine.advance(3), 'wander');
  assert.equal(routine.advance(1, {arrived: true}), 'rest');
});

test('Loneliness starts a cursor visit and spent interest ends it', () => {
  const routine = createDesktopRoutine(() => 0);
  assert.notEqual(routine.advance(47), 'mouse');
  assert.equal(routine.advance(1), 'mouse');
  // Default 0.5 clinginess with random()=0 gives a 20s cursor-interest span regardless of proximity.
  assert.equal(routine.advance(19, {nearCursor: true}), 'mouse');
  assert.equal(routine.advance(1.5, {nearCursor: true}), 'rest');
  assert.equal(routine.advance(3), 'wander');
});

test('Clingier personalities get lonely sooner and keep cursor interest longer', () => {
  const aloof = createDesktopRoutine(() => 0.5);
  aloof.setPersonality({clingy: 0.2, lazy: 0.5});
  const clingy = createDesktopRoutine(() => 0.5);
  clingy.setPersonality({clingy: 0.9, lazy: 0.5});
  // Loneliness windows: aloof 45.12s, clingy 26.64s. Interest spans at random()=0.5: 24.5s vs 49s.
  let aloofLone = 0, clingyLone = 0;
  while (aloof.advance(1) !== 'mouse') aloofLone++;
  while (clingy.advance(1) !== 'mouse') clingyLone++;
  assert.ok(clingyLone < aloofLone);
  assert.equal(clingy.advance(30, {nearCursor: true}), 'mouse');
  assert.equal(aloof.advance(30, {nearCursor: true}), 'rest');
});

test('Putting the pet down cancels a cursor visit and starts a fresh alone period', () => {
  const routine = createDesktopRoutine();
  assert.equal(routine.advance(48), 'mouse');
  routine.setDown();
  assert.equal(routine.advance(4.9), 'rest');
  assert.equal(routine.advance(0.2), 'wander');
  assert.notEqual(routine.advance(42), 'mouse');
  assert.equal(routine.advance(1), 'mouse');
});

test('The desktop yarn rolls and bounces on a monitor left of the primary screen', () => {
  const world = {width: 1200, leftX: -1200, topY: 30, bottomY: 700, scale: 1, simTime: 0, dragId: null};
  const ball = Object.assign(createBall(), {x: -1098, y: 300, vx: -200});
  updateBall(ball, world, 0.04);
  assert.equal(ball.x, -1104);
  assert.ok(ball.vx > 0);
  updateBall(ball, world, 0.04);
  assert.ok(ball.x > -1104 && ball.x < 0);
  assert.notEqual(ball.spin, 0);
});

test('Dragging and releasing desktop yarn uses the same recent mouse trail as the game', () => {
  const world = {width: 1200, leftX: -1200, topY: 30, bottomY: 700, scale: 1, ballMargin: 28};
  const ball = Object.assign(createBall(), {x: -800, y: 300});
  dragBall(ball, world, -800, 300, 10);
  dragBall(ball, world, -720, 315, 75);
  throwBall(ball, 80);
  assert.equal(ball.x, -720);
  assert.ok(ball.vx > 1100 && ball.vy > 0);
});

test('Held cats can turn at twice the previous angular speed limit', () => {
  const cat = animals.find(animal => animal.species === '猫');
  const scene = createPlayground();
  scene.resize(1200, 800, 1, 100, 720);
  const behavior = cat.createBehavior(cat, scene.world, () => 0.5);
  behavior.grab(520, 300);
  behavior.drag(650, 300);
  const dt = 1 / 60;
  behavior.update(dt);
  assert.ok(Math.abs(behavior.actor.turnRate - 840 * DEG * follow(9, dt)) < 1e-9);
});

test('Desktop idle actions only cycle through gestures that make sense during rest', () => {
  for (const species of ['猫', '鸭', '青蛙', '仓鼠']) {
    const animal = animals.find(entry => entry.species === species);
    const scheduled = new Set(desktopActionSequences[species].flat());
    const played = new Set();
    const actions = createDesktopActions(() => 0.5);
    for (let i = 0; i < 120; i++) {
      const clip = actions.advance(15, animal, true);
      if (clip && clip !== 'follow') played.add(clip);
    }
    assert.deepEqual(played, scheduled);
    for (const contextual of ['pawLeft', 'pawRight', 'pawBoth', 'peck', 'pounce', 'fly', 'spinFall', 'eat', 'gather', 'nibble', 'drink', 'swim', 'roll', 'rollForward']) {
      assert.ok(!played.has(contextual), contextual);
    }
    for (const clip of scheduled) {
      const scene = createPlayground();
      scene.resize(1200, 800, 1, 100, 720);
      const behavior = animal.createBehavior(animal, scene.world, () => 0.5);
      Object.assign(behavior.actor, {x: 600, y: 400});
      if (behavior.playAction) behavior.playAction(clip);
      else behavior.selectMode(clip);
      for (let i = 0; i < 180 && behavior.actor.clip !== clip; i++) behavior.update(1 / 60);
      assert.equal(behavior.actor.clip, clip, `${species} can perform ${clip}`);
    }
  }
});

test('Yarn interest gains on acceleration, fades as the ball slows and holds at half interest', () => {
  const interest = createYarnInterest();
  assert.equal(interest.advance(0.25, 3, 0.25).gained, false);
  assert.ok(interest.value > 0);
  assert.equal(interest.advance(0.5, 270, 0.25).gained, true);
  const gained = interest.value;
  // Below 0.5 the pet stays engaged on a still ball until value drains past threshold * 0.55.
  assert.equal(interest.advance(0.2, 0, 0.25).engaged, true);
  assert.ok(interest.value < gained);
  let last;
  for (let i = 0; i < 50 && !last?.expired; i++) last = interest.advance(0.1, 0, 0.25);
  assert.equal(last.engaged, false);
  assert.ok(interest.value > 0 && interest.value <= 0.25 * 0.55);
  assert.equal(interest.advance(0.01, 0, 0.25).expired, false);

  // At 0.5 or above the pet always stays engaged, even when the ball decelerates.
  interest.advance(0.1, 0, 0.25, 0.5, {seed: true});
  assert.ok(interest.value >= 0.5);
  assert.equal(interest.advance(0.1, 300, 0.25).engaged, true);
  const peak = interest.value;
  assert.equal(interest.advance(0.5, 100, 0.25).engaged, true);
  assert.ok(interest.value < peak);
});

test('Desktop yarn stays in the running range while a pet is actively pursuing and playing', () => {
  const interest = createYarnInterest();
  interest.advance(0.02, 240, 0.3, 0.6, {cue:{id:1, speed:280, striker:null}, playful:0.6});
  const initial = interest.value;
  for (let i = 0; i < 180; i++) {
    const speed = 240 * Math.exp(-0.024 * i);
    interest.advance(1 / 60, speed, 0.3, 0.6, {decay:0.12, approaching:true});
  }
  for (let i = 0; i < 120; i++) interest.advance(1 / 60, 0, 0.3, 0.6, {decay:0.12, playing:true});
  assert.ok(interest.value > 0.40 && interest.value < initial);
});

test('One visible throw engages both pets, and ball position can change which pet continues playing', () => {
  const thrown = createYarnCue();
  const toy = {x: 44, y: 0, vx: 220, vy: 0};
  const pet = {slot: 0, x: 0, y: 0, yaw: Math.PI / 2, scale: 1, play_available: true, ball_drive: 0.5};
  const partner = {...pet, slot: 1, x: 220, yaw: -Math.PI / 2, is_duck: true};
  const observer = {...pet, slot: 2, yaw: -Math.PI / 2};
  thrown.emit(1, toy.vx);
  const cue = thrown.read(1);
  assert.equal(visibleYarnCue(cue, observer, toy, 1, true, observer.slot), null);
  assert.equal(thrown.read(3), null);

  for (const actor of [pet, partner]) {
    const interest = createYarnInterest();
    assert.equal(interest.advance(1 / 60, toy.vx, 0.3, 0.5,
      {cue: visibleYarnCue(cue, actor, toy, 1, true, actor.slot)}).gained, true);
    const seeded = interest.value;
    for (let i = 0; i < 90; i++) {
      interest.advance(1 / 60, toy.vx * (1 - i / 90), 0.3, 0.5, {cue});
    }
    assert.ok(interest.value < seeded, 'The same release never refills interest every frame');
    actor.ball_interest = interest.value;
    actor.want_yarn = actor.keeps_yarn = interest.advance(0, 0, 0.3).engaged;
    assert.ok(actor.want_yarn, 'Interest survives the ball slowing and stopping');
  }

  const play = createYarnPlay(() => 0.5, {interestDriven: true});
  const world = {toy, pets: [pet, partner], land: (x, y) => ({x, y})};
  play.finish(5);
  assert.equal(play.advance(0.02, {...world, invited: 'interested', released: cue.id}).job.slot, pet.slot);
  toy.vx = toy.vy = 0;
  assert.equal(play.advance(0.02, world).job.phase, 'swat');
  assert.equal(play.advance(0.33, world).job.struck, pet.slot);
  Object.assign(toy, {x: 42, vx: 0, vy: 0});
  assert.equal(play.advance(0.59, world).job.slot, pet.slot, 'Nearby ball stays with the same pet');
  assert.equal(play.advance(0.02, world).job.phase, 'swat');
  assert.equal(play.advance(0.33, world).job.struck, pet.slot);
  Object.assign(toy, {x: 178, vx: 0, vy: 0});
  assert.equal(play.advance(0.59, world).job.slot, partner.slot, 'A new ball position draws the other pet in');
  assert.equal(play.advance(0.02, world).job.phase, 'swat');
  assert.equal(play.advance(0.33, world).job.struck, partner.slot);
});

test('Cats and ducks can initiate play with a still ball after idle recovery or a nap', () => {
  const waiting = createYarnInterest(() => 0.99);
  waiting.recoverAfterSleep(0.7);
  assert.equal(waiting.advance(0.01, 0, 0.25, 0.7).engaged, false);

  for (const is_duck of [false, true]) {
    const interest = createYarnInterest(() => 0.4);
    for (let i = 0; i < 65; i++) interest.advance(0.1, 0, 0.25, 0.7, {canRecover:true});
    assert.equal(interest.advance(0, 0, 0.25, 0.7).engaged, false);
    const recovered = interest.advance(4, 0, 0.25, 0.7, {canRecover:true});
    assert.equal(recovered.engaged, true);
    const reserve = interest.value;
    interest.advance(3, 0, 0.25, 0.7, {approaching:true});
    assert.equal(interest.value,reserve);
    interest.recoverAfterSleep(0.7);
    assert.ok(interest.value > 0.6);

    const toy = {x:42,y:0,vx:0,vy:0};
    const pet = {slot:0,x:0,y:0,yaw:Math.PI / 2,scale:1,is_duck,
      ball_drive:0.7,ball_interest:interest.value,want_yarn:true,keeps_yarn:true,play_available:true};
    const play = createYarnPlay(() => 0.4, {interestDriven:true});
    const world = {toy,pets:[pet],invited:'interested',land:(x,y)=>({x,y})};
    assert.equal(play.advance(0.04,world).job.phase,'swat');
    assert.equal(play.advance(0.33,world).launched,true);
  }
});

test('A cat only chooses to bring a stationary ball back when the cursor is nearby', () => {
  const pet = {slot:0,x:0,y:0,yaw:Math.PI / 2,scale:1,
    ball_interest:0.7,want_yarn:true,keeps_yarn:true,play_available:true};
  const phase = cursor => createYarnPlay(() => 0.01, {interestDriven:true})
    .advance(0.04,{toy:{x:40,y:0,vx:0,vy:0},pets:[pet],invited:'interested',cursor,
      land:(x,y)=>({x,y})}).job.phase;
  assert.equal(phase({x:90,y:0}),'lift');
  assert.equal(phase({x:600,y:0}),'swat');
});

test('Desktop typing starts within a 500 logical pixel radius', () => {
  const point = {x:400,y:300};
  assert.equal(withinDesktopTypingRange({x:700,y:700},point,1),true);
  assert.equal(withinDesktopTypingRange({x:701,y:700},point,1),false);
  assert.equal(withinDesktopTypingRange({x:850,y:900},point,1.5),true);
  assert.equal(withinDesktopTypingRange({x:851,y:900},point,1.5),false);
});

test('Carried ball hangs clear of the eyes for cat and duck walking poses', () => {
  const radius = carriedBallScale * 22.8;
  for (const animal of [animals.find(a=>a.species==='猫'), animals.find(a=>a.species==='鸭')]) {
    const cat = animal.species === '猫';
    for (let direction=0; direction<12; direction++) {
      for (let phase=0; phase<8; phase++) {
        const pose=animal.sample('walk',phase/8,direction*30*DEG);
        const rig=animal.solve(pose);
        const ball=yarnInMouth(animal,pose);
        if (ball.behind) continue;
        const eyes=cat ? [-1,1].map(sign=>{
          const {side,up,nose}=rig.faceAxes;
          // Use the material's profile eye placement as the face turns away.
          const sideView=1 - smoothstep(0.08,0.72,Math.abs(nose.z));
          const localX=sign*(8.1+9.5*sideView);
          const localZ=19.7*Math.sqrt(1-(localX/23.4)**2-(1.25/16.4)**2);
          return {x:rig.head.x+(side.x*localX+up.x*1.25+nose.x*localZ)*rig.headSize,
            y:rig.head.y+(side.y*localX+up.y*1.25+nose.y*localZ)*rig.headSize};
        }) : [rig.joints.leftEye,rig.joints.rightEye];
        for(const eye of eyes) assert.ok(Math.hypot(ball.x-eye.x,ball.y-eye.y) > radius+2.5);
      }
    }
  }
});

test('Typing alternates the cat forelegs and drives the duck peck cycle', () => {
  const cat = animals.find(entry => entry.species === '猫');
  const duck = animals.find(entry => entry.species === '鸭');
  const left = desktopTypingPose(cat, 0, 0.42);
  const right = desktopTypingPose(cat, 0, 1.42);
  const raised = desktopTypingPose(cat, 0, 0.24);
  assert.ok(raised.legFL.y > raised.legFR.y + 5);
  assert.ok(desktopTypingPose(cat, 0, 1.24).legFR.y > right.legFR.y + 5);
  assert.ok(left.legFL.z > left.legFR.z + 5);
  assert.ok(right.legFR.z > right.legFL.z + 5);
  assert.ok(raised.chest.y > left.chest.y + 3);
  assert.ok(raised.head.y > left.head.y + 3);
  assert.deepEqual(raised.legBL, left.legBL);
  assert.deepEqual(raised.legBR, right.legBR);
  const beforeSwitch = desktopTypingPose(cat, 0, 1 - 0.00001);
  const afterSwitch = desktopTypingPose(cat, 0, 1 + 0.00001);
  for (const joint of ['legFL', 'legFR', 'chest', 'head']) {
    for (const axis of ['x', 'y', 'z']) {
      assert.ok(Math.abs(beforeSwitch[joint][axis] - afterSwitch[joint][axis]) < 0.001);
    }
  }
  assert.notEqual(desktopTypingPose(duck, 0, 0.01).head.pitch, desktopTypingPose(duck, 0, 0.48).head.pitch);
  const duckTyping = desktopTypingPose(duck, 0, 0.48);
  assert.deepEqual(duckTyping.body, duck.sample('sit', 0).body);
  assert.equal(duckTyping.feet.tucked, 1);
});

test('Typing tail follows elapsed time rather than the key cadence', () => {
  const cat = animals.find(entry => entry.species === '猫');
  assert.deepEqual(desktopTypingPose(cat, 0, 0.24, 2).tail, desktopTypingPose(cat, 0, 12.42, 2).tail);
  assert.deepEqual(cat.solve(desktopTypingPose(cat, 0.6, 0.24, 2)).tail,
    cat.solve(desktopTypingPose(cat, 0.6, 12.42, 2)).tail);
  assert.notDeepEqual(desktopTypingPose(cat, 0, 1, 2).tail, desktopTypingPose(cat, 0, 1, 3).tail);
  const tip = time => cat.solve(desktopTypingPose(cat, 0.6, 1, time)).tail.at(-1);
  const period = 1 / 0.81;
  const a = tip(0.25 * period), b = tip(0.75 * period);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 8);
  const turnsAt = time => {
    const centerline = cat.solve(desktopTypingPose(cat, 0, 1, time)).tail;
    return centerline.slice(2).map((c, i) => {
      const [a, b] = centerline.slice(i, i + 2);
      return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    });
  };
  // The spring-driven tail keeps an S bend as it whips (quarter period ~0.3s peaks the lag).
  const turns = turnsAt(0.3);
  assert.ok(turns.some(turn => turn > 5) && turns.some(turn => turn < -5));
  assert.notDeepEqual(turnsAt(0), turns);
  const start = desktopTypingPose(cat, 0.6, 1, 0).tail;
  const loop = desktopTypingPose(cat, 0.6, 1, period).tail;
  assert.ok(Math.abs(start.side - loop.side) < 1e-6);
});

test('Typing tail stays behind the rump at every heading and ducks wag left and right', () => {
  const cat = animals.find(entry => entry.species === '猫');
  const duck = animals.find(entry => entry.species === '鸭');
  for (let heading = 0; heading < 8; heading++) {
    for (let frame = 0; frame < 12; frame++) {
      const rig = cat.solve(desktopTypingPose(cat, heading * 45 * DEG, 3.24, frame / 12));
      assert.ok(rig.tail.slice(1).every((tip, i) => dot3(sub3(tip, rig.tail[i]), rig.bodyAxes.nose) < 0));
    }
  }
  const right = desktopTypingPose(duck, 0, 0.31, 0.25 / 1.55);
  const left = desktopTypingPose(duck, 0, 0.31, 0.75 / 1.55);
  assert.ok(right.tail.yaw > 0.35 && left.tail.yaw < -0.35);
  const wake = duck.sample('idle', 0);
  wagDesktopTail(duck, wake, 0.25 / 4.6, 1, 4.6);
  assert.ok(wake.tail.yaw > 0.35);
});

test('Desktop pets route around a focused input field or leave it by the nearest edge', () => {
  const zone = desktopInputZone({bounds:{left:310, top:230, right:530, bottom:270}, caret:{x:365,y:250}}, 1);
  const bounds = (x,y) => ({x: Math.min(800, Math.max(20,x)), y: Math.min(580, Math.max(20,y))});
  const from = {x:160,y:250}, to = {x:700,y:250};
  const inside = {x:325,y:250};
  assert.equal(coversInput(inside, zone),true);
  const exit = routeAroundInput(inside,null,zone,bounds,18);
  assert.equal(coversInput(exit,zone),false);
  assert.equal(crossesInput(from,to,zone),true);
  const detour = routeAroundInput(from,to,zone,bounds,18);
  assert.equal(crossesInput(from,detour,zone),false);
  assert.equal(routeAroundInput(from,inside,zone,bounds,18),null);
});

test('Low ball interest keeps a walking pace and high interest opens a run-up into a pounce', () => {
  const motion = {maxTurn:9,walk:110,run:570,accelerate:1350,brake:1850,decelerate:1900,near:60,far:230};
  const speedFor = interest => {
    const pet = {x:0,y:0,yaw:Math.PI/2,speed:0,turnRate:0,following:true};
    for (let i = 0; i < 60; i++) {
      steer(pet, 1 / 60, motion, {heading:pet.yaw,canMove:true,dist:230,stopDist:8,scale:1,speedFactor:0.56,
        pursuit:yarnPursuit(interest),externalMotion:true});
    }
    return pet.speed;
  };
  assert.ok(speedFor(0.28) < 65 && speedFor(0.94) > 300);

  const pet = {slot:0,x:0,y:0,yaw:Math.PI/2,scale:1,play_available:true,want_yarn:true,keeps_yarn:true,running:true,ball_interest:0.97};
  const toy = {x:180,y:0,vx:145,vy:0};
  const controller = createYarnPlay(Math.random, {interestDriven:true});
  const world = {toy,pets:[pet],land:(x,y)=>({x,y}),invited:'group'};
  assert.equal(controller.advance(0.016,world).job.phase,'pounce');
  let impacts=0;
  for(let frame=0;frame<90;frame++){
    const result=controller.advance(1/60,world);
    if (result.launched) impacts++;
    if (result.job?.phase==='pounce') moveYarnPounce(result.job,pet,toy,1,1/60,world.land);
  }
  assert.ok(pet.x > 100);
  assert.equal(impacts,1);
});

test('At 40% desktop yarn pursuit switches from walking to a run', () => {
  const motion = {maxTurn:9,walk:110,run:570,accelerate:1350,brake:1850,decelerate:1900,near:60,far:230};
  const speedFor = interest => {
    const pet = {x:0,y:0,yaw:Math.PI/2,speed:0,turnRate:0,following:true};
    for (let i = 0; i < 60; i++) {
      steer(pet, 1 / 60, motion, {heading:pet.yaw,canMove:true,dist:230,stopDist:8,scale:1,speedFactor:0.56,
        pursuit:desktopYarnPursuit(interest),externalMotion:true});
    }
    return pet.speed;
  };
  assert.ok(speedFor(0.39) < 65);
  assert.ok(speedFor(0.40) > 250);
});

test('Desktop cats pounce and ducks fly at a ball after a run-up, with one contact per leap', () => {
  for (const id of ['siamese', 'duckling']) {
    const animal = animals.find(entry => entry.id === id);
    const pet = {slot:0,x:0,y:0,yaw:Math.PI/2,scale:1,play_available:true,want_yarn:true,keeps_yarn:true,
      aerial_clear:true,running:false,ball_interest:0.62,is_duck:id === 'duckling'};
    const toy = {x:165,y:0,vx:0,vy:0};
    const controller = createDesktopYarnPlay(() => 0.5);
    const world = {toy,pets:[pet],land:(x,y)=>({x,y}),invited:'interested'};
    assert.equal(controller.advance(1 / 60,world).job.phase,'seek');
    pet.running = true;
    assert.equal(controller.advance(1 / 60,world).job.phase,'pounce');

    let height = 0, hits = 0;
    for (let i = 0; i < 84; i++) {
      const result = controller.advance(1 / 60, world);
      if (result.launched) hits++;
      if (result.job?.phase !== 'pounce') continue;
      moveDesktopYarnAerial(animal, result.job, pet, toy, 1, 1 / 60, world.land);
      const pose = desktopYarnPose(animal, animal.sample('idle',0,pet.yaw), result.job, null);
      height = Math.max(height, pet.is_duck ? pose.root.y : pose.legFL.y);
    }
    assert.ok(pet.x > 100);
    assert.ok(height > (pet.is_duck ? 12 : 6), animal.label + ' uses its airborne pose');
    assert.equal(hits, 1);
  }
});

test('An idle pet keeps its facing briefly and eventually settles into a three-quarter pose', () => {
  const actor = {yaw: 2.75};
  const facing = createDesktopIdleFacing(() => 0.5);
  for (let i = 0; i < 280; i++) facing.advance(1 / 60, actor, true);
  assert.equal(actor.yaw, 2.75);
  for (let i = 0; i < 160; i++) facing.advance(1 / 60, actor, true);
  assert.ok(actor.yaw > 0.5 && actor.yaw < 1.1);

  actor.yaw = -2.5;
  for (let i = 0; i < 600; i++) facing.advance(1 / 60, actor, false);
  assert.equal(actor.yaw, -2.5, 'An active pose keeps its own facing');
});

test('Desktop observation turns the gaze without moving the pet and releases it smoothly', () => {
  const actor = {x: 0, y: 0, yaw: 0, mode: 'follow', clip: 'idle', blend: 1, speed: 0, lift: 0};
  assert.equal(isDesktopIdle(actor), true);
  for (const state of [{clip:'sleep'}, {clip:'walk'}, {blend:0.5}, {lift:0.2}, {autoPlay:true}, {meowTime:0}]) {
    assert.equal(isDesktopIdle({...actor, ...state}), false);
  }
  const observation = createDesktopObservation(() => 0.25);
  const display = {left:-500, right:500, top:-500, bottom:500, workLeft:-500, workRight:500, workTop:-500, workBottom:500};
  const watched = observation.advance(0.5, actor, {
    cursor: {x: 130, y: 180, speed: 100}, peers: [], display, scale: 1
  });
  assert.ok(watched.yaw > 0.4 && watched.pitch > 0);
  assert.equal(actor.yaw, 0);
  const released = observation.advance(0.3, actor);
  assert.ok(released.yaw > 0 && released.yaw < watched.yaw);
  assert.ok(released.weight < watched.weight);
});

test('A curious pet approaches a moving peer, greets first and receives one reply', () => {
  const first = createPetSocial(0, () => 0.1);
  const second = createPetSocial(1, () => 1);
  const actor = {x:0,y:0};
  const peer = {slot:1,x:220,y:0,scale:1,moving:true,available:true};
  const idle = {available:true, ready:true, scale:1, curiosity:0.8};
  assert.ok(first.advance(2.5, actor, [peer], idle).target.x > 0);
  actor.x = 108;
  assert.equal(first.advance(0.1, actor, [peer], {...idle, ready:false}).greet, undefined);
  const greeting = first.advance(0.1, actor, [peer], idle);
  assert.equal(greeting.greet, true);
  assert.equal(greeting.greetingTo, 1);
  const invitation = {slot:0,...actor,scale:1,greeting_to:1};
  assert.equal(second.advance(0.1, peer, [invitation], idle).greet, undefined);
  const reply = second.advance(0.8, peer, [invitation], idle);
  assert.equal(reply.greet, true);
  assert.equal(reply.greetingTo, undefined);
  second.advance(1.5, peer, [invitation], idle);
  assert.equal(second.advance(0.2, peer, [invitation], idle).greet, undefined);
  const personality = {playful:0.65,lazy:0.5,talkative:0.55};
  assert.notEqual(socialCuriosity(personality, 'pet-1', 'duckling'), socialCuriosity(personality, 'pet-2', 'duckling'));
  assert.ok(petSpacing(actor, 0, [{...peer, x:actor.x, y:actor.y}], 1, 0.02).x < 0);
  assert.deepEqual(petSpacing(actor, 0, [peer], 1, 0.02), {x:0,y:0});
});

test('Petting starts from the blended pose even if the previous transition is still running', () => {
  for (const [species, action, reaction] of [['猫', 'wash', 'pet'], ['鸭', 'dance', 'sit']]) {
    const player = createPlayer(animals.find(entry => entry.species === species));
    player.play(action, 0.25);
    player.advance(0.1);
    const before = player.current();
    player.play(reaction, 0.3);
    assert.deepEqual(player.current(), before);
    player.advance(0.1);
    assert.notDeepEqual(player.current(), before);
  }
});

test('Pose layers preserve partial motion on interruption and release into the live base pose', () => {
  const cat = animals.find(entry => entry.species === '猫');
  const layer = createPoseLayer();
  const base = cat.pose.rest();
  const pose = layer.apply(cat, base, 0.09, 'look', p => {
    p.head.y += 10;
    return p;
  });
  assert.equal(pose.head.y, base.head.y + 5);
  assert.equal(layer.weight, 0.5);

  const moving = cat.pose.clone(base);
  moving.head.y += 2;
  const interrupted = layer.apply(cat, moving, 0, 'type', p => {
    p.head.y -= 10;
    return p;
  });
  assert.equal(interrupted.head.y, moving.head.y + 5);
  const fading = layer.apply(cat, moving, 0.09, null);
  assert.equal(fading.head.y, moving.head.y + 2.5);
  assert.deepEqual(layer.apply(cat, moving, 0.09, null), moving);
  assert.equal(layer.weight, 0);
});

test('Frog yarn pickup blends in from crawling and preserves tongue contact timing', () => {
  const frog = animals.find(entry => entry.id === 'frog');
  const applyYarn = createYarnPoseLayer();
  const actor = {x:0,y:0};
  const contact = {x:42,y:0};
  const crawl = frog.sample('walk', 0.25);
  const lift = {phase:'lift', elapsed:0};
  const entry = applyYarn(frog, crawl, 0, actor, 1, lift, null, contact);
  assert.deepEqual(entry, crawl);
  const halfway = applyYarn(frog, crawl, 0.09, actor, 1, {...lift, elapsed:0.09}, null, contact);
  assert.ok(halfway.legs.crawl > 0 && halfway.legs.crawl < crawl.legs.crawl);
  const caught = applyYarn(frog, crawl, grabTime - 0.09, actor, 1, {...lift, elapsed:grabTime}, null, contact);
  assert.equal(caught.tongue.extend, 1);
  assert.equal(caught.tongue.x * frog.bodyScale, contact.x);
  const canceled = applyYarn(frog, crawl, 0.09, actor, 1, null, null, contact);
  assert.ok(canceled.tongue.extend > 0 && canceled.tongue.extend < caught.tongue.extend);
});

test('A frog responds to gentle stroking with happy squish, blink and throat puff', () => {
  const petting = createFrogPetting();
  const frog = animals.find(entry => entry.id === 'frog');
  const actor = {x:0, y:0, yaw:0, lift:0};
  assert.equal(petting.advance(0.35, actor, {x:4, y:-26, speed:800}, 1, true), false);
  assert.equal(petting.advance(0.35, actor, {x:4, y:-26, speed:110}, 1, true), true);
  const pose = frog.sample('idle', 0);
  const restY = pose.body.y;
  petting.apply(pose, 0.25);
  assert.ok(pose.body.y < restY - 1.2);
  assert.ok(pose.face.blink > 0.7 && pose.face.puff > 0.2);
});

test('A duck responds to gentle stroking over its head and ignores a passing pointer', () => {
  const petting = createDuckPetting();
  const duck = animals.find(entry => entry.species === '鸭');
  const actor = {x:0,y:0,yaw:0,lift:0};
  assert.equal(petting.advance(0.35, actor, {x:3,y:-32,speed:800}, 1, true), false);
  assert.equal(petting.advance(0.35, actor, {x:3,y:-32,speed:100}, 1, true), true);
  const pose = duck.sample('idle', 0);
  const restingPitch = pose.head.pitch;
  petting.apply(pose, 0.24);
  assert.ok(pose.face.blink > 0.8 && pose.head.pitch < restingPitch - 0.15);
  assert.equal(petting.advance(1 / 60, actor, {x:100,y:-32,speed:100}, 1, false), false);
  const fading = duck.sample('idle', 0);
  petting.apply(fading, 0.24);
  assert.ok(fading.head.pitch > pose.head.pitch && fading.head.pitch < restingPitch);
  petting.advance(0.3, actor, {x:100,y:-32,speed:100}, 1, true);
  const released = duck.sample('idle', 0);
  petting.apply(released, 0.24);
  assert.equal(released.head.pitch, restingPitch);
});

test('Duck petting alternates between a nuzzle, wing flutter and quack without turning away', () => {
  const duck = animals.find(entry => entry.species === '鸭');
  const petting = createDuckPetting();
  const actor = {x:0,y:0,yaw:0,lift:0};
  const cursor = {x:0,y:-30,speed:120};
  const cycles = [];
  for (let i = 0; i < 3; i++) {
    assert.equal(petting.advance(0.3, actor, cursor, 1, true), true);
    petting.advance(0.2, actor, cursor, 1, true);
    const pose = duck.sample('sit', 0);
    petting.apply(pose, 0.1);
    cycles.push(pose);
    petting.advance(0.6, actor, {...cursor,x:190}, 1, true);
  }
  assert.ok(cycles[0].face.blink > cycles[1].face.blink);
  assert.ok(cycles[1].leftWing.roll > cycles[0].leftWing.roll);
  assert.ok(cycles[2].fx.quack > 0.4);
  assert.equal(userFacingYaw(actor, cursor, 1), 0);
  assert.equal(userFacingYaw(actor, {...cursor,x:-10}, 1), 0);
  assert.ok(Math.abs(userFacingYaw(actor, {x:400,y:-900}, 1)) < Math.PI / 2);
});

test('A sampled round prop keeps its texture and outlasts lost interest until its assigned lifetime', async () => {
  const texture = Array(6400).fill(255);
  const frames = [];
  const actor = {x:90,y:100,speed:0,yaw:Math.PI / 2};
  const toy = createScreenToy(async (name, input) => {
    if (name === 'find_screen_circle') {
      assert.equal(input.request.maxRadius, 19);
      return {x:180,y:100,radius:15,texture};
    }
    frames.push(input.visual);
    return true;
  }, () => {}, () => 0);
  const options = {allow:true, active:true, time:0, automatic:false, scale:1, duck:true,
    screen:{left:0,top:0,right:600,bottom:500}};
  const step = (dt, allow = true) => {
    options.time += dt;
    return toy.advance(dt, actor, {...options,allow});
  };
  toy.setEnabled(true);
  step(0.01);
  await Promise.resolve();
  assert.ok(step(0.06).target.x > actor.x);
  actor.x = 143;
  assert.equal(step(0.06).job.phase, 'swat');
  step(0.23);
  await Promise.resolve();
  assert.deepEqual(frames[0].texture, texture);
  step(0.12);
  step(0.14);
  await Promise.resolve();
  assert.ok(frames.some(frame => frame?.x > 180 && frame.lift > 0));
  for (let i = 0; i < 170; i++) {
    step(0.05, false);
    await Promise.resolve();
  }
  assert.equal(frames.at(-1).max_health, 5);
  assert.equal(frames.at(-1).health, 4);
  assert.equal(toy.interest, 0);
  for (let i = 0; i < 40; i++) {
    step(0.05, false);
    await Promise.resolve();
  }
  assert.ok(frames.some(frame => frame?.break_progress > 0));
  assert.equal(frames.at(-1), null);
  assert.equal(toy.interest, 0);
});

test('A screen prop bounces at the same work-area floor as yarn above a desktop dock', async () => {
  const frames = [];
  const screen = {left:0,top:0,right:800,bottom:500,workLeft:0,workTop:0,workRight:800,workBottom:430,scale:1};
  const floor = desktopYarnBounds(screen).bottomY;
  const toy = createScreenToy(async (name, args) => {
    if (name === 'find_screen_circle') return {x:200,y:floor-12,radius:13,texture:[]};
    if (args.visual) frames.push(args.visual);
    return true;
  }, () => {}, () => 0.5);
  const actor = {x:200,y:floor-46,yaw:0,speed:0};
  const options = {allow:true,active:true,automatic:false,time:0,scale:1,duck:false,screen};
  toy.setEnabled(true);
  for (let i = 0; i < 24; i++) {
    options.time += 0.04;
    toy.advance(0.04, actor, options);
    await Promise.resolve();
  }
  assert.equal(Math.max(...frames.map(frame => frame.y)), floor);
  assert.ok(frames.at(-1).y < floor - 10);
});

test('A small screen prop breaks from repeated strikes before its lifetime ends', async () => {
  const frames = [];
  const toy = createScreenToy(async (name, input) => {
    if (name === 'find_screen_circle') return {x:156,y:100,radius:9,texture:[]};
    frames.push(input.visual);
    return true;
  }, () => {}, () => 1);
  const actor = {x:120,y:100,speed:0,yaw:Math.PI / 2};
  const options = {allow:true,active:true,automatic:false,time:0,scale:1,duck:false,
    screen:{left:0,top:0,right:800,bottom:500}};
  toy.setEnabled(true);
  toy.advance(0.01, actor, options);
  await Promise.resolve();
  for (let i = 0; i < 155; i++) {
    const visual = frames.at(-1);
    if (visual) actor.x = visual.x - 38;
    options.time += 0.04;
    toy.advance(0.04, actor, options);
    await Promise.resolve();
  }
  assert.ok(frames.some(frame => frame?.max_health === 3 && frame.health === 2));
  assert.ok(frames.some(frame => frame?.health === 1));
  assert.ok(frames.some(frame => frame?.health === 0 && frame.break_progress > 0.1));
  assert.equal(frames.at(-1), null);
  assert.ok(options.time < 10);
});

test('Screen circle toy waits for the toggle and stops scanning once switched off', async () => {
  const calls = [];
  const toy = createScreenToy(async (name) => {
    calls.push(name);
    if (name === 'find_screen_circle') return {x:156,y:100,radius:9,texture:[]};
    return true;
  }, () => {}, () => 0);
  const actor = {x:120,y:100,speed:0,yaw:Math.PI/2};
  const options = {allow:true,active:true,automatic:true,time:0,scale:1,duck:false,
    screen:{left:0,top:0,right:800,bottom:500}};
  toy.advance(0.1, actor, options);
  await Promise.resolve();
  assert.ok(!calls.includes('find_screen_circle'));
  toy.setEnabled(true);
  toy.advance(0.1, actor, options);
  await Promise.resolve();
  assert.ok(calls.includes('find_screen_circle'));
  const count = calls.filter(name => name === 'find_screen_circle').length;
  toy.setEnabled(false);
  options.time += 20;
  toy.advance(0.1, actor, options);
  await Promise.resolve();
  assert.equal(calls.filter(name => name === 'find_screen_circle').length, count);
});

test('A pending screen scan cannot restore a discarded toy after resuming', async () => {
  let finishScan;
  const toy = createScreenToy(() => new Promise(resolve => { finishScan = resolve; }), () => {});
  const actor = {x: 120, y: 100, speed: 0, yaw: Math.PI / 2};
  const options = {allow: true, active: true, automatic: false, time: 0, scale: 1, duck: false,
    screen: {left: 0, top: 0, right: 800, bottom: 500}};
  toy.setEnabled(true);
  toy.advance(0.1, actor, options);
  toy.clear();
  finishScan({x: 156, y: 100, radius: 9});
  await Promise.resolve();
  assert.deepEqual(toy.advance(0.1, actor, options), {});
});

test('Screen props show the first crack at half health or below', () => {
  assert.equal(screenToyCracks(4, 7), 0);
  assert.equal(screenToyCracks(3, 7), 1);
  assert.equal(screenToyCracks(4, 6), 0);
  assert.equal(screenToyCracks(3, 6), 1);
  assert.ok(screenToyCracks(1, 6) > screenToyCracks(3, 6));
});

test('Stroking starts a timed nap and a swept ball contact can wake it', () => {
  const actor = {x:0,y:0,yaw:0,clip:'idle',mode:'follow',lift:0};
  const nap = createPetNap(() => 0);
  const state = {cursor:{x:0,y:-37,speed:80},scale:1,species:'猫',canDoze:true};
  assert.equal(nap.advance(2.15, actor, state).enter, true);
  actor.clip = 'lieDown';
  state.cursor.speed = 0;
  assert.equal(nap.advance(2.4, actor, state).active, true);
  actor.clip = 'sleep';
  assert.equal(nap.advance(4.95, actor, state).active, true);
  assert.equal(nap.advance(0.06, actor, state).wake, true);
  const longer = createPetNap(() => 1);
  assert.equal(longer.advance(29.5, actor, state).active, true);
  assert.equal(longer.advance(29.5, actor, state).active, true);
  assert.equal(longer.advance(0.51, actor, state).wake, true);
  const collision = createPetNap(() => 0.9);
  collision.advance(0.1, actor, state);
  assert.equal(yarnTouchesPet({x:-110,y:8},{x:110,y:8},actor,1), true);
  assert.equal(yarnTouchesPet({x:-110,y:85},{x:110,y:85},actor,1), false);
  assert.equal(collision.advance(0.1, actor, {...state,bumped:true}).wake, true);
});

test('A settled ball can be picked up and dropped, or caught and returned by a partner', () => {
  const ball = {x:140,y:0,vx:0,vy:0};
  const carrier = {slot:0,x:100,y:0,yaw:Math.PI/2,scale:1,play_available:true};
  const receiver = {slot:1,x:330,y:0,yaw:-Math.PI/2,scale:1,play_available:true};
  const world = {toy:ball,pets:[carrier,receiver],cursor:{x:410,y:0},land:(x,y)=>({x,y}),held:false};
  const fetch = createYarnPlay(() => 0.25);
  const advance = (controller, dt, invited) => controller.advance(dt, {...world,invited,owner:0});
  assert.equal(advance(fetch, 0.1, 'fetch').job.phase, 'lift');
  assert.equal(advance(fetch, 0.81).job.phase, 'carry');
  carrier.x = 300;
  assert.equal(advance(fetch, 0.39).job.phase, 'drop');
  assert.equal(ball.x, 349);
  assert.equal(advance(fetch, 0.65).job.phase, 'offer');
  assert.equal(advance(fetch, 1.99).job.phase, 'offer');
  assert.equal(advance(fetch, 0.02).job.phase, 'seek');
  assert.equal(advance(fetch, 0.1).job.phase, 'swat');
  assert.equal(advance(fetch, 0.33).job.phase, 'recover');
  assert.ok(ball.vx > 0);
  advance(fetch, 0.01);
  assert.equal(fetch.advance(0.01, {...world, held:true}).job, undefined);
  carrier.x = 100;
  ball.x = 140;
  ball.vx = ball.vy = 0;
  const pass = createYarnPlay();
  assert.equal(advance(pass, 0.1, 'pass').job.phase, 'swat');
  assert.equal(advance(pass, 0.33).job.slot, 1);
  assert.ok(ball.vx > 150);
  ball.x = 302;
  assert.equal(advance(pass, 0.1).job.phase, 'align');
  assert.equal(advance(pass, 0.1).job.phase, 'swat');
  assert.equal(advance(pass, 0.33).job.slot, 0);
  assert.ok(ball.vx < -150);
  ball.x = 130;
  assert.equal(advance(pass, 0.1).job, undefined);
  for (const animal of animals) {
    const mouth = yarnInMouth(animal, animal.sample('walk', 0.26, 0.6));
    assert.ok(Number.isFinite(mouth.x) && Number.isFinite(mouth.y));
  }
});

test('Ducks seek a stationary cat and will peck at a rolling ball without a partner', () => {
  const duck = createPetSocial(1, () => 0.1);
  const cat = {slot:0, x:195, y:0, scale:1, available:true, moving:false,species:'猫',is_duck:false};
  const actor = {slot:1, x:0, y:0, yaw:Math.PI/2, scale:1, play_available:true, is_duck:true};
  const plan = duck.advance(3, actor, [cat], {
    available:true, ready:true, scale:1, curiosity:0.52, preferCat:true
  });
  assert.equal(plan.approaching, 0);
  assert.ok(plan.target.x > actor.x);
  const toy = {x:60, y:0, vx:120, vy:0};
  const play = createYarnPlay();
  const world = {toy, pets:[actor], invited:'solo', owner:1, cursor:{x:200,y:0}, land:(x,y)=>({x,y})};
  assert.equal(play.advance(0.1, world).job.phase, 'seek');
  actor.x = 20;
  assert.equal(play.advance(0.1, world).job.phase, 'swat');
  assert.equal(play.advance(0.34, world).job.phase, 'recover');
  assert.ok(toy.vx > 0);
});

test('A cat strike attracts a duck to the same yarn ball and hands the next turn to it', () => {
  const cat = {slot:0, x:0, y:0, yaw:Math.PI/2, scale:1, play_available:true, want_yarn:true};
  const duck = {slot:1, x:230, y:0, yaw:-Math.PI/2, scale:1, play_available:true, is_duck:true};
  const toy = {x:40, y:0, vx:0, vy:0};
  const play = createYarnPlay();
  const world = {toy, pets:[cat, duck], owner:0, cursor:{x:200,y:0}, land:(x,y)=>({x,y})};
  assert.equal(play.advance(0.01, {...world, invited:'solo'}).job.phase, 'swat');
  const hit = play.advance(0.33, world);
  assert.equal(hit.job.struck, cat.slot);
  // Like main.js: seeded play engagement plus nearby ball sets want_yarn.
  const interest = createYarnInterest();
  const engaged = interest.advance(0.05, Math.hypot(toy.vx, toy.vy), 0.4, 0.7, {seed: true, playing: true}).engaged;
  const nearby = Math.hypot(toy.x - duck.x, toy.y - duck.y) <= yarnNoticeRadius(0.7);
  duck.want_yarn = engaged && nearby;
  const chase = yarnChaseGuide(duck, toy, duck.slot, duck.scale);
  assert.ok(duck.want_yarn && chase.target);
  assert.equal(chase.face, toy);
  assert.equal(play.advance(0.59, world).job.slot, duck.slot);
  Object.assign(toy, {x:190, y:0, vx:0, vy:0});
  assert.equal(play.advance(0.01, world).job.phase, 'swat');
  assert.equal(play.advance(0.33, world).job.struck, duck.slot);
});

test('Desktop free play keeps going while interest lasts and hands off when it drops', () => {
  const cat = {slot:0, x:0, y:0, yaw:Math.PI/2, scale:1, play_available:true,
    keeps_yarn:true, want_yarn:true, ball_drive:0};
  const duck = {...cat, slot:1, is_duck:true, keeps_yarn:false, want_yarn:false};
  const toy = {x:40, y:0, vx:0, vy:0};
  const play = createYarnPlay(Math.random, {interestDriven:true});
  const world = {toy, pets:[cat, duck], land:(x,y)=>({x,y})};

  assert.equal(play.advance(0.01, {...world, invited:'group'}).job.phase, 'swat');
  for (let i = 0; i < 12; i++) {
    assert.equal(play.advance(0.33, world).job.struck, 0);
    toy.vx = toy.vy = 0;
    assert.equal(play.advance(0.59, world).job.slot, 0);
    assert.equal(play.advance(0.01, world).job.phase, 'swat');
  }

  cat.keeps_yarn = cat.want_yarn = false;
  duck.keeps_yarn = duck.want_yarn = true;
  assert.equal(play.advance(0.33, world).job.struck, 0);
  assert.equal(play.advance(0.59, world).job.slot, 1);
  duck.keeps_yarn = duck.want_yarn = false;
  assert.equal(play.advance(0.01, world).job, undefined);
});

test('Toy-oriented personalities gain interest faster and keep swatting longer', () => {
  const casual = createYarnInterest(), playful = createYarnInterest();
  casual.advance(0.5, 155, 0.4, 0.1);
  playful.advance(0.5, 155, 0.4, 0.9);
  assert.ok(playful.value > casual.value);
  const hits = ball_drive => {
    const play = createYarnPlay();
    const pet = {slot:0, x:0, y:0, yaw:Math.PI/2, scale:1, play_available:true, ball_drive};
    const toy = {x:40, y:0, vx:0, vy:0};
    const world = {toy, pets:[pet], owner:0, land:(x,y)=>({x,y})};
    let result = play.advance(0.01, {...world, invited:'solo'});
    let count = 0;
    while (result.job && count < 15) {
      result = play.advance(0.33, world);
      if (result.launched) count++;
      toy.vx = toy.vy = 0;
      result = play.advance(0.59, world);
      if (result.job) result = play.advance(0.01, world);
    }
    return count;
  };
  assert.equal(hits(0), 4);
  assert.equal(hits(1), 10);
});

test('Curiosity prefers a nearby landmark and avoids returning to it immediately', () => {
  const points = [{x:120,y:150,kind:'window',interest:0.9},{x:-160,y:140,kind:'edge',interest:0.5}];
  const state = {points,bounds:(x,y)=>({x,y}),scale:1,curiosity:0.65,random:()=>0.5};
  const actor = {x:0,y:0,yaw:0};
  const first = chooseInterestPoint(actor,state);
  assert.equal(first.feature.kind,'window');
  assert.equal(chooseInterestPoint(actor,{...state,previous:first}).feature.kind,'edge');
});

test('Desktop presets respect even the smallest personality budget and stay distinct at 10+ points', () => {
  const fields = Object.keys(desktopTraits.fields);
  for (let budget = 6; budget <= 43; budget++) {
    const presets = personalityPresets(fields, budget);
    assert.equal(presets.length, 16);
    for (const {type, points} of presets) {
      assert.match(type, /^[EI][NS][TF][JP]$/);
      assert.ok(!('agility' in points) && !('endurance' in points));
      assert.ok(Object.values(points).every(value => Number.isInteger(value) && value >= 1 && value <= 10));
      assert.equal(Object.values(points).reduce((sum, n) => sum + n, 0), budget);
      const {match, exact} = closestPreset(presets, points);
      assert.ok(exact);
      assert.deepEqual(match.points, points);
      if (budget >= 10) assert.equal(match.type, type);
    }
  }
});

test('Adding curiosity preserves all seven existing point allocations even with a full budget', () => {
  const old = {talkative:0.6, playful:0.4, lazy:0.5, ballDrive:0.5, clingy:1, agility:0.4, endurance:0.6};
  const legacy = desktopTraits.savedBudget({personality:old});
  assert.equal(legacy, 45);
  assert.deepEqual(desktopTraits.normalize(old, legacy), {...old, curiosity:0.5});
  const changed = {...old, talkative:0.2, curiosity:0.9};
  assert.deepEqual(desktopTraits.normalize(changed, legacy), changed);
  assert.equal(socialCuriosity(changed, 'pet-1', 'siamese'), 0.9);
  assert.equal(socialCuriosity({...changed, curiosity:0.1}, 'pet-1', 'siamese'), 0.1);
});

test('New desktop pets start at 32 points across the eight sliders', () => {
  const {fields, budget, max, normalize} = desktopTraits;
  assert.equal(budget, 32);
  assert.equal(desktopTraits.savedBudget(null), budget);
  assert.equal(desktopTraits.savedBudget({pointBudget: 20, personality: {}}), budget);
  for (const animal of animals) {
    const preset = normalize(animal.personality ?? {});
    assert.equal(Object.keys(fields).reduce((total, key) => total + Math.round(max * preset[key]), 0), budget);
  }
});

test('Desktop point migration respects the budget and preserves the order of strong traits', () => {
  const profile = desktopTraits.normalize({
    talkative: 0.8, playful: 1, lazy: 0.9, ballDrive: 1, clingy: 0.7, agility: 0.8, endurance: 0.3
  });
  const points = Object.values(profile).map(value => Math.round(value * desktopTraits.max));
  assert.equal(points.reduce((sum, value) => sum + value, 0), desktopTraits.budget);
  assert.ok(profile.playful > profile.endurance);
  assert.deepEqual(desktopTraits.normalize(profile), profile);
});

test('Agility shortens incoming ball reactions and narrows aim error; endurance extends a sprint', () => {
  assert.ok(ballReactionDelay(0.9) < ballReactionDelay(0.2));
  assert.ok(ballAimSpreadFactor(0.9) < ballAimSpreadFactor(0.2));
  const low = {runFatigue: 0, runTired: false};
  const high = {...low};
  advanceRunFatigue(low, 6, true, 0.2);
  advanceRunFatigue(high, 6, true, 0.9);
  assert.equal(low.runTired, true);
  assert.equal(high.runTired, false);
  advanceRunFatigue(low, 4, false, 0.2);
  assert.equal(low.runTired, false);
});

test('Random allocations retain individual strengths and spend exactly the current budget', () => {
  let seed = 1;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const builds = new Set();
  let distinctive = 0;
  for (const budget of [20, 32, 40, 45]) {
    for (let i = 0; i < 300; i++) {
      const points = desktopTraits.randomize(budget, random);
      assert.deepEqual(Object.keys(points), Object.keys(desktopTraits.fields));
      const values = Object.values(points).map(n => n * 10);
      assert.ok(values.every(n => Number.isInteger(n) && n >= 1 && n <= 10));
      assert.equal(values.reduce((sum, n) => sum + n), budget);
      if (budget === 32) {
        builds.add(values.join(','));
        if (Math.max(...values.slice(0, 6)) >= 6) distinctive++;
      }
    }
  }
  assert.ok(builds.size > 240);
  assert.ok(distinctive > 210);
});

test('Global stay-in-place and follow-mouse switches apply to all pets and stay mutually exclusive', () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  map.set('TerryPet.desktop.roster.v1', JSON.stringify({pets:[{id:'main'}, {id:'second'}], enabled:['main', 'second'], size:100}));
  map.set('TerryPet.desktop.profile.v1', JSON.stringify({
    username:'u', petName:'p', animalId:'siamese',
    personality:{talkative:0.2, playful:0.2, lazy:0.2, ballDrive:0.1, curiosity:0.2, clingy:1, agility:0.5, endurance:0.5}
  }));
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value))
  }});
  try {
    const displays = [{left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:720, scale:1}];
    const host = {scanCircle: async () => null, paintCircle: () => false, status: () => {}, releaseCapture: () => {}};
    const petA = createPet(host, 0);
    const petB = createPet(host, 1);
    const baseFrame = {
      ready:true, visible:true, paused:false, displays, cursor_x:300, cursor_y:360,
      typing_active:false, typing_rate:0, music_playing:false, peers:[], yarn_events:[]
    };
    petA.init(baseFrame);
    petB.init(baseFrame);

    // Defaults: stayInPlace off, followMouse on; enabling stayInPlace turns followMouse off globally.
    assert.deepEqual(readPetBehavior(), {stayInPlace:false, followMouse:true});
    const stayMode = writePetBehavior({stayInPlace:true, followMouse:true});
    assert.deepEqual(stayMode, {stayInPlace:true, followMouse:false});
    petA.setBehaviorMode(stayMode);
    petB.setBehaviorMode(stayMode);
    assert.deepEqual(petA.getBehaviorMode(), {stayInPlace:true, followMouse:false});
    assert.deepEqual(petB.getBehaviorMode(), {stayInPlace:true, followMouse:false});

    const startA = {x: petA.actor.x, y: petA.actor.y};
    const startB = {x: petB.actor.x, y: petB.actor.y};
    const frame = {...baseFrame, cursor_x:120, cursor_y:320};
    for (let i = 0; i < 180; i++) {
      petA.update(frame, 1 / 60, false);
      petB.update({...frame, yarn_motion: petA.yarnMotion()}, 1 / 60, false);
    }
    assert.ok(Math.hypot(petA.actor.x - startA.x, petA.actor.y - startA.y) < 1);
    assert.ok(Math.hypot(petB.actor.x - startB.x, petB.actor.y - startB.y) < 1);
    assert.ok(!['walk', 'jog', 'run'].includes(petA.actor.clip));
    assert.ok(!['walk', 'jog', 'run'].includes(petB.actor.clip));

    // With followMouse enabled (and user active so the pet doesn't nap), mouse-follow stops ~1 ball diameter clear of the cursor.
    petA.setBehaviorMode({stayInPlace:false, followMouse:true});
    let settled = null;
    for (let i = 0; i < 6000; i++) {
      const curD = Math.hypot(petA.actor.x - 420, petA.actor.y - 360);
      const activeFrame = {...frame, cursor_x: curD > 160 && i % 60 === 0 ? 424 : 420, cursor_y: 360};
      petA.update(activeFrame, 1 / 60, false);
      const d = Math.hypot(petA.actor.x - 420, petA.actor.y - 360);
      if (d <= 105 && petA.actor.speed < 5) {
        settled = d;
        break;
      }
    }
    assert.ok(settled !== null && settled >= 50 && settled <= 105, 'mouse-follow standoff ' + settled);
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('Desktop ball crosses passable display seams and bounces where pets cannot cross', () => {
  const left = {left:0, top:0, right:1000, bottom:800, workLeft:0, workTop:0, workRight:1000, workBottom:800, scale:1};
  const right = {left:1000, top:200, right:2000, bottom:800, workLeft:1000, workTop:200, workRight:2000, workBottom:800, scale:1};
  const displays = [left, right];

  // Passable seam (y=500 overlaps both displays): ball crosses from left to right.
  const open = desktopYarnOpenEdges(left, displays, 980, 500);
  assert.equal(open?.right, true);
  assert.equal(open?.left, false);
  const ball = {...createBall(), x:975, y:500, vx:400, vy:0};
  const world = {...desktopYarnBounds(left), scale:1, simTime:0, dragId:null, openEdges:open};
  updateBall(ball, world, 0.1);
  assert.ok(ball.x > 1000 && ball.vx > 0);

  // Non-overlapping height (y=100 is above right display's top=200): pets cannot cross, so ball bounces.
  assert.equal(desktopYarnOpenEdges(left, displays, 980, 100), null);
  const blocked = {...createBall(), x:975, y:100, vx:400, vy:0};
  updateBall(blocked, {...desktopYarnBounds(left), scale:1, simTime:0, dragId:null, openEdges:null}, 0.1);
  assert.ok(blocked.x < 1000 && blocked.vx < 0);

  // Single display: no open edges.
  assert.equal(desktopYarnOpenEdges(left, [left], 980, 500), null);
});

test('Desktop toy ball persists all match ball types and falls back safely', () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value))
  }});
  try {
    assert.deepEqual(readDesktopBall(), {ballType:'yarn', colorIdx:0, visible:true});
    for (const ballType of ['yarn', 'soccer', 'tennis', 'baseball', 'bouncy']) {
      writeDesktopBall({ballType, colorIdx:3});
      assert.deepEqual(readDesktopBall(), {ballType, colorIdx:3, visible:true});
    }
    writeDesktopBall({ballType:'unknown', colorIdx:7});
    assert.deepEqual(readDesktopBall(), {ballType:'yarn', colorIdx:2, visible:true});
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('Lasso play zone auto-closes, simplifies, smooths and keeps pets inside once entered', () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key)
  }});
  try {
    // Tiny accidental click is rejected.
    assert.equal(buildPlayZone([{x:10,y:10}, {x:20,y:10}, {x:15,y:20}]), null);
    // Noisy open lasso path auto-closes, simplifies and smooths into a valid polygon.
    const raw = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 1.85;
      raw.push({x: 240 + Math.cos(a) * 140 + (i % 2 ? 3 : -3), y: 300 + Math.sin(a) * 110});
    }
    const controls = buildControlPoints(raw);
    assert.ok(controls && controls.length >= 4 && controls.length <= 14, 'sparse controls: ' + controls?.length);
    const added = insertControlPoint(controls, 240, 160);
    assert.equal(added.length, controls.length + 1);
    const hitIdx = hitControlPoint(242, 161, added, 10);
    assert.ok(hitIdx >= 0);
    const removed = removeControlPoint(added, hitIdx);
    assert.equal(removed.length, controls.length);
    // Never delete below 3 control points.
    assert.equal(removeControlPoint([{x:0,y:0},{x:100,y:0},{x:50,y:100}], 0), null);
    const zone = zoneFromControls(controls);
    assert.ok(zone && zone.length >= 12);
    const center = playZoneCenter(zone);
    assert.equal(pointInPolygon(center.x, center.y, zone), true);
    const clamped = clampToPlayZone(900, 300, zone);
    assert.ok(clamped.x < 400 && Math.abs(clamped.y - 300) < 40);
    // Clamped points on any side must strictly satisfy pointInPolygon (no boundary flicker).
    for (const pt of [{x: 900, y: 300}, {x: 10, y: 300}, {x: 240, y: 10}, {x: 240, y: 650}]) {
      const c = clampToPlayZone(pt.x, pt.y, zone);
      assert.equal(pointInPolygon(c.x, c.y, zone), true);
    }
    // Rolling ball hitting the zone boundary bounces back inside.
    const ball = {...createBall(), x: 500, y: 300, vx: 300, vy: 0};
    assert.equal(bounceBallInPlayZone(ball, zone), true);
    assert.ok(ball.x < 400 && ball.vx < 0 && pointInPolygon(ball.x, ball.y, zone));
    writePlayZone(zone, controls, true);
    assert.deepEqual(readPlayZone(), zone);
    // Toggling enabled off keeps saved controls & polygon without applying containment.
    setPlayZoneEnabled(false);
    assert.equal(readPlayZone(), null);
    assert.deepEqual(readPlayZoneState().controls, controls);
    setPlayZoneEnabled(true);
    assert.deepEqual(readPlayZone(), zone);

    // Pet starting outside the zone runs into it and never leaves.
    const displays = [{left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:720, scale:1}];
    const host = {scanCircle: async () => null, paintCircle: () => false, status: () => {}, releaseCapture: () => {}};
    const pet = createPet(host, 0);
    const frame = {
      ready:true, visible:true, paused:false, displays, cursor_x:1000, cursor_y:300,
      typing_active:false, typing_rate:0, music_playing:false, peers:[], yarn_events:[]
    };
    pet.init(frame);
    assert.equal(pointInPolygon(pet.actor.x, pet.actor.y, zone), false);
    for (let i = 0; i < 420; i++) pet.update(frame, 1 / 60, false);
    assert.equal(pointInPolygon(pet.actor.x, pet.actor.y, zone), true);
    // Even after entering and continuing to update with cursor & typing far outside, pet stays strictly inside.
    for (let i = 0; i < 360; i++) {
      frame.typing_active = i >= 120 && i < 240;
      frame.typing_rate = frame.typing_active ? 4 : 0;
      pet.update(frame, 1 / 60, false);
      assert.equal(pointInPolygon(pet.actor.x, pet.actor.y, zone), true);
    }
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('Cardboard prop box persists corner position, removes/spawns balls, and lets pets walk to ground food', () => {
  const bag = new Map();
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => bag.get(k) ?? null,
      setItem: (k, v) => bag.set(k, String(v)),
      removeItem: k => bag.delete(k)
    }
  });
  try {
    const display = {left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:680, scale:1};
    const defPos = defaultPropBoxPosition(display, 1);
    assert.ok(defPos.x > 1100 && defPos.y > 580);
    assert.equal(hitsPropBox(defPos.x, defPos.y, defPos, 1), true);
    assert.equal(hitsPropBox(100, 100, defPos, 1), false);
    const clamped = clampPropBoxPosition(2000, -50, display, 1);
    assert.ok(clamped.x <= display.workRight && clamped.y >= display.workTop);
    writePropBoxState({x: 200, y: 600, visible: false});
    assert.deepEqual(readPropBoxState(), {x: 200, y: 600, visible: false});

    // Ball visibility persists and removeBall / spawnBall toggle desktop yarn cleanly.
    writeDesktopBall({ballType: 'soccer', colorIdx: 0, visible: false});
    assert.equal(readDesktopBall().visible, false);

    const host = {scanCircle: async () => null, paintCircle: () => false, status: () => {}, releaseCapture: () => {}};
    const pet = createPet(host, 0);
    const frame = {
      ready:true, visible:true, paused:false, displays:[display], cursor_x:400, cursor_y:300,
      typing_active:false, typing_rate:0, music_playing:false, peers:[], yarn_events:[], treat: null
    };
    pet.init(frame);
    assert.equal(pet.yarnMotion().hidden, true);
    assert.equal(pet.yarnMotion().removed, true);

    // Spawning a ball from the cardboard box makes it visible and rolling.
    pet.spawnBall({ballType: 'tennis', colorIdx: 0, visible: true}, defPos);
    const launched = pet.yarnMotion();
    assert.equal(launched.hidden, false);
    assert.equal(launched.removed, false);
    assert.ok(Math.hypot(launched.vx, launched.vy) > 100);

    // Removing the ball hides it again.
    pet.removeBall();
    assert.equal(pet.yarnMotion().hidden, true);

    // Dropping ground food makes the pet walk over, eat it, and gain affinity.
    const beforeAffinity = pet.care.affinity;
    frame.treat = {x: pet.actor.x + 110, y: pet.actor.y, remaining: 1};
    let ate = false;
    for (let i = 0; i < 240; i++) {
      pet.update(frame, 1 / 60, false);
      if (pet.eatingTreat) {
        ate = true;
        assert.equal(pet.actor.mode, 'eat');
      }
    }
    assert.equal(ate, true);
    assert.ok(pet.care.affinity > beforeAffinity);
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('Screen-scanned circle toy can be grabbed and thrown by the user and re-engages pet interest', async () => {
  const frames = [];
  const screen = {left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:680, scale:1};
  const invoke = async (cmd) => {
    if (cmd === 'find_screen_circle') return {x: 180, y: 200, radius: 15, texture_size: 16, texture: 'abc'};
    if (cmd === 'paint_screen_prop') return true;
    return null;
  };
  const toy = createScreenToy(async (cmd, args) => {
    if (cmd === 'paint_screen_prop') frames.push(args.visual);
    return invoke(cmd, args);
  }, () => {}, () => 0.5);
  toy.setEnabled(true, true);
  const actor = {x: 150, y: 200, yaw: Math.PI / 2, speed: 0};
  // Scan & swat so the prop becomes visible on screen.
  toy.advance(0.05, actor, {allow: true, automatic: false, active: true, time: 0.05, scale: 1, duck: false, screen});
  await new Promise(resolve => setTimeout(resolve, 0));
  for (let i = 1; i <= 25; i++) {
    toy.advance(0.02, actor, {allow: true, automatic: false, active: true, time: 0.05 + i * 0.02, scale: 1, duck: false, screen});
  }
  const area = toy.hitArea();
  assert.ok(area && area.rx >= 18);

  // User grabs, drags to the right, and throws the scanned circle toy.
  assert.equal(toy.handlePointer({phase: 'start', x: area.x, y: area.y, now: 1000, time: 1}), true);
  assert.equal(toy.held, true);
  toy.handlePointer({phase: 'move', x: area.x + 20, y: area.y - 4, now: 1030, time: 1.03});
  toy.handlePointer({phase: 'move', x: area.x + 60, y: area.y - 10, now: 1060, time: 1.06});
  const beforeReleaseX = toy.hitArea().x;
  toy.handlePointer({phase: 'release', x: area.x + 60, y: area.y - 10, now: 1060, time: 1.06});
  assert.equal(toy.held, false);
  // Rolling forward after throw moves it further right and wakes pet interest.
  toy.advance(0.1, actor, {allow: true, automatic: false, active: true, time: 1.16, scale: 1, duck: false, screen});
  assert.ok(toy.hitArea().x > beforeReleaseX + 20);
  assert.ok(toy.interest > 0.5);
});

test('Desktop pet remembers its last position, ball position, and resting behavior across restarts', () => {
  const bag = new Map();
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => bag.get(k) ?? null,
      setItem: (k, v) => bag.set(k, String(v)),
      removeItem: k => bag.delete(k)
    }
  });
  try {
    const display = {left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:680, scale:1};
    const host = {scanCircle: async () => null, paintCircle: () => false, status: () => {}, releaseCapture: () => {}};
    const frame = {
      ready:true, visible:true, paused:false, displays:[display], cursor_x:400, cursor_y:300,
      typing_active:false, typing_rate:0, music_playing:false, peers:[], yarn_events:[]
    };
    const pet1 = createPet(host, 0);
    pet1.init(frame);
    pet1.actor.x = 312;
    pet1.actor.y = 524;
    pet1.actor.yaw = 0.75;
    pet1.actor.mode = 'sit';
    const saved = pet1.saveSessionState();
    assert.equal(saved.x, 312);
    assert.equal(saved.y, 524);
    assert.equal(saved.mode, 'sit');
    assert.equal(readPetSessionState('main').x, 312);

    // Relaunching a new pet instance restores the exact saved position, yaw, and sitting mode.
    const pet2 = createPet(host, 0);
    pet2.init(frame);
    assert.equal(Math.round(pet2.actor.x), 312);
    assert.equal(Math.round(pet2.actor.y), 524);
    assert.ok(Math.abs(pet2.actor.yaw - 0.75) < 0.01);
    assert.equal(pet2.actor.mode, 'sit');
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('Ball physics scale upward from yarn baseline with yarn having the highest friction and lowest inertia', () => {
  const yarn = getBallSpec('yarn');
  assert.equal(yarn.dragMul, 1);
  assert.equal(yarn.inertia, 1);
  for (const id of ['soccer', 'tennis', 'bouncy', 'baseball']) {
    const spec = getBallSpec(id);
    assert.ok(spec.dragMul < yarn.dragMul, `${id} dragMul should be lower than yarn`);
    assert.ok(spec.inertia > yarn.inertia, `${id} inertia should be higher than yarn`);
  }
  // Same initial speed rolls farther for baseball than yarn.
  const worldBase = {width: 4000, leftX: 0, topY: 0, bottomY: 1000, scale: 1, dragId: null, simTime: 0};
  const bYarn = {...createBall(), x: 200, y: 500, vx: 400, vy: 0};
  const bBase = {...createBall(), x: 200, y: 500, vx: 400, vy: 0};
  for (let i = 0; i < 60; i++) {
    updateBall(bYarn, {...worldBase, ballDragMul: yarn.dragMul, ballBounce: yarn.bounce}, 1 / 60);
    updateBall(bBase, {...worldBase, ballDragMul: BALL_TYPES.baseball.dragMul, ballBounce: BALL_TYPES.baseball.bounce}, 1 / 60);
  }
  assert.ok(bBase.x > bYarn.x + 50 && bBase.vx > bYarn.vx);
});

test('Multi-ball target locking prioritizes fresh throws, yarn affinity, lock stickiness, and multi-pet spread', () => {
  const actor = {x: 400, y: 400, yaw: 0};
  const traits = {playful: 0.7, agility: 0.5};
  // Equidistant stationary yarn vs soccer -> yarn wins via higher interestMul.
  const yarn = {id: 'primary', x: 520, y: 400, vx: 0, vy: 0, ballType: 'yarn', freshCue: false};
  const soccer = {id: 1, x: 280, y: 400, vx: 0, vy: 0, ballType: 'soccer', freshCue: false};
  const first = pickDesktopBall(actor, [yarn, soccer], {scale: 1, time: 1, traits});
  assert.equal(first.ball.id, 'primary');

  // Lock stickiness keeps primary even if soccer is slightly closer during min lock window.
  const sticky = pickDesktopBall(actor, [yarn, {...soccer, x: 310}], {
    scale: 1, time: 1.5, currentId: first.ball.id, lockedUntil: first.lockedUntil, traits
  });
  assert.equal(sticky.ball.id, 'primary');

  // Freshly thrown soccer ball overrides the lock immediately.
  const thrown = pickDesktopBall(actor, [yarn, {...soccer, vx: 220, freshCue: true}], {
    scale: 1, time: 1.6, currentId: first.ball.id, lockedUntil: first.lockedUntil, traits
  });
  assert.equal(thrown.ball.id, 1);

  // Multi-pet spread: when a peer is already right next to the yarn ball, pet picks the open tennis ball.
  const tennis = {id: 2, x: 290, y: 400, vx: 0, vy: 0, ballType: 'tennis', freshCue: false};
  const peerAtYarn = [{x: 515, y: 400, airborne: false}];
  const spread = pickDesktopBall(actor, [yarn, tennis], {scale: 1, time: 5, peers: peerAtYarn, traits});
  assert.equal(spread.ball.id, 2);

  // Desktop pet locks onto an extra ball when primary is removed, chases it, and produces a strike impulse.
  const bag = new Map();
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => bag.get(k) ?? null,
      setItem: (k, v) => bag.set(k, String(v)),
      removeItem: k => bag.delete(k)
    }
  });
  try {
    writeDesktopBall({ballType: 'yarn', colorIdx: 0, visible: false});
    const display = {left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:680, scale:1};
    const host = {scanCircle: async () => null, paintCircle: () => false, status: () => {}, releaseCapture: () => {}};
    const pet = createPet(host, 0);
    const frame = {
      ready:true, visible:true, paused:false, displays:[display], cursor_x:200, cursor_y:200,
      typing_active:false, typing_rate:0, music_playing:false, peers:[], yarn_events:[],
      extra_balls: []
    };
    pet.init(frame);
    frame.extra_balls = [{
      id: 7, x: pet.actor.x + 85, y: pet.actor.y, vx: 40, vy: 0,
      ballType: 'bouncy', colorIdx: 0, held: false, hidden: false, freshCue: true, cueId: 'extra-1'
    }];
    let hit = null;
    for (let i = 0; i < 180 && !hit; i++) {
      pet.update(frame, 1 / 60, false);
      hit = pet.consumeExtraBallHit();
    }
    assert.equal(pet.lockedBallId, 7);
    assert.ok(hit && hit.id === 7 && Math.hypot(hit.vx, hit.vy) > 100);
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('randomDesktopBall selects valid desktop ball types and bouncy colors', () => {
  const seen = new Set();
  for (let i = 0; i < DESKTOP_BALL_TYPES.length; i++) {
    let calls = 0;
    const spec = randomDesktopBall(() => (calls++ === 0 ? i / DESKTOP_BALL_TYPES.length : 0.6));
    seen.add(spec.ballType);
    assert.equal(spec.visible, true);
    if (spec.ballType === 'bouncy') assert.equal(spec.colorIdx, 3);
    else assert.equal(spec.colorIdx, 0);
  }
  assert.deepEqual([...seen].sort(), [...DESKTOP_BALL_TYPES].sort());
});

test('Direct desktop feeding immediately enters and holds the eat animation even near a moving ball', () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => map.has(k) ? map.get(k) : null,
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: k => map.delete(k)
    }
  });
  try {
    writeDesktopBall({ballType: 'yarn', colorIdx: 0, visible: true});
    const display = {left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:680, scale:1};
    const host = {scanCircle: async () => null, paintCircle: () => false, status: () => {}, releaseCapture: () => {}};
    const pet = createPet(host, 0);
    const frame = {
      ready:true, visible:true, paused:false, displays:[display], cursor_x:200, cursor_y:200,
      typing_active:false, typing_rate:0, music_playing:false, peers:[], yarn_events:[],
      extra_balls: [{
        id: 1, x: 520, y: 500, vx: 180, vy: 0,
        ballType: 'tennis', colorIdx: 0, held: false, hidden: false, freshCue: true, cueId: 'extra-1'
      }],
      treat: null
    };
    pet.init(frame);
    frame.extra_balls[0].x = pet.actor.x + 70;
    frame.extra_balls[0].y = pet.actor.y;
    frame.treat = {x: pet.actor.x + 24, y: pet.actor.y + 10, remaining: 1};
    assert.equal(pet.feed(0.45), true);
    for (let i = 0; i < 60; i++) pet.update(frame, 1 / 60, false);
    assert.equal(pet.actor.mode, 'eat');
    assert.equal(pet.actor.clip, 'eat');
    assert.equal(pet.eatingTreat, true);
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('steerAroundPeers yields to opposite sides on head-on approach and routes around stationary peers', () => {
  const petA = {x: 100, y: 200, speed: 60};
  const petB = {x: 200, y: 200, speed: 60};
  const detourA = steerAroundPeers(petA, 0, {x: 400, y: 200}, [{slot: 1, x: 200, y: 200, scale: 1, moving: true}], 1);
  const detourB = steerAroundPeers(petB, 1, {x: 0, y: 200}, [{slot: 0, x: 100, y: 200, scale: 1, moving: true}], 1);
  // Head-on pets yield to opposite lateral sides (+y vs -y) so they pass smoothly without deadlock.
  assert.ok(detourA.y > 200);
  assert.ok(detourB.y < 200);
  // Stationary peer off-center: moving pet steers toward the open side.
  const openSide = steerAroundPeers(petA, 0, {x: 400, y: 200}, [{slot: 2, x: 180, y: 230, scale: 1, moving: false}], 1);
  assert.ok(openSide.y < 200);
});

test('Desktop duckling sprints 2-3 steps and launches an aerial flying pounce at a box extra ball', () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => map.has(k) ? map.get(k) : null,
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: k => map.delete(k)
    }
  });
  try {
    map.set('TerryPet.desktop.profile.v1', JSON.stringify({animalId: 'duckling', username: 'QA', petName: '小鸭'}));
    writeDesktopBall({ballType: 'yarn', colorIdx: 0, visible: false});
    const display = {left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:680, scale:1};
    const host = {scanCircle: async () => null, paintCircle: () => false, status: () => {}, releaseCapture: () => {}, anticRandom:()=>1};
    const pet = createPet(host, 0);
    const frame = {
      ready:true, visible:true, paused:false, displays:[display], cursor_x:200, cursor_y:200,
      typing_active:false, typing_rate:0, music_playing:false, peers:[], yarn_events:[],
      extra_balls: []
    };
    pet.init(frame);
    assert.equal(pet.petPoint().is_duck, true);
    pet.actor.x = 300;
    pet.actor.y = 420;
    pet.actor.yaw = Math.PI / 2;
    frame.extra_balls = [{
      id: 9, x: 560, y: 420, vx: 30, vy: 0,
      ballType: 'soccer', colorIdx: 0, held: false, hidden: false, freshCue: true, cueId: 'extra-9'
    }];
    let pounced = false;
    let hit = null;
    for (let i = 0; i < 240; i++) {
      pet.update(frame, 1 / 60, false);
      if (pet.aerialPouncing) pounced = true;
      hit = hit || pet.consumeExtraBallHit();
      if (pounced && hit) break;
    }
    assert.equal(pounced, true);
    assert.ok(hit && hit.id === 9 && Math.hypot(hit.vx, hit.vy) > 150);
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('Frog pauses briefly between normal hops, chains hops without delay when chasing a ball, and never double-blinks', () => {
  const frog = animals.find(a => a.id === 'frog');
  const world = {
    scale: 1, speedFactor: 1, simTime: 0, dragId: null, managedBallInterest: true,
    pointer: {x: 420, y: 0}, toy: {x: 420, y: 0, vx: 0, vy: 0},
    bounds: (x, y) => ({x, y})
  };
  const beh = frog.createBehavior(frog, world, () => 0.25);
  beh.actor.x = 0; beh.actor.y = 0; beh.actor.yaw = Math.PI / 2;
  // Normal travel: after first hop lands, frog should briefly settle in idle before next hop.
  let sawHop = false, sawIdlePause = false;
  for (let i = 0; i < 90; i++) {
    world.simTime += 1 / 60;
    beh.update(1 / 60);
    if (beh.actor.clip === 'run' || beh.actor.clip === 'jog') sawHop = true;
    else if (sawHop && beh.actor.clip === 'idle') { sawIdlePause = true; break; }
  }
  assert.equal(sawHop, true);
  assert.equal(sawIdlePause, true);

  // Chasing a ball (world.pursuit > 0.65): should chain hops immediately with no idle pause.
  const chaseWorld = {...world, simTime: 0, pursuit: 0.9, pointer: {x: 480, y: 0}};
  const chaseBeh = frog.createBehavior(frog, chaseWorld, () => 0.25);
  chaseBeh.actor.x = 0; chaseBeh.actor.y = 0; chaseBeh.actor.yaw = Math.PI / 2;
  let chaseHops = 0, chasePause = false, prevClip = 'idle';
  for (let i = 0; i < 120; i++) {
    chaseWorld.simTime += 1 / 60;
    chaseBeh.update(1 / 60);
    const clip = chaseBeh.actor.clip;
    if ((clip === 'run' || clip === 'jog') && prevClip !== clip) chaseHops++;
    if (chaseHops > 0 && clip === 'idle' && chaseBeh.actor.x < 350) chasePause = true;
    prevClip = clip;
  }
  assert.ok(chaseHops >= 1);
  assert.equal(chasePause, false);

  // Blinking: never produces rapid double-blinks (< 1.5s between separate blink peaks).
  const idleWorld = {...world, simTime: 0, pointer: null};
  const idleBeh = frog.createBehavior(frog, idleWorld, () => 0.22);
  let lastBlinkEnd = -10, inBlink = false, rapidDouble = false;
  for (let i = 0; i < 1800; i++) {
    idleWorld.simTime += 1 / 60;
    idleBeh.update(1 / 60);
    const b = idleBeh.evaluate().face.blink;
    if (b > 0.3 && !inBlink) {
      inBlink = true;
      if (idleWorld.simTime - lastBlinkEnd < 1.5) rapidDouble = true;
    } else if (b < 0.05 && inBlink) {
      inBlink = false;
      lastBlinkEnd = idleWorld.simTime;
    }
  }
  assert.equal(rapidDouble, false);
});
