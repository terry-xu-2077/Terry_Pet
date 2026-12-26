import test from 'node:test';
import assert from 'node:assert/strict';
import {createLanServer} from '../server/lan-server.mjs';
import {getFacilities, hitFacility} from '../src/lan/facilities.js';
import {buildPersonality} from '../src/lan/onboarding.js';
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
