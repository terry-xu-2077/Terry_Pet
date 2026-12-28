import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {clamp} from '../src/engine/math.js';
import {ARENA_WORLD, collideBallWithFacilities, collideBallWithGoal, getGoalZone} from '../src/lan/arena.js';
import {getFacilities} from '../src/lan/facilities.js';
import {getBallSpec} from '../src/lan/balls.js';
import {planGoalShot} from '../src/lan/shot.js';
import {hitBall, updateBall} from '../src/toys/ball.js';
import {yarnPlayGuide} from '../src/toys/yarn-play.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const {width: arenaWidth, topY: arenaTop, bottomY: arenaBottom, scale: arenaScale} = ARENA_WORLD;
const arenaSpanY = arenaBottom - arenaTop;
const botFacilities = getFacilities(ARENA_WORLD);
const botGoal = getGoalZone(ARENA_WORLD);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg'
};

// Minimal RFC 6455 WebSocket framing (zero external dependencies)
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81; header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81; header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function attachWebSocket(socket, onMessage, onClose) {
  let buf = Buffer.alloc(0);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    try { socket.destroy(); } catch {}
    onClose();
  };
  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0], b1 = buf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (len > 1024 * 256) { close(); return; }
      const maskLen = masked ? 4 : 0;
      if (buf.length < offset + maskLen + len) return;
      const mask = masked ? buf.subarray(offset, offset + 4) : null;
      const data = Buffer.from(buf.subarray(offset + maskLen, offset + maskLen + len));
      buf = buf.subarray(offset + maskLen + len);
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      if (opcode === 0x8) { close(); return; }
      if (opcode === 0x9) { // Pong
        try { socket.write(Buffer.from([0x8a, 0])); } catch {}
        continue;
      }
      if (opcode === 0x1) {
        try { onMessage(JSON.parse(data.toString('utf8'))); } catch {}
      }
    }
  });
  socket.on('error', close);
  socket.on('close', close);
  return {
    send(obj) {
      if (closed || socket.destroyed) return;
      try { socket.write(encodeFrame(JSON.stringify(obj))); } catch { close(); }
    },
    close
  };
}

function getLanUrls(port) {
  const urls = [`http://localhost:${port}`];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

export function createLanServer({port = PORT, host = HOST, roombaMinMs = 65000, roombaMaxMs = 115000} = {}) {
  const clients = new Map(); // id -> {id, uuid, ws, profile, state}
  const bots = new Map(); // id -> bot actor
  const profilesByUuid = new Map(); // uuid -> last known profile (persists across renames & reconnects)
  const scoresByUuid = new Map(); // uuid -> goal count
  const activeProps = []; // [{id, kind: 'wand'|'box', nx, ny, createdAt, expiresAt}]
  const roomEpoch = Date.now();
  let nextId = 1;
  let nextBotId = 1;
  let nextPropId = 1;
  let nextRoombaId = 1;
  let lastGoalAt = 0;
  let roombaTimer = null;
  let botInterval = null;
  const BOT_NAMES = ['麻薯', '奶盖', '布丁', '橘座', '雪球', '煤球', '大葱', '皮蛋', '团子', '年糕'];
  const BOT_ANIMALS = ['ginger', 'ragdoll', 'tuxedo', 'siamese', 'british', 'silver', 'golden', 'lihua', 'duckling', 'whiteDuck', 'mallard'];
  const BOT_DUCK_IDS = new Set(['duckling', 'whiteDuck', 'mallard']);
  const BOT_NECKS = ['bell', 'bow', 'clover'];
  const BOT_EARS = ['left', 'right', 'both'];
  const BOT_HEADS = ['cap', 'straw', 'headphones', 'crown'];
  const BOT_PALETTES = {
    bow: [['#56afe3', '#93dcfa'], ['#f27d9b', '#ffd1df'], ['#e85d5d', '#ffd685'], ['#9f86e8', '#dfd4ff'], ['#55bfa0', '#cbf2e4'], ['#f5b041', '#ffe5a8']],
    bell: [['#ea6568', '#ffbf36'], ['#5ea9e6', '#ffd24d'], ['#55bfa0', '#f7dc79'], ['#f288a6', '#ffd466'], ['#a688e3', '#e2e8f0'], ['#4e9a6f', '#f4c542']],
    clover: [['#58bc77', '#ffe172', '#268069'], ['#72cc68', '#fff2a6', '#3a8752'], ['#46ad6c', '#ffd659', '#246e54']],
    flower: [['#ff94a9', '#ffd466'], ['#fffdf4', '#ffd24c'], ['#ff8e72', '#ffe07d'], ['#ffd65a', '#b86b35'], ['#c8a2f8', '#ffe37a'], ['#8cc4fc', '#ffde6b']],
    cap: [['#ee6546', '#ee6546', '#309c98'], ['#456990', '#f4c95d', '#2f4b6e'], ['#5fa876', '#5fa876', '#8c5e3c'], ['#63ace5', '#b8e1ff', '#f07b67'], ['#a287de', '#d8c7ff', '#6b53a6'], ['#f2859d', '#ffc8d6', '#e05a7a']],
    straw: [['#f6bd72', '#ad6642', '#fffdf1', '#ffbf28'], ['#f2cc8f', '#d95b66', '#ff9db2', '#ffd466'], ['#ecc07d', '#456b96', '#fffdf4', '#ffd24c'], ['#f5d59c', '#578c68', '#ffd966', '#d97b34']],
    crown: [['#ffcf49', '#ed9133', '#ee5465'], ['#e3efff', '#90a5ca', '#6470df']],
    headphones: [['#ff9fb5', '#d35877', '#fff6e8'], ['#7ec4f5', '#4285b8', '#ffe478'], ['#78d4b4', '#3c967a', '#fffaf0'], ['#bda4f7', '#7b5ec2', '#ffe585'], ['#ffd066', '#d98c2b', '#fffdf5'], ['#fff6e8', '#b8855c', '#ffbf36']]
  };
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const BOT_SPOTS = [
    {id: 'catBed', nx: 0.12, ny: 0.92, clip: 'sleep', facKind: 'sleep'},
    {id: 'catHouse', nx: 0.13, ny: 0.10, clip: 'sit', facKind: 'hide'},
    {id: 'waterBowl', nx: 0.85, ny: 0.09, clip: 'eat', facKind: 'drink'},
    {id: 'foodBowl', nx: 0.85, ny: 0.92, clip: 'eat', facKind: 'eat'},
    {id: 'sunspot', nx: 0.50, ny: 0.50, clip: 'sit', facKind: null}
  ];
  const BALL_POOL = ['soccer', 'tennis', 'baseball', 'yarn', 'bouncy'];
  // Shared normalized ball state (nx, ny in [0, 1] so different screen sizes stay aligned!)
  const ball = {
    nx: 0.52, ny: 0.48, nvx: 0, nvy: 0, spin: 0, seq: 0, round: 0,
    hitterId: null, hitterUuid: null, ballType: 'soccer', colorIdx: 0
  };
  let playOwner = null, playExpires = 0;
  const playPhases = new Set(['seek','lift','carry','drop','offer','swat','recover','receive','align']);
  function clearBallExercise() {
    playOwner = null;
    ball.play = null;
  }
  const botWorld = {
    ...ARENA_WORLD, toy: {}, dragId: null, simTime: 0,
    bounds(x, y) {
      return {x: clamp(x, 92 * arenaScale, arenaWidth - 92 * arenaScale), y: clamp(y, arenaTop, arenaBottom)};
    }
  };

  function getScoreboard() {
    const list = [];
    for (const [uuid, goals] of scoresByUuid) {
      const p = profilesByUuid.get(uuid);
      list.push({uuid, goals, petName: p?.petName || '小宠物', username: p?.username || '玩家'});
    }
    list.sort((a, b) => b.goals - a.goals);
    return list;
  }

  function pruneProps() {
    const now = Date.now();
    for (let i = activeProps.length - 1; i >= 0; i--) {
      if (activeProps[i].expiresAt <= now) activeProps.splice(i, 1);
    }
  }

  function broadcast(msg, exceptId = null) {
    for (const [cid, c] of clients) {
      if (cid !== exceptId) c.ws.send(msg);
    }
  }

  function launchRoomba() {
    if (clients.size === 0) return null;
    const fromLeft = Math.random() < 0.5;
    const y = 0.24 + Math.random() * 0.52;
    const roomba = {
      id: 'rb' + nextRoombaId++,
      startX: fromLeft ? -0.06 : 1.06,
      startY: y,
      endX: fromLeft ? 1.06 : -0.06,
      endY: Math.max(0.18, Math.min(0.82, y + (Math.random() - 0.5) * 0.22)),
      duration: 7.5 + Math.random() * 2.5
    };
    broadcast({type: 'roomba', roomba});
    return roomba;
  }

  function scheduleRoomba() {
    if (roombaMinMs <= 0) return;
    const delay = roombaMinMs + Math.random() * Math.max(0, roombaMaxMs - roombaMinMs);
    roombaTimer = setTimeout(() => {
      launchRoomba();
      scheduleRoomba();
    }, delay);
    if (typeof roombaTimer.unref === 'function') roombaTimer.unref();
  }

  function addBot() {
    if (bots.size >= 6) return null;
    const num = nextBotId++;
    const id = 'bot' + num;
    const uuid = 'bot-uuid-' + num;
    const animalId = BOT_ANIMALS[(num - 1 + Math.floor(Math.random() * BOT_ANIMALS.length)) % BOT_ANIMALS.length];
    const petName = BOT_NAMES[(num - 1) % BOT_NAMES.length] + (num > BOT_NAMES.length ? num : '');
    const isDuck = BOT_DUCK_IDS.has(animalId);
    const outfit = {colors: {}};
    // Independently roll neck & headwear/ear-flower so bots naturally vary (only neck, only head, both, or bare)
    if (Math.random() < 0.62) {
      const neck = pick(BOT_NECKS);
      outfit.neck = neck;
      outfit.colors[neck] = [...pick(BOT_PALETTES[neck])];
    }
    if (Math.random() < 0.58) {
      if (isDuck) {
        const head = pick(BOT_HEADS);
        outfit.head = head;
        outfit.colors[head] = [...pick(BOT_PALETTES[head])];
      } else {
        outfit.ears = pick(BOT_EARS);
        outfit.colors.flower = [...pick(BOT_PALETTES.flower)];
      }
    }
    const profile = {
      uuid,
      username: '电脑',
      petName,
      animalId,
      isBot: true,
      outfit
    };
    const nx = 0.25 + Math.random() * 0.5;
    const ny = 0.25 + Math.random() * 0.45;
    const bot = {
      id, uuid, profile,
      nx, ny, yaw: (Math.random() - 0.5) * 3,
      clip: 'idle', progress: 0, speed: 0, facKind: null, bubble: null, bubbleUntil: 0,
      aiMode: 'idle', aiTimer: 1.5 + Math.random() * 2.5,
      tx: nx, ty: ny, targetSpot: null, watchCharge: 0, kickCooldown: 0
    };
    profilesByUuid.set(uuid, profile);
    bots.set(id, bot);
    const state = {nx, ny, yaw: bot.yaw, lift: 0, clip: 'idle', progress: 0, speed: 0, facKind: null, bubble: null};
    broadcast({type: 'peer_profile', id, uuid, profile, state});
    ensureBotLoop();
    return bot;
  }

  function removeBot() {
    const keys = Array.from(bots.keys());
    if (!keys.length) return false;
    const lastId = keys[keys.length - 1];
    const bot = bots.get(lastId);
    bots.delete(lastId);
    broadcast({type: 'peer_leave', id: bot.id, uuid: bot.uuid});
    if (bots.size === 0 && botInterval) {
      clearInterval(botInterval);
      botInterval = null;
    }
    return true;
  }

  function ensureBotLoop() {
    if (botInterval || bots.size === 0) return;
    const dt = 0.08;
    botInterval = setInterval(() => {
      if (bots.size === 0 || clients.size === 0) return;
      const now = Date.now();
      if (playOwner !== null && now > playExpires) clearBallExercise();
      const toy = botWorld.toy;
      Object.assign(toy, {
        x: ball.nx * arenaWidth, y: arenaTop + ball.ny * arenaSpanY,
        vx: ball.nvx * arenaWidth, vy: ball.nvy * arenaSpanY, spin: ball.spin
      });
      const spec = getBallSpec(ball.ballType);
      for (let i = 0; !ball.play && i < 4; i++) {
        const prevX = toy.x, prevY = toy.y;
        botWorld.simTime += dt / 4;
        updateBall(toy, botWorld, dt / 4);
        collideBallWithGoal(botGoal, toy, prevX, prevY);
        collideBallWithFacilities(botFacilities, toy);
        const speed = Math.hypot(toy.vx, toy.vy);
        const rate = Math.min(1, 560 * arenaScale / Math.max(1, speed))
          * Math.exp(-Math.max(0, spec.dragMul - 1) * 1.1 * dt / 4);
        toy.vx *= rate;
        toy.vy *= rate;
      }
      ball.nx = toy.x / arenaWidth;
      ball.ny = (toy.y - arenaTop) / arenaSpanY;
      ball.nvx = toy.vx / arenaWidth;
      ball.nvy = toy.vy / arenaSpanY;
      ball.spin = toy.spin;
      const ballSpd = Math.hypot(ball.nvx, ball.nvy);

      for (const b of bots.values()) {
        b.kickCooldown = Math.max(0, b.kickCooldown - dt);
        b.aiTimer -= dt;
        if (b.bubble && now > b.bubbleUntil) b.bubble = null;
        if (ball.play) {
          const actor = {x:b.nx * arenaWidth, y:arenaTop + b.ny * arenaSpanY, yaw:b.yaw};
          const guide = yarnPlayGuide(ball.play, b.uuid, actor, toy, toy, arenaScale);
          if (ball.play.slot === b.uuid) {
            const target = guide.target ? botWorld.bounds(guide.target.x, guide.target.y) : guide.face;
            if (target) {
              const dx = target.x - actor.x, dy = target.y - actor.y;
              const distance = Math.hypot(dx, dy);
              if (distance > 1) b.yaw = Math.atan2(dx, dy);
              if (guide.target && distance > 1) {
                const step = Math.min(distance, 175 * arenaScale * dt) / distance;
                b.nx += dx * step / arenaWidth;
                b.ny += dy * step / arenaSpanY;
              }
            }
            b.facKind = null;
            b.aiMode = 'idle';
            b.speed = guide.target ? 175 * arenaScale : 0;
            b.clip = guide.target ? 'walk' : 'idle';
            b.progress = (b.progress + dt * 1.1) % 1;
            continue;
          }
          if (b.aiMode === 'chase') { b.aiMode = 'idle'; b.aiTimer = 2; b.speed = 0; b.clip = 'idle'; }
        }

        // Progressive interest in rolling ball
        if (!ball.play && b.aiMode !== 'chase' && ballSpd > 0.08 && b.kickCooldown <= 0) {
          b.watchCharge = Math.min(1, b.watchCharge + dt * 0.55);
          if (b.watchCharge >= 1) {
            b.aiMode = 'chase';
            b.aiTimer = 4.5 + Math.random() * 3.5;
            b.facKind = null;
            b.watchCharge = 0;
          } else if (b.watchCharge >= 0.45 && b.aiMode === 'idle') {
            b.clip = 'sit';
            b.yaw = Math.atan2(ball.nx - b.nx, ball.ny - b.ny);
          }
        } else {
          b.watchCharge = Math.max(0, b.watchCharge - dt * 0.25);
        }

        if (b.aiMode === 'chase') {
          const actor = {x: b.nx * arenaWidth, y: arenaTop + b.ny * arenaSpanY, yaw: b.yaw};
          const standOff = (BOT_DUCK_IDS.has(b.profile.animalId) ? 42 : 49) * arenaScale;
          const shot = planGoalShot(botWorld, actor, b.profile.animalId, botGoal, botFacilities, standOff, b.uuid);
          const target = shot.ready ? toy : shot.approach;
          const dx = target.x - actor.x, dy = target.y - actor.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1) b.yaw = Math.atan2(dx, dy);
          if (shot.ready && b.kickCooldown <= 0) {
            b.kickCooldown = 1.8;
            hitBall(toy, botWorld, actor, shot.power, Math.random, shot.aim);
            const rate = Math.min(spec.speedMul, 560 * arenaScale / Math.max(1, Math.hypot(toy.vx, toy.vy)));
            toy.vx *= rate;
            toy.vy *= rate;
            Object.assign(ball, {
              nvx: toy.vx / arenaWidth,
              nvy: toy.vy / arenaSpanY,
              spin: (Math.random() - 0.5) * 14,
              seq: ball.seq + 1,
              hitterId: b.id,
              hitterUuid: b.uuid,
              fast: true
            });
            broadcast({type: 'ball', ball});
            b.speed = 0;
            b.clip = 'idle';
          } else if (shot.ready || dist < 4) {
            // Waiting near ball during kick cooldown: stay calm instead of overshooting/vibrating!
            b.speed = 0;
            b.clip = 'idle';
          } else {
            const step = Math.min(dist, 240 * dt);
            b.nx += (dx / dist) * step / arenaWidth;
            b.ny += (dy / dist) * step / arenaSpanY;
            b.speed = 240;
            b.clip = 'run';
          }
          if (b.aiTimer <= 0) {
            b.aiMode = 'idle';
            b.aiTimer = 2.0 + Math.random() * 3.0;
            b.speed = 0;
            b.clip = 'sit';
          }
        } else if (b.aiMode === 'walk' || b.aiMode === 'to_spot') {
          const dx = b.tx - b.nx, dy = b.ty - b.ny;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.025) {
            b.speed = 0;
            if (b.aiMode === 'to_spot' && b.targetSpot) {
              b.aiMode = 'using_spot';
              b.clip = b.targetSpot.clip;
              b.facKind = b.targetSpot.facKind;
              b.aiTimer = b.targetSpot.clip === 'eat' ? 4.2 : 9.0;
            } else {
              b.aiMode = 'idle';
              b.clip = Math.random() < 0.55 ? 'sit' : 'idle';
              b.aiTimer = 2.5 + Math.random() * 3.5;
            }
          } else {
            const step = Math.min(dist, 0.11 * dt);
            b.nx += (dx / dist) * step;
            b.ny += (dy / dist) * step;
            b.yaw = Math.atan2(dx, dy);
            b.speed = 115;
            b.clip = 'walk';
          }
        } else if (b.aiMode === 'using_spot') {
          b.speed = 0;
          if (b.aiTimer <= 0) {
            b.facKind = null;
            b.aiMode = 'idle';
            b.clip = 'idle';
            b.aiTimer = 1.8 + Math.random() * 2.5;
          }
        } else {
          b.speed = 0;
          if (b.aiTimer <= 0) {
            const r = Math.random();
            if (r < 0.36) {
              b.aiMode = 'chase';
              b.aiTimer = 5.0 + Math.random() * 3.0;
            } else if (r < 0.72) {
              const spot = BOT_SPOTS[Math.floor(Math.random() * BOT_SPOTS.length)];
              b.targetSpot = spot;
              b.tx = spot.nx;
              b.ty = spot.ny;
              b.aiMode = 'to_spot';
            } else {
              b.tx = 0.22 + Math.random() * 0.56;
              b.ty = 0.24 + Math.random() * 0.52;
              b.aiMode = 'walk';
            }
          }
        }

        b.progress = (b.progress + dt * 1.1) % 1;
      }

      // Soft spherical body separation among bots and players so bots don't stack on top of each other
      const botList = Array.from(bots.values());
      const minBotDist = 0.048;
      for (let i = 0; i < botList.length; i++) {
        const a = botList[i];
        if (a.facKind === 'hide') continue;
        for (let j = i + 1; j < botList.length; j++) {
          const b = botList[j];
          if (b.facKind === 'hide') continue;
          const dx = a.nx - b.nx, dy = (a.ny - b.ny) * 0.65;
          const d = Math.hypot(dx, dy);
          if (d < minBotDist) {
            const nx = d > 0.001 ? dx / d : (i % 2 ? 1 : -1);
            const ny = d > 0.001 ? dy / d : 0;
            const push = (minBotDist - d) * 0.35;
            a.nx = Math.max(0.08, Math.min(0.92, a.nx + nx * push));
            a.ny = Math.max(0.12, Math.min(0.90, a.ny + ny * push));
            b.nx = Math.max(0.08, Math.min(0.92, b.nx - nx * push));
            b.ny = Math.max(0.12, Math.min(0.90, b.ny - ny * push));
          }
        }
        for (const c of clients.values()) {
          if (!c.state || c.state.facKind === 'hide') continue;
          const dx = a.nx - c.state.nx, dy = (a.ny - c.state.ny) * 0.65;
          const d = Math.hypot(dx, dy);
          if (d < minBotDist) {
            const nx = d > 0.001 ? dx / d : 1;
            const ny = d > 0.001 ? dy / d : 0;
            const push = (minBotDist - d) * 0.4;
            a.nx = Math.max(0.08, Math.min(0.92, a.nx + nx * push));
            a.ny = Math.max(0.12, Math.min(0.90, a.ny + ny * push));
          }
        }
      }

      for (const b of botList) {
        broadcast({
          type: 'peer_state',
          id: b.id,
          uuid: b.uuid,
          state: {
            nx: b.nx, ny: b.ny, yaw: b.yaw, lift: 0,
            clip: b.clip, progress: b.progress, speed: b.speed,
            facKind: b.facKind, bubble: b.bubble
          }
        });
      }
    }, Math.round(dt * 1000));
    if (typeof botInterval.unref === 'function') botInterval.unref();
  }

  const server = http.createServer(async (req, res) => {
    const rawPath = (req.url || '/').split('?')[0];
    if (rawPath === '/api/info') {
      res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8'});
      res.end(JSON.stringify({urls: getLanUrls(server.address().port), players: clients.size}));
      return;
    }
    const rel = rawPath === '/' ? 'src/lan/index.html' : rawPath.replace(/^\/+/, '');
    const full = path.resolve(ROOT, rel);
    if (!full.startsWith(ROOT)) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    try {
      const data = await fs.readFile(full);
      res.writeHead(200, {'Content-Type': MIME[path.extname(full)] || 'application/octet-stream'});
      res.end(data);
    } catch {
      res.writeHead(404); res.end('Not found');
    }
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) { socket.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const id = 'p' + nextId++;
    const client = {id, uuid: null, ws: null, profile: null, state: null};
    client.ws = attachWebSocket(socket, msg => {
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'join' || msg.type === 'profile') {
        const rawUuid = typeof msg.profile?.uuid === 'string' && msg.profile.uuid.trim()
          ? msg.profile.uuid.trim().slice(0, 64)
          : (client.uuid || crypto.randomUUID());
        client.uuid = rawUuid;
        // Evict any stale older connection with the same player UUID so reconnects never leave ghost duplicates
        for (const [oldId, oldClient] of clients) {
          if (oldId !== id && oldClient.uuid === rawUuid) {
            oldClient.replaced = true;
            clients.delete(oldId);
            oldClient.ws.send({type: 'replaced'});
            oldClient.ws.close();
          }
        }
        const prev = profilesByUuid.get(rawUuid);
        client.profile = {
          uuid: rawUuid,
          username: String(msg.profile?.username || prev?.username || '玩家').slice(0, 16),
          petName: String(msg.profile?.petName || prev?.petName || '小可爱').slice(0, 16),
          animalId: String(msg.profile?.animalId || prev?.animalId || 'ginger'),
          personality: msg.profile?.personality ?? prev?.personality ?? null,
          outfit: msg.profile?.outfit ?? prev?.outfit ?? null
        };
        profilesByUuid.set(rawUuid, client.profile);
        if (msg.state) client.state = msg.state;
        broadcast({type: 'peer_profile', id, uuid: rawUuid, profile: client.profile, state: client.state}, id);
      } else if (msg.type === 'state') {
        client.state = msg.state;
        broadcast({type: 'peer_state', id, uuid: client.uuid, state: msg.state}, id);
      } else if (msg.type === 'ball') {
        if (msg.round !== undefined && msg.round !== ball.round) return;
        const now = Date.now();
        if (playOwner !== null && now > playExpires) clearBallExercise();
        if (playOwner !== null && playOwner !== id) return;
        if (msg.play && playPhases.has(msg.play.phase) && typeof msg.play.slot === 'string') {
          const inRoom = uuid => typeof uuid === 'string' &&
            (Array.from(clients.values()).some(peer => peer.uuid === uuid)
            || Array.from(bots.values()).some(bot => bot.uuid === uuid));
          if (!inRoom(msg.play.slot)) return;
          playOwner = id;
          playExpires = now + 1600;
          ball.play = {
            slot: msg.play.slot, phase: msg.play.phase, elapsed: clamp(Number(msg.play.elapsed) || 0, 0, 20),
            struck: inRoom(msg.play.struck) ? msg.play.struck : null,
            strike_elapsed: clamp(Number(msg.play.strike_elapsed) || 0, 0, 0.44),
            free_play: Boolean(msg.play.free_play)
          };
        } else if (playOwner === id) {
          clearBallExercise();
        }
        Object.assign(ball, {
          nx: Number(msg.nx) || 0.5,
          ny: Number(msg.ny) || 0.5,
          nvx: Number(msg.nvx) || 0,
          nvy: Number(msg.nvy) || 0,
          spin: Number(msg.spin) || 0,
          seq: ball.seq + 1,
          hitterId: msg.hitterId === null ? null : id,
          hitterUuid: msg.hitterUuid || client.uuid || ball.hitterUuid,
          fast: Boolean(msg.fast)
        });
        broadcast({type: 'ball', ball}, id);
      } else if (msg.type === 'goal') {
        const now = Date.now();
        if (playOwner !== null && now > playExpires) clearBallExercise();
        if (ball.play) return;
        if (msg.round === undefined ? now - lastGoalAt < 3000 : msg.round !== ball.round) return;
        lastGoalAt = now;
        const scorerUuid = msg.scorerUuid || ball.hitterUuid || client.uuid;
        if (scorerUuid) {
          scoresByUuid.set(scorerUuid, (scoresByUuid.get(scorerUuid) || 0) + 1);
        }
        const scorerProfile = profilesByUuid.get(scorerUuid) || client.profile;
        // Pick a random new ball type (soccer/tennis/baseball/yarn/bouncy) & random respawn spot!
        const nextPool = BALL_POOL.filter(t => t !== ball.ballType);
        const nextType = nextPool[Math.floor(Math.random() * nextPool.length)] || 'soccer';
        const nextColor = Math.floor(Math.random() * 5);
        Object.assign(ball, {
          nx: 0.26 + Math.random() * 0.48,
          ny: 0.24 + Math.random() * 0.44,
          nvx: 0, nvy: 0, spin: 0,
          seq: ball.seq + 1,
          round: ball.round + 1,
          hitterId: null,
          hitterUuid: null,
          fast: false,
          ballType: nextType,
          colorIdx: nextColor
        });
        broadcast({
          type: 'goal_scored',
          scorerUuid,
          petName: scorerProfile?.petName || '神秘萌宠',
          username: scorerProfile?.username || '玩家',
          scores: getScoreboard(),
          ball
        });
      } else if (msg.type === 'soundwave') {
        broadcast({
          type: 'soundwave',
          id,
          uuid: client.uuid,
          petName: client.profile?.petName || '小宠物',
          nx: Number(msg.nx) || 0.5,
          ny: Number(msg.ny) || 0.5,
          kind: ['quack', 'croak'].includes(msg.kind) ? msg.kind : 'meow'
        }, id);
      } else if (msg.type === 'spawn_prop') {
        pruneProps();
        const kind = ['wand', 'box', 'feed'].includes(msg.kind) ? msg.kind : 'wand';
        const prop = {
          id: 'pr' + nextPropId++,
          kind,
          nx: Math.max(0.12, Math.min(0.88, Number(msg.nx) || 0.5)),
          ny: Math.max(0.18, Math.min(0.84, Number(msg.ny) || 0.5)),
          ownerUuid: client.uuid,
          ownerName: client.profile?.petName || '玩家',
          createdAt: Date.now(),
          expiresAt: Date.now() + (kind === 'box' ? 28000 : kind === 'wand' ? 16000 : 12000)
        };
        if (kind !== 'feed') {
          activeProps.push(prop);
          if (activeProps.length > 4) activeProps.shift();
        }
        broadcast({type: 'prop', prop});
      } else if (msg.type === 'move_prop') {
        const pr = activeProps.find(p => p.id === msg.id);
        if (pr) {
          pr.nx = Math.max(0.08, Math.min(0.92, Number(msg.nx) || pr.nx));
          pr.ny = Math.max(0.14, Math.min(0.88, Number(msg.ny) || pr.ny));
          pr.expiresAt = Math.max(pr.expiresAt, Date.now() + 10000);
          broadcast({type: 'prop_move', id: pr.id, nx: pr.nx, ny: pr.ny}, id);
        }
      } else if (msg.type === 'trigger_roomba') {
        launchRoomba();
      } else if (msg.type === 'add_bot') {
        addBot();
      } else if (msg.type === 'remove_bot') {
        removeBot();
      }
    }, () => {
      clients.delete(id);
      if (!client.replaced) {
        broadcast({type: 'peer_leave', id, uuid: client.uuid});
      }
    });

    clients.set(id, client);
    pruneProps();
    const peers = [];
    for (const [pid, p] of clients) {
      if (pid !== id && p.profile) peers.push({id: pid, uuid: p.uuid, profile: p.profile, state: p.state});
    }
    for (const b of bots.values()) {
      peers.push({
        id: b.id, uuid: b.uuid, profile: b.profile,
        state: {nx: b.nx, ny: b.ny, yaw: b.yaw, lift: 0, clip: b.clip, progress: b.progress, speed: b.speed, facKind: b.facKind, bubble: b.bubble}
      });
    }
    client.ws.send({
      type: 'welcome',
      id,
      peers,
      ball,
      scores: getScoreboard(),
      props: activeProps,
      roomEpoch,
      urls: getLanUrls(server.address().port)
    });
  });

  return {
    server,
    clients,
    start() {
      return new Promise(resolve => {
        server.listen(port, host, () => {
          const actualPort = server.address().port;
          scheduleRoomba();
          resolve({port: actualPort, urls: getLanUrls(actualPort)});
        });
      });
    },
    stop() {
      clearTimeout(roombaTimer);
      clearInterval(botInterval);
      botInterval = null;
      bots.clear();
      for (const c of clients.values()) c.ws.close();
      clients.clear();
      return new Promise(resolve => server.close(() => resolve()));
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const lan = createLanServer();
  const {urls} = await lan.start();
  console.log('\n🐾 TerryPet 局域网游乐场已启动！同一局域网设备打开以下地址即可一起玩：');
  for (const u of urls) console.log('   → ' + u);
  console.log('');
}
