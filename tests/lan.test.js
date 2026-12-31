import {playsBall} from '../src/animals/ball-play.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createLanServer} from '../server/lan-server.mjs';
import {getFacilities, hitFacility} from '../src/lan/facilities.js';
import {ARENA_WORLD, crossedGoalLine, getGoalZone, isBallInGoal, getMovingSunspot} from '../src/lan/arena.js';
import {buildPersonality} from '../src/lan/onboarding.js';
import {planGoalShot} from '../src/lan/shot.js';
import {createArenaBehavior} from '../src/lan/behavior.js';
import {getBallSpec} from '../src/lan/balls.js';
import {createPlayground} from '../src/playground/scene.js';
import {animals} from '../src/animals/catalog.js';
import {personalities} from '../src/animals/cat/personality.js';

function waitMsg(ws, predicate, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for WS message')), timeoutMs);
    const onMsg = ev => {
      const msg = JSON.parse(ev.data);
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.removeEventListener('message', onMsg);
        resolve(msg);
      }
    };
    ws.addEventListener('message', onMsg);
  });
}

test('LAN server serves HTML, /api/info, and syncs multiplayer profiles, live rename, and fast ball hits', async () => {
  const lan = createLanServer({port: 0, host: '127.0.0.1'});
  const {port} = await lan.start();
  const base = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}`;

  try {
    const htmlRes = await fetch(base + '/');
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /TerryPet 局域网宠物游乐场/);

    const infoRes = await fetch(base + '/api/info');
    assert.equal(infoRes.status, 200);
    const info = await infoRes.json();
    assert.ok(Array.isArray(info.urls) && info.urls.length >= 1);

    // Connect Player 1 with persistent UUID
    const p1Uuid = '11111111-1111-4111-8111-111111111111';
    const ws1 = new WebSocket(wsUrl);
    const w1 = await waitMsg(ws1, m => m.type === 'welcome');
    assert.ok(w1.id);
    ws1.send(JSON.stringify({
      type: 'join',
      profile: {
        uuid: p1Uuid, username: '小明', petName: '小橘', animalId: 'ginger',
        personality: buildPersonality({playful: 0.9}), outfit: {neck: 'bell'}
      },
      state: {nx: 0.3, ny: 0.5, yaw: 0, clip: 'idle', progress: 0}
    }));

    // Connect Player 2 -> should see Player 1 with its persistent UUID
    const ws2 = new WebSocket(wsUrl);
    const w2 = await waitMsg(ws2, m => m.type === 'welcome');
    assert.equal(w2.peers.length, 1);
    assert.equal(w2.peers[0].profile.petName, '小橘');
    assert.equal(w2.peers[0].uuid, p1Uuid);

    const p2Joined = waitMsg(ws1, m => m.type === 'peer_profile' && m.profile.petName === '布丁');
    ws2.send(JSON.stringify({
      type: 'join',
      profile: {uuid: '22222222-2222-4222-8222-222222222222', username: '小红', petName: '布丁', animalId: 'ragdoll'},
      state: {nx: 0.7, ny: 0.5, yaw: 1, clip: 'sit', progress: 0.5}
    }));
    await p2Joined;

    // Live rename from Player 1 (partial profile with same UUID) -> preserves outfit & personality!
    const renamed = waitMsg(ws2, m => m.type === 'peer_profile' && m.profile.petName === '大橘子');
    ws1.send(JSON.stringify({
      type: 'profile',
      profile: {uuid: p1Uuid, petName: '大橘子'}
    }));
    const renamedMsg = await renamed;
    assert.equal(renamedMsg.uuid, p1Uuid);
    assert.equal(renamedMsg.profile.petName, '大橘子');
    assert.equal(renamedMsg.profile.username, '小明');
    assert.equal(renamedMsg.profile.outfit?.neck, 'bell');

    // High-speed ball hit from Player 1 -> Player 2 receives fast=true
    const ballFast = waitMsg(ws2, m => m.type === 'ball' && m.ball.fast === true);
    ws1.send(JSON.stringify({
      type: 'ball', nx: 0.5, ny: 0.5, nvx: 0.85, nvy: -0.2, spin: 3, fast: true
    }));
    const ballMsg = await ballFast;
    assert.equal(ballMsg.ball.hitterId, w1.id);
    assert.equal(ballMsg.ball.fast, true);

    const passing = waitMsg(ws2, m => m.type === 'ball' && m.ball.play?.phase === 'receive');
    ws1.send(JSON.stringify({
      type: 'ball', round: 0, nx: 0.5, ny: 0.5, nvx: 0.25, nvy: 0,
      play: {slot: '22222222-2222-4222-8222-222222222222', phase: 'receive', elapsed: 0.1}
    }));
    assert.equal((await passing).ball.play.slot, '22222222-2222-4222-8222-222222222222');
    const released = waitMsg(ws2, m => m.type === 'ball' && m.ball.play === null);
    ws1.send(JSON.stringify({type:'ball', round:0, nx:0.6, ny:0.5, play:null}));
    await released;

    // Disconnect Player 2 -> Player 1 receives peer_leave
    const left = waitMsg(ws1, m => m.type === 'peer_leave' && m.id === w2.id);
    ws2.close();
    await left;
    ws1.close();
  } finally {
    await lan.stop();
  }
});

test('Corner facilities layout and hit-testing cover all 4 interactive spots', () => {
  const facs = getFacilities({width: 1200, topY: 160, bottomY: 660, scale: 1});
  assert.deepEqual(facs.map(f => f.id), ['catHouse', 'waterBowl', 'catBed', 'foodBowl']);
  for (const f of facs) {
    const hit = hitFacility(facs, f.x, f.y);
    assert.equal(hit?.id, f.id);
  }
});

test('Personality sliders derive valid bounded traits', () => {
  const hyper = buildPersonality({talkative: 1, playful: 1, lazy: 0.1, ballDrive: 1});
  const chill = buildPersonality({talkative: 0.1, playful: 0.2, lazy: 1, ballDrive: 0.1});
  assert.ok(hyper.ballDecay < chill.ballDecay);
  assert.ok(hyper.ballThreshold < chill.ballThreshold);
  assert.ok(hyper.idleMin < chill.idleMin);
});

test('Both cats and ducks support eat, drink, sit, and sleep facility clips; tuxedo rolls more often', () => {
  for (const a of animals) {
    for (const clip of ['eat', 'drink', 'sit', 'sleep']) {
      assert.ok(a.clips[clip], `${a.id} missing clip ${clip}`);
      const pose = a.sample(clip, 0.4, 0.5);
      assert.ok(pose, `${a.id} failed to sample ${clip}`);
    }
  }
  assert.ok(personalities.tuxedo.rollChance > personalities.ginger.rollChance);
  assert.ok(personalities.tuxedo.rollChance > personalities.british.rollChance);
});

test('Arena pets with a ball-play repertoire find shooting positions and have their own accuracy', () => {
  const {width, height, scale, topY, bottomY} = ARENA_WORLD;
  const errors = new Set();
  for (const animal of animals) {
    const scene = createPlayground({random: () => 0.75});
    scene.resize(width, height, scale, topY, bottomY);
    scene.switchAnimal(animal);
    const {actor, world} = scene;
    const goal = getGoalZone(world);
    const facilities = getFacilities(world);
    world.planBallShot = (pet, animalId, distance) => planGoalShot(world, pet, animalId, goal, facilities, distance);
    Object.assign(actor, {x: goal.x, y: 585, yaw: Math.PI, autoPlay: true, ballInterest: 1});
    Object.assign(world.toy, {x: goal.x, y: 510, vx: 0, vy: 0});
    const standOff = (animal.ballReach ?? (animal.species === '鸭' ? 42 : 49)) * scale;
    const initialPlan = world.planBallShot(actor, animal.id, standOff);
    assert.equal(initialPlan.ready, false, animal.id);
    assert.notEqual(initialPlan.approach.x, actor.x, animal.id);
    errors.add(initialPlan.aim.spread);
    const petA = planGoalShot(world, actor, animal.id, goal, facilities, standOff, 'pet-001');
    const petB = planGoalShot(world, actor, animal.id, goal, facilities, standOff, 'pet-002');
    assert.notEqual(petA.aim.spread, petB.aim.spread, animal.id);
    if (!playsBall(animal.species)) {
      assert.equal(scene.requestBallPlay('fetch'),false);
      for (let i=0;i<360;i++) scene.advance(1/60);
      assert.equal(world.toy.aimedShotAt,undefined,animal.id);
      continue;
    }
    for (let i = 0; i < 360 && world.toy.aimedShotAt === undefined; i++) scene.advance(1 / 60);
    assert.ok(world.toy.aimedShotAt > 0, animal.id);
    assert.ok(actor.y < world.toy.y && world.toy.vy > 0, animal.id);
    const xAtGoal = world.toy.x + world.toy.vx * (goal.yFront - world.toy.y) / world.toy.vy;
    assert.ok(xAtGoal > goal.minX && xAtGoal < goal.maxX, animal.id);
  }
  assert.equal(errors.size, animals.length);
});

test('Arena gameplay: goal scoring, scoreboard, soundwaves, props, and roomba sync over LAN', async () => {
  const lan = createLanServer({port: 0, host: '127.0.0.1', roombaMinMs: 0});
  const {port} = await lan.start();
  const wsUrl = `ws://127.0.0.1:${port}`;
  try {
    const u1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const u2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const ws1 = new WebSocket(wsUrl);
    const {ball: startBall} = await waitMsg(ws1, m => m.type === 'welcome');
    ws1.send(JSON.stringify({type: 'join', profile: {uuid: u1, username: '小明', petName: '小橘', animalId: 'ginger'}}));

    const ws2 = new WebSocket(wsUrl);
    await waitMsg(ws2, m => m.type === 'welcome');
    ws2.send(JSON.stringify({type: 'join', profile: {uuid: u2, username: '小红', petName: '奶糖', animalId: 'ragdoll'}}));

    // Goal scoring updates scoreboard, swaps to a new random ballType, and respawns ball randomly on the field
    const goalP = waitMsg(ws2, m => m.type === 'goal_scored');
    ws1.send(JSON.stringify({type: 'goal', scorerUuid: u1, round: startBall.round}));
    const goalMsg = await goalP;
    assert.equal(goalMsg.scorerUuid, u1);
    assert.equal(goalMsg.scores[0].goals, 1);
    assert.ok(goalMsg.ball.nx >= 0.25 && goalMsg.ball.nx <= 0.75);
    assert.notEqual(goalMsg.ball.ballType, 'soccer');
    assert.equal(goalMsg.ball.round, startBall.round + 1);

    // Messages already in flight from the previous ball must not undo the respawn.
    const subsequent = [];
    const collect = e => subsequent.push(JSON.parse(e.data));
    ws2.addEventListener('message', collect);
    ws1.send(JSON.stringify({type: 'ball', round: startBall.round, nx: 0.1, ny: 0.9}));
    ws1.send(JSON.stringify({type: 'goal', round: startBall.round, scorerUuid: u1}));
    const nextGoal = waitMsg(ws2, m => m.type === 'goal_scored' && m.ball.round === goalMsg.ball.round + 1);
    ws1.send(JSON.stringify({type: 'goal', round: goalMsg.ball.round, scorerUuid: u1}));
    assert.equal((await nextGoal).scores[0].goals, 2);
    ws2.removeEventListener('message', collect);
    assert.deepEqual(subsequent.map(msg => msg.type), ['goal_scored']);

    // Soundwave broadcast
    for (const kind of ['meow', 'squeak']) {
      const waveP = waitMsg(ws2, m => m.type === 'soundwave');
      ws1.send(JSON.stringify({type: 'soundwave', nx: 0.4, ny: 0.5, kind}));
      assert.equal((await waveP).kind, kind);
    }

    // Prop broadcast (box)
    const propP = waitMsg(ws2, m => m.type === 'prop' && m.prop.kind === 'box');
    ws1.send(JSON.stringify({type: 'spawn_prop', kind: 'box', nx: 0.5, ny: 0.5}));
    const propMsg = await propP;
    assert.equal(propMsg.prop.kind, 'box');

    // Roomba patrol trigger
    const rbP = waitMsg(ws2, m => m.type === 'roomba');
    ws1.send(JSON.stringify({type: 'trigger_roomba'}));
    const rbMsg = await rbP;
    assert.ok(rbMsg.roomba.duration > 0);

    // Add & remove AI bot player
    const botJoinP = waitMsg(ws2, m => m.type === 'peer_profile' && m.profile.isBot === true);
    ws1.send(JSON.stringify({type: 'add_bot'}));
    const botJoin = await botJoinP;
    assert.equal(botJoin.profile.username, '电脑');

    const botLeaveP = waitMsg(ws2, m => m.type === 'peer_leave' && m.uuid === botJoin.uuid);
    ws1.send(JSON.stringify({type: 'remove_bot'}));
    await botLeaveP;

    // Goal zone geometry & moving sunspot sanity
    const w = {width: 1200, topY: 160, bottomY: 660, scale: 1};
    const gz = getGoalZone(w);
    assert.ok(Math.abs(gz.halfW / gz.scale - 62 * 1.4) < 1e-10);
    assert.equal(isBallInGoal(gz, {x: gz.x, y: gz.y}), true);
    assert.equal(isBallInGoal(gz, {x: 600, y: 400}), false);
    const nearPost = gz.x + 65 * gz.scale;
    assert.equal(crossedGoalLine(gz, {x: nearPost, y: gz.yFront + 3}, nearPost, gz.yFront - 3), true);
    assert.equal(crossedGoalLine(gz, {x: gz.x, y: gz.yFront - 1}, gz.x, gz.yFront - 3), false);
    assert.equal(crossedGoalLine(gz, {x: gz.x, y: gz.yFront + 3}, gz.x, gz.yFront + 1), false);
    assert.equal(crossedGoalLine(gz, {x: gz.maxX + 1, y: gz.yFront + 3}, gz.maxX + 1, gz.yFront - 3), false);
    const sun1 = getMovingSunspot(w, 0);
    const sun2 = getMovingSunspot(w, 20);
    assert.notEqual(sun1.x, sun2.x);

    ws1.close();
    ws2.close();
  } finally {
    await lan.stop();
  }
});

test('Arena behavior adapter connects pitch balls, teammates, fatigue rest, and mouse control to shared brain', () => {
  const events = [];
  const adapter = createArenaBehavior({random: () => 0.3, memory: {record: e => events.push(e)}});
  const bounds = (x, y) => ({x: Math.max(80, Math.min(1360, x)), y: Math.max(180, Math.min(760, y))});
  const actor = {x: 700, y: 450, yaw: 0, clip: 'idle', mode: 'follow', runFatigue: 0, runTired: false, ballInterest: 0};
  const toy = {x: 700, y: 565, vx: 0, vy: -400};
  const bold = buildPersonality({talkative: 0.7, playful: 0.8, lazy: 0.2, ballDrive: 0.8, curiosity: 0.8, agility: 1});
  bold.shyness = 0.1;

  // Teammate fast ball wakes the shared brain: first watch, then intercept.
  adapter.noticeBall(0, 400, 'teammate-1');
  const first = adapter.advance(1 / 60, {
    time: 0, actor, toy, scale: 1, bounds, traits: bold, ballSpec: getBallSpec('yarn'), slot: 'self'
  });
  assert.equal(first.intent, 'watch');
  assert.equal(first.faceBall, true);

  let reacted = first;
  for (let i = 1; i <= 10; i++) {
    toy.y -= 400 / 60;
    reacted = adapter.advance(1 / 60, {
      time: i / 60, actor, toy, scale: 1, bounds, traits: bold, ballSpec: getBallSpec('yarn'), slot: 'self'
    });
    if (reacted.chasing) break;
  }
  assert.equal(reacted.intent, 'intercept');
  assert.equal(reacted.chasing, true);
  adapter.feedback('contact');
  assert.ok(events.some(e => e.intent === 'intercept' && e.result === 'contact'));

  // Shy pet sidesteps an incoming fast shot instead of intercepting.
  const shyAdapter = createArenaBehavior({random: () => 0.3});
  const shyActor = {...actor, ballInterest: 0};
  const shyToy = {x: 700, y: 565, vx: 0, vy: -420};
  const shyTraits = {...bold, shyness: 1};
  shyAdapter.noticeBall(0, 420, 'teammate-1');
  let evaded = null;
  for (let i = 0; i <= 10; i++) {
    evaded = shyAdapter.advance(1 / 60, {
      time: i / 60, actor: shyActor, toy: shyToy, scale: 1, bounds, traits: shyTraits, ballSpec: getBallSpec('baseball'), slot: 'self'
    });
    if (evaded.intent === 'evade') break;
  }
  assert.equal(evaded.intent, 'evade');
  assert.ok(evaded.evadeTarget && Math.abs(evaded.evadeTarget.x - shyActor.x) > 40);

  // Fatigued pet with ball out of notice range chooses rest and asks arena to pick a rest destination.
  const tiredActor = {...actor, runTired: true, runFatigue: 0.9, ballInterest: 0};
  const farToy = {x: 1420, y: 760, vx: 0, vy: 0};
  const tired = adapter.advance(1 / 60, {
    time: 2, actor: tiredActor, toy: farToy, scale: 1, bounds, traits: bold, ballSpec: getBallSpec('soccer'), slot: 'self'
  });
  assert.equal(tired.intent, 'rest');
  assert.equal(tired.shouldRest, true);

  // Companion greeting invitation triggers social intent; mouseControl blocks autonomous decisions.
  const peer = {slot: 'peer-1', x: 750, y: 450, scale: 1, moving: true, available: true, airborne: false, is_duck: false, greeting_to: 'self'};
  const socialRes = adapter.advance(1 / 60, {
    time: 3, actor: {...actor, runTired: false, runFatigue: 0}, toy: farToy, scale: 1, bounds,
    traits: bold, ballSpec: getBallSpec('soccer'), companions: [peer], slot: 'self'
  });
  assert.equal(socialRes.intent, 'social');
  assert.equal(socialRes.allowSocial, true);

  const manual = adapter.advance(1 / 60, {
    time: 3.1, actor, toy: farToy, scale: 1, bounds, traits: bold, mouseControl: true, companions: [peer], slot: 'self'
  });
  assert.equal(manual.intent, 'idle');
  assert.equal(manual.decision.reason, 'blocked');
  assert.equal(manual.allowSocial, false);
});
