import {animals} from '../animals/catalog.js';
import {readOutfit} from '../accessories/catalog.js';
import {createDecoration} from '../accessories/render.js';
import {createPlayground} from '../playground/scene.js';
import {drawArenaBall, getBallSpec, pickRandomBall} from './balls.js';
import {TAU, clamp, follow, mix, wrapAngle} from '../engine/math.js';
import {
  getFacilities, hitFacility, drawPlaygroundBackdrop, drawFacilities, drawCatHouseFront
} from './facilities.js';
import {
  getGoalZone, isBallInGoal, drawGoal,
  getMovingSunspot, drawMovingSunspot,
  drawRoomba, drawProps, drawEmoteBubble, drawSoundwaves,
  spawnConfetti, updateAndDrawConfetti
} from './arena.js';
import {loadSavedProfile, saveProfile, createOnboarding, buildPersonality} from './onboarding.js';

const {min, max, sin, cos, hypot, atan2} = Math;

const field = document.getElementById('field');
const ctx = field.getContext('2d');
const hudPetName = document.getElementById('hudPetName');
const petNameBadge = document.getElementById('petNameBadge');
const inlineRenameBox = document.getElementById('inlineRenameBox');
const inlineRenameInput = document.getElementById('inlineRenameInput');
const inlineRenameSave = document.getElementById('inlineRenameSave');
const inlineRenameCancel = document.getElementById('inlineRenameCancel');
const editProfileBtn = document.getElementById('editProfileBtn');
const statusBadge = document.getElementById('statusBadge');
const addBotBtn = document.getElementById('addBotBtn');
const removeBotBtn = document.getElementById('removeBotBtn');
const scoreBadge = document.getElementById('scoreBadge');
const scoreText = document.getElementById('scoreText');
const shareUrlBtn = document.getElementById('shareUrlBtn');
const actionBar = document.getElementById('actionBar');
const facilityBar = document.getElementById('facilityBar');
const toyBar = document.getElementById('toyBar');
const toastEl = document.getElementById('toast');

const scene = createPlayground();
const {world} = scene;
const {toy} = world;

let profile = loadSavedProfile();
let localLayer = null;
let facilities = [];
let goalZone = null;
let hoveredFacId = null;
let activeFacility = null; // {id, action, phase: 'walk'|'using', timer: 0, targetYaw}
let nextAutoFacTime = 14 + Math.random() * 12;
let toastTimer = 0;
let lanUrls = [location.origin];
let viewport = {width: innerWidth, height: innerHeight, scale: 1};

// Core gameplay state ("萌宠客厅大乱斗")
let mouseControl = false;  // false = 🐾 自由行动 (default), true = 🖱️ 鼠标操作 (100% player-controlled)
let roomEpoch = Date.now();
let watchCharge = 0;       // 0..1 progressive ball-interest buildup
let chasePhase = 'none';   // 'none' | 'watching' | 'stalking' | 'chasing'
let chaseCooldown = 0;     // simTime cooldown after collision or disruption
let wasAutoPlaying = false;
let lastBallTouchUuid = null;
let goalCooldown = 0;
let goalFlash = 0;
let celebrateTimer = 0;
let localBubble = null;    // {icon, t}
let bumpCooldown = 0;
let ballType = 'soccer';
let ballColorIdx = 0;
let roomba = null;         // active patrolling robot vacuum
let activeProps = [];      // [{id, kind, nx, ny, createdAt, expiresAt}]
let draggingProp = null;   // {prop, pointerId, lastSend}
const soundwaves = [];
const confetti = [];

// Multiplayer state
let ws = null;
let myId = null;
let connected = false;
const peers = new Map(); // uuid -> remote peer record
let lastStateSend = 0;
let lastBallVx = 0, lastBallVy = 0;
let lastBallSend = 0;
let lastRemoteBallTs = 0;

function showToast(text, ms = 2400) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
}

function popBubble(icon) {
  localBubble = {icon, t: performance.now() / 1000};
}

function toNorm(x, y) {
  const spanY = max(1, world.bottomY - world.topY);
  return {
    nx: clamp(x / max(1, world.width), 0, 1),
    ny: clamp((y - world.topY) / spanY, 0, 1)
  };
}

function fromNorm(nx, ny) {
  return {
    x: clamp(nx, 0, 1) * max(1, world.width),
    y: world.topY + clamp(ny, 0, 1) * max(1, world.bottomY - world.topY)
  };
}

function wsSend(msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function updateOnlineStatus() {
  if (!connected) {
    statusBadge.textContent = '离线模式（单机）';
    return;
  }
  statusBadge.textContent = `局域网在线 ${1 + peers.size} 人`;
}

function updateScoreboard(scores) {
  if (!Array.isArray(scores) || !scores.length) {
    scoreBadge.hidden = true;
    return;
  }
  const top = scores.slice(0, 3).map(s => `${s.petName} ${s.goals}`).join(' · ');
  scoreText.textContent = top;
  scoreBadge.hidden = false;
}

function packLocalState() {
  const a = scene.actor;
  const {nx, ny} = toNorm(a.x, a.y);
  const clip = a.clip || 'idle';
  const cObj = scene.animal.clips[clip];
  const isGait = clip === 'walk' || clip === 'run' || clip === 'jog';
  let progress = 0;
  if (isGait && typeof a.gaitPhase === 'number') {
    progress = ((a.gaitPhase % 1) + 1) % 1;
  } else if (cObj && cObj.duration > 0) {
    progress = (((a.clipTime || 0) % cObj.duration) + cObj.duration) % cObj.duration / cObj.duration;
  }
  const nowSec = performance.now() / 1000;
  const bubble = localBubble && nowSec - localBubble.t < 1.6 ? localBubble.icon : null;
  return {
    nx, ny,
    yaw: a.yaw || 0,
    lift: a.lift || 0,
    clip,
    progress,
    speed: a.speed || 0,
    facKind: activeFacility?.phase === 'using' ? activeFacility.action : null,
    meow: (a.meowTime ?? -1) >= 0 || (a.quackTime ?? -1) >= 0,
    bubble
  };
}

function peerKey(msg) {
  return msg.uuid || msg.profile?.uuid || msg.id;
}

function upsertPeer(key, id, pData, st) {
  const animal = animals.find(a => a.id === pData?.animalId) || animals[0];
  const outfit = readOutfit(animal, pData?.outfit);
  const layer = createDecoration(animal, outfit);
  const pos = st ? fromNorm(st.nx, st.ny) : {x: world.width * 0.5, y: (world.topY + world.bottomY) * 0.52};
  let peer = peers.get(key);
  if (!peer) {
    peer = {
      key, id, uuid: pData?.uuid || key, profile: pData, animal, layer,
      x: pos.x, y: pos.y, yaw: st?.yaw || 0, lift: st?.lift || 0,
      tx: pos.x, ty: pos.y, tyaw: st?.yaw || 0, tlift: st?.lift || 0,
      clip: st?.clip || 'idle', progress: st?.progress || 0,
      facKind: st?.facKind || null, meow: Boolean(st?.meow),
      bubbleIcon: null, bubbleT: 0
    };
    peers.set(key, peer);
  } else {
    peer.id = id;
    peer.profile = pData;
    peer.animal = animal;
    peer.layer = layer;
    if (st) applyPeerState(peer, st);
  }
  updateOnlineStatus();
}

function applyPeerState(peer, st) {
  const pos = fromNorm(st.nx, st.ny);
  peer.tx = pos.x;
  peer.ty = pos.y;
  peer.tyaw = Number(st.yaw) || 0;
  peer.tlift = Number(st.lift) || 0;
  const nextClip = st.clip || 'idle';
  const nextProg = Number.isFinite(Number(st.progress)) ? Number(st.progress) : 0;
  if (nextClip !== peer.clip) {
    peer.clip = nextClip;
    peer.progress = nextProg;
  } else if (Math.abs(nextProg - peer.progress) > 0.35 && Math.abs(nextProg - peer.progress) < 0.65) {
    peer.progress = nextProg;
  }
  peer.remoteSpeed = Number(st.speed) || 0;
  peer.facKind = st.facKind || null;
  peer.meow = Boolean(st.meow);
  if (st.bubble && st.bubble !== peer.bubbleIcon) {
    peer.bubbleIcon = st.bubble;
    peer.bubbleT = performance.now() / 1000;
  } else if (!st.bubble) {
    peer.bubbleIcon = null;
  }
}

// =========================================================
// Core Mechanic 1: Progressive Ball Interest State Machine
// =========================================================
function updateProgressiveBallInterest(dt) {
  if (!profile || mouseControl) return;
  const a = scene.actor;
  const sc = max(0.6, world.scale);

  // Detect fatigue exit from autoPlay -> stroll to a corner facility or warm sunspot to rest!
  if (wasAutoPlaying && !a.autoPlay && a.mode !== 'tennis' && !a.grabbed) {
    wasAutoPlaying = false;
    chasePhase = 'none';
    watchCharge = 0;
    chaseCooldown = world.simTime + 4.5;
    pickRestDestination();
    return;
  }
  wasAutoPlaying = Boolean(a.autoPlay);

  if (a.grabbed || world.dragId !== null || a.mode === 'tennis' || a.autoPlay || celebrateTimer > 0) {
    if (a.autoPlay || a.mode === 'tennis') chasePhase = 'chasing';
    return;
  }

  const ballSpd = hypot(toy.vx, toy.vy);
  const distToBall = hypot(toy.x - a.x, toy.y - a.y);
  const p = profile.personality || buildPersonality({});
  const spec = getBallSpec(ballType);

  if (world.simTime >= chaseCooldown && ballSpd > 55 * sc && distToBall < 480 * sc) {
    // Progressive buildup: faster & closer ball + ball type interest multiplier raises interest smoothly
    const prox = clamp(1 - distToBall / (500 * sc), 0.25, 1);
    const spdFactor = clamp(ballSpd / (260 * sc), 0.35, 1.5);
    const drive = (0.42 + p.playful * 0.45 + p.ballDrive * 0.35) * spec.interestMul;
    watchCharge = min(1, watchCharge + dt * drive * prox * spdFactor * 0.62);
  } else {
    watchCharge = max(0, watchCharge - dt * 0.22);
    if (watchCharge < 0.22 && (chasePhase === 'watching' || chasePhase === 'stalking')) {
      chasePhase = 'none';
      world.speedFactor = 1;
      world.pointer = null;
      if (a.mode === 'sit') scene.selectMode('follow');
    }
  }

  if (watchCharge >= 1.0) {
    // Threshold full -> launch into active ball chase!
    activeFacility = null;
    syncFacilityButtons();
    world.pointer = null;
    world.speedFactor = 1;
    chasePhase = 'chasing';
    watchCharge = 0;
    a.homeX = a.x;
    a.homeY = a.y;
    a.ballInterest = max(a.ballInterest ?? 0.72, 0.92);
    a.autoPlay = true;
    a.returning = false;
    if (a.mode === 'sleep' || a.mode === 'sit') a.mode = 'follow';
  } else if (watchCharge >= 0.66) {
    // Stalking phase: slowly creep closer while locked onto the ball
    if (chasePhase !== 'stalking') {
      chasePhase = 'stalking';
      activeFacility = null;
      syncFacilityButtons();
      scene.selectMode('follow');
    }
    world.speedFactor = 0.48;
    const dx = toy.x - a.x, dy = toy.y - a.y;
    const d = max(1, hypot(dx, dy));
    world.pointer = {x: a.x + (dx / d) * min(d * 0.5, 95 * sc), y: a.y + (dy / d) * min(d * 0.5, 95 * sc)};
  } else if (watchCharge >= 0.34) {
    // Watching phase: sit & intently track the rolling ball with gaze
    if (chasePhase !== 'watching') {
      chasePhase = 'watching';
      activeFacility = null;
      syncFacilityButtons();
      world.pointer = null;
      scene.selectMode('sit');
      popBubble('👀');
    }
    const desired = atan2(toy.x - a.x, toy.y - a.y);
    a.yaw = wrapAngle(a.yaw + wrapAngle(desired - a.yaw) * min(1, dt * 7));
  } else {
    world.speedFactor = 1;
  }
}

// Multi-pet scramble collision: gentle bounce + comic bubble (？/💢) + brief scatter
function updatePetCollisions() {
  const a = scene.actor;
  if (a.grabbed || world.simTime < bumpCooldown) return;
  const sc = max(0.6, world.scale);
  const chasingNow = a.autoPlay || a.mode === 'tennis' || chasePhase === 'stalking';
  if (!chasingNow) return;

  for (const peer of peers.values()) {
    if (peer.facKind === 'hide') continue;
    const dx = a.x - peer.x;
    const dy = a.y - peer.y;
    const d = hypot(dx, dy);
    if (d < 40 * sc && hypot(toy.x - a.x, toy.y - a.y) < 110 * sc) {
      bumpCooldown = world.simTime + 2.8;
      const nx = d > 1 ? dx / d : (Math.random() < 0.5 ? 1 : -1);
      const ny = d > 1 ? dy / d : 0;
      const bounce = world.bounds(a.x + nx * 28 * sc, a.y + ny * 22 * sc);
      a.x = bounce.x;
      a.y = bounce.y;
      a.autoPlay = false;
      a.ballInterest = max(0.15, (a.ballInterest ?? 0.5) - 0.35);
      watchCharge = 0;
      chasePhase = 'none';
      chaseCooldown = world.simTime + 3.2;
      world.speedFactor = 1;
      scene.selectMode('follow');
      world.pointer = world.bounds(a.x + nx * 64 * sc, a.y + ny * 48 * sc);
      popBubble(Math.random() < 0.5 ? '💢' : '？');
      break;
    }
  }
}

// =========================================================
// Core Mechanic 2: Soccer Goal & Celebration
// =========================================================
function handleGoalScored(msg) {
  goalFlash = 1.0;
  updateScoreboard(msg.scores);
  if (goalZone) spawnConfetti(confetti, goalZone.x, goalZone.y - 26 * goalZone.scale);

  // Switch ball type & respawn at the new random position!
  if (msg.ball) {
    if (msg.ball.ballType) ballType = msg.ball.ballType;
    if (typeof msg.ball.colorIdx === 'number') ballColorIdx = msg.ball.colorIdx;
    const bp = fromNorm(msg.ball.nx, msg.ball.ny);
    toy.x = bp.x; toy.y = bp.y;
    toy.vx = 0; toy.vy = 0; toy.spin = 0;
    lastBallVx = 0; lastBallVy = 0;
  }
  const spec = getBallSpec(ballType);
  showToast(`⚽ 进球啦！「${msg.petName}」得 1 分！下一球：${spec.label}（${spec.desc}）`, 3400);

  // Celebratory spin for the scoring pet!
  if (profile && msg.scorerUuid === profile.uuid && !scene.actor.grabbed) {
    activeFacility = null;
    syncFacilityButtons();
    scene.actor.autoPlay = false;
    world.pointer = null;
    popBubble('🎉');
    celebrateTimer = 2.2;
    scene.selectMode('follow');
    if (scene.animal.clips.purr360) scene.actor.clip = 'purr360';
    else if (scene.animal.clips.spin) scene.actor.clip = 'spin';
  }
}

// =========================================================
// Core Mechanic 3: Facility & Moving Sunspot Spot-Jostling
// =========================================================
function isSpotOccupiedByPeer(x, y, radius) {
  for (const peer of peers.values()) {
    if (hypot(peer.x - x, peer.y - y) < radius) return peer;
  }
  return null;
}

function pickRestDestination() {
  const lazy = profile?.personality?.lazy ?? 0.5;
  const choices = [
    {id: 'sunspot', w: 0.34 + lazy * 0.25},
    {id: 'catBed', w: 0.24 + lazy * 0.40},
    {id: 'catHouse', w: 0.18 + lazy * 0.30},
    {id: 'waterBowl', w: 0.22},
    {id: 'foodBowl', w: 0.24}
  ];
  const sum = choices.reduce((s, c) => s + c.w, 0);
  let r = Math.random() * sum;
  for (const c of choices) {
    r -= c.w;
    if (r <= 0) { goToFacility(c.id, false); return; }
  }
}

function goToFacility(facId, announce = true) {
  if (facId === 'sunspot') {
    activeFacility = {id: 'sunspot', action: 'sun', phase: 'walk', timer: 0};
    scene.actor.autoPlay = false;
    scene.actor.returning = false;
    chasePhase = 'none';
    watchCharge = 0;
    world.speedFactor = 1;
    scene.selectMode('follow');
    syncFacilityButtons();
    return;
  }
  const fac = facilities.find(f => f.id === facId);
  if (!fac) return;
  activeFacility = {id: fac.id, action: fac.action, phase: 'walk', timer: 0};
  scene.actor.autoPlay = false;
  scene.actor.returning = false;
  chasePhase = 'none';
  watchCharge = 0;
  world.speedFactor = 1;
  scene.selectMode('follow');
  world.pointer = {x: fac.spotX, y: fac.spotY};
  syncFacilityButtons();
  if (announce && profile) showToast(`🐾 ${profile.petName} 正在前往${fac.label}...`, 1500);
}

function syncFacilityButtons() {
  for (const btn of facilityBar.querySelectorAll('.fac-btn')) {
    btn.classList.toggle('active', activeFacility?.id === btn.dataset.fac);
  }
}

function updateFacilityLogic(dt, sunspot) {
  const a = scene.actor;
  if (a.grabbed || a.mode === 'tennis' || a.autoPlay || chasePhase !== 'none' || celebrateTimer > 0) {
    if (activeFacility) {
      activeFacility = null;
      syncFacilityButtons();
    }
    return;
  }

  if (activeFacility) {
    const sc = max(0.6, world.scale);
    const isSun = activeFacility.id === 'sunspot';
    const fac = isSun ? sunspot : facilities.find(f => f.id === activeFacility.id);
    if (!fac) { activeFacility = null; return; }
    const isBowl = fac.action === 'drink' || fac.action === 'eat';

    if (activeFacility.phase === 'walk') {
      if (isBowl) {
        world.pointer = {x: fac.x, y: fac.y};
        const dist = hypot(fac.x - a.x, fac.y - a.y);
        if (dist < 56 * sc && a.speed < 28 * sc) {
          // Spot jostling check if another pet is already at this bowl!
          const rival = isSpotOccupiedByPeer(fac.x, fac.y, 46 * sc);
          if (rival) {
            const p = profile?.personality || buildPersonality({});
            const winRoll = 0.45 + p.playful * 0.25 + (1 - p.lazy) * 0.15;
            if (Math.random() > winRoll) {
              popBubble('💦');
              activeFacility = null;
              syncFacilityButtons();
              world.pointer = world.bounds(a.x - 62 * sc, a.y - 24 * sc);
              return;
            }
            popBubble('✨');
          }
          world.pointer = null;
          activeFacility.phase = 'using';
          activeFacility.timer = 0;
          activeFacility.targetYaw = atan2(fac.x - a.x, fac.y - a.y);
          scene.selectMode('eat');
        }
      } else {
        const tx = isSun ? fac.x : fac.spotX;
        const ty = isSun ? fac.y : fac.spotY;
        const dx = tx - a.x, dy = ty - a.y;
        const dist = hypot(dx, dy);
        if (dist < (isSun ? 28 : 18) * sc || (a.speed < 6 && dist < 52 * sc && activeFacility.timer > 0.6)) {
          // Spot jostling check for catBed / sunspot!
          const rival = isSpotOccupiedByPeer(tx, ty, 38 * sc);
          if (rival && (isSun || fac.id === 'catBed')) {
            const p = profile?.personality || buildPersonality({});
            const winRoll = 0.45 + p.playful * 0.25 + (1 - p.lazy) * 0.15;
            if (Math.random() > winRoll) {
              popBubble('💦');
              activeFacility = null;
              syncFacilityButtons();
              const nx = dist > 1 ? -dx / dist : 1;
              const ny = dist > 1 ? -dy / dist : 0;
              world.pointer = world.bounds(a.x + nx * 68 * sc, a.y + ny * 54 * sc);
              return;
            }
            popBubble('✨');
          }
          world.pointer = null;
          activeFacility.phase = 'using';
          activeFacility.timer = 0;
          activeFacility.targetYaw = fac.action === 'hide' ? fac.faceYaw : a.yaw;
          scene.selectMode((fac.action === 'sleep' || isSun) ? (isSun ? 'sit' : 'sleep') : 'sit');
        } else {
          activeFacility.timer += dt;
          const nx = dist > 1 ? dx / dist : 0;
          const ny = dist > 1 ? dy / dist : 0;
          world.pointer = {x: tx + nx * 44 * sc, y: ty + ny * 44 * sc};
        }
      }
    } else {
      activeFacility.timer += dt;
      const desiredYaw = activeFacility.targetYaw ?? a.yaw;
      a.yaw = wrapAngle(a.yaw + wrapAngle(desiredYaw - a.yaw) * min(1, dt * 6));
      if (isSun && hypot(sunspot.x - a.x, sunspot.y - a.y) > 76 * sc) {
        // Sunspot drifted away -> follow the sun!
        activeFacility.phase = 'walk';
        scene.selectMode('follow');
      } else if (isBowl && activeFacility.timer > 4.5) {
        a.ballInterest = clamp((a.ballInterest ?? 0.6) + 0.18, 0, 1);
        activeFacility = null;
        scene.selectMode('follow');
        syncFacilityButtons();
      } else if (!isBowl && activeFacility.timer > 18) {
        activeFacility = null;
        scene.selectMode('follow');
        syncFacilityButtons();
      }
    }
    return;
  }

  // Autonomous visit to a corner facility or moving sunspot during calm idle (only in 自由行动 mode)
  if (!mouseControl && world.simTime > nextAutoFacTime && !world.pointer && a.speed < 8 && (a.mode === 'follow' || a.mode === 'sit')) {
    const lazy = profile?.personality?.lazy ?? 0.5;
    nextAutoFacTime = world.simTime + mix(18, 10, lazy) + Math.random() * 14;
    if (Math.random() < 0.48 + lazy * 0.25 && facilities.length) {
      pickRestDestination();
    }
  }
}

// =========================================================
// Core Mechanic 4: Timed Roomba Patrol Physics
// =========================================================
function startRoomba(rb) {
  const sPos = fromNorm(rb.startX, rb.startY);
  const ePos = fromNorm(rb.endX, rb.endY);
  roomba = {
    ...rb,
    elapsed: 0,
    x: sPos.x,
    y: sPos.y,
    angle: atan2(ePos.y - sPos.y, ePos.x - sPos.x),
    hitPetCooldown: 0
  };
  showToast('🤖 扫地机器人出动巡逻啦！', 2200);
}

function updateRoomba(dt) {
  if (!roomba) return;
  roomba.elapsed += dt;
  const t = roomba.elapsed / max(1, roomba.duration);
  if (t >= 1) { roomba = null; return; }

  const sPos = fromNorm(roomba.startX, roomba.startY);
  const ePos = fromNorm(roomba.endX, roomba.endY);
  const prevX = roomba.x, prevY = roomba.y;
  roomba.x = mix(sPos.x, ePos.x, t);
  roomba.y = mix(sPos.y, ePos.y, t);
  const rvx = (roomba.x - prevX) / max(0.008, dt);
  const rvy = (roomba.y - prevY) / max(0.008, dt);
  const sc = max(0.6, world.scale);

  // Push tennis ball if in path (with cooldown so it pushes once cleanly per contact)
  roomba.hitBallCooldown = max(0, (roomba.hitBallCooldown || 0) - dt);
  const bdx = toy.x - roomba.x, bdy = toy.y - roomba.y;
  const bDist = hypot(bdx, bdy);
  if (world.dragId === null && bDist < 48 * sc && roomba.hitBallCooldown <= 0) {
    roomba.hitBallCooldown = 0.45;
    const nx = bDist > 1 ? bdx / bDist : cos(roomba.angle);
    const ny = bDist > 1 ? bdy / bDist : sin(roomba.angle);
    toy.vx = rvx * 1.3 + nx * 210 * sc;
    toy.vy = rvy * 1.3 + ny * 180 * sc;
    toy.spin += (Math.random() - 0.5) * 10;
    lastBallVx = toy.vx;
    lastBallVy = toy.vy;
    broadcastBall(true, lastBallTouchUuid);
  }

  // Nudge local pet out of the way and interrupt current state!
  const a = scene.actor;
  roomba.hitPetCooldown = max(0, roomba.hitPetCooldown - dt);
  const pdx = a.x - roomba.x, pdy = a.y - roomba.y;
  const pDist = hypot(pdx, pdy);
  if (!a.grabbed && pDist < 58 * sc && roomba.hitPetCooldown <= 0) {
    roomba.hitPetCooldown = 1.6;
    activeFacility = null;
    syncFacilityButtons();
    a.autoPlay = false;
    watchCharge = 0;
    chasePhase = 'none';
    world.speedFactor = 1;
    scene.selectMode('follow');
    const nx = pDist > 1 ? pdx / pDist : 0;
    const ny = pDist > 1 ? pdy / pDist : 1;
    world.pointer = world.bounds(a.x + nx * 95 * sc, a.y + ny * 85 * sc);
    popBubble(Math.random() < 0.5 ? '💦' : '？');
  }
}

// =========================================================
// Core Mechanic 5: Soundwave Disruption & Props Reaction
// =========================================================
function emitSoundwave(x, y, kind) {
  soundwaves.push({x, y, kind, t: performance.now() / 1000});
}

function handleIncomingSoundwave(msg) {
  const pos = fromNorm(msg.nx, msg.ny);
  emitSoundwave(pos.x, pos.y, msg.kind);
  const a = scene.actor;
  if (a.grabbed) return;
  const sc = max(0.6, world.scale);
  if (hypot(pos.x - a.x, pos.y - a.y) < 230 * sc) {
    // Interrupt watching / stalking / resting and turn toward the caller!
    if (chasePhase === 'watching' || chasePhase === 'stalking') {
      watchCharge = 0;
      chasePhase = 'none';
      chaseCooldown = world.simTime + 2.4;
      world.speedFactor = 1;
      world.pointer = null;
      scene.selectMode('follow');
    } else if (activeFacility?.phase === 'using') {
      activeFacility = null;
      syncFacilityButtons();
      scene.selectMode('follow');
    }
    a.yaw = atan2(pos.x - a.x, pos.y - a.y);
    popBubble('？');
  }
}

function handleSpawnedProp(prop) {
  if (prop.kind === 'feed') {
    showToast(`🍖 ${prop.ownerName} 给猫粮碗加餐啦！`, 2200);
    // Hungry/idle pets may walk over to eat (only in 自由行动 mode)
    if (!mouseControl && !scene.actor.grabbed && !scene.actor.autoPlay && Math.random() < 0.65) {
      goToFacility('foodBowl', false);
    }
    return;
  }
  activeProps.push(prop);
  if (activeProps.length > 4) activeProps.shift();
  const label = prop.kind === 'box' ? '空纸箱' : '逗猫棒';
  showToast(`✨ ${prop.ownerName} 放出了一个${label}！`, 2000);
  // Curious pets walk over to investigate the new toy/box (only in 自由行动 mode)
  const a = scene.actor;
  if (!mouseControl && !a.grabbed && !a.autoPlay && Math.random() < 0.72) {
    const pos = fromNorm(prop.nx, prop.ny);
    activeFacility = null;
    syncFacilityButtons();
    chasePhase = 'none';
    watchCharge = 0;
    world.speedFactor = 1;
    scene.selectMode('follow');
    world.pointer = world.bounds(pos.x, pos.y);
    popBubble('👀');
  }
}

// =========================================================
// WebSocket Networking
// =========================================================
function connectLan() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  try {
    ws = new WebSocket(`${proto}//${location.host}`);
  } catch {
    connected = false;
    updateOnlineStatus();
    return;
  }

  ws.onopen = () => {
    connected = true;
    updateOnlineStatus();
    if (profile) wsSend({type: 'join', profile, state: packLocalState()});
  };

  ws.onmessage = ev => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.type === 'welcome') {
      myId = msg.id;
      if (msg.roomEpoch) roomEpoch = msg.roomEpoch;
      if (Array.isArray(msg.urls) && msg.urls.length) lanUrls = msg.urls;
      if (Array.isArray(msg.scores)) updateScoreboard(msg.scores);
      if (Array.isArray(msg.props)) activeProps = msg.props;
      peers.clear();
      for (const p of msg.peers || []) upsertPeer(peerKey(p), p.id, p.profile, p.state);
      if (msg.ball) {
        if (msg.ball.ballType) ballType = msg.ball.ballType;
        if (typeof msg.ball.colorIdx === 'number') ballColorIdx = msg.ball.colorIdx;
        const bp = fromNorm(msg.ball.nx, msg.ball.ny);
        toy.x = bp.x; toy.y = bp.y;
        toy.vx = (msg.ball.nvx || 0) * max(1, world.width);
        toy.vy = (msg.ball.nvy || 0) * max(1, world.bottomY - world.topY);
        toy.spin = msg.ball.spin || 0;
        lastBallTouchUuid = msg.ball.hitterUuid || lastBallTouchUuid;
        lastBallVx = toy.vx; lastBallVy = toy.vy;
      }
      updateOnlineStatus();
    } else if (msg.type === 'peer_profile') {
      const key = peerKey(msg);
      if (profile?.uuid && key === profile.uuid) return;
      const existed = peers.has(key);
      upsertPeer(key, msg.id, msg.profile, msg.state);
      if (!existed && msg.profile?.petName) {
        showToast(`🐾 ${msg.profile.username} 带着「${msg.profile.petName}」加入了游乐场！`);
      }
    } else if (msg.type === 'peer_state') {
      const peer = peers.get(peerKey(msg)) || peers.get(msg.id);
      if (peer && msg.state) applyPeerState(peer, msg.state);
    } else if (msg.type === 'peer_leave') {
      const key = peerKey(msg);
      const leaving = peers.get(key) || peers.get(msg.id);
      if (leaving && leaving.id === msg.id) {
        peers.delete(leaving.key);
        updateOnlineStatus();
        if (leaving.profile?.petName) showToast(`👋 ${leaving.profile.petName} 离开了游乐场`);
      }
    } else if (msg.type === 'ball' && msg.ball) {
      const b = msg.ball;
      if (b.ballType) ballType = b.ballType;
      if (typeof b.colorIdx === 'number') ballColorIdx = b.colorIdx;
      const bp = fromNorm(b.nx, b.ny);
      const spanY = max(1, world.bottomY - world.topY);
      toy.x = bp.x;
      toy.y = bp.y;
      toy.vx = (b.nvx || 0) * max(1, world.width);
      toy.vy = (b.nvy || 0) * spanY;
      toy.spin = b.spin || 0;
      if (b.hitterUuid) lastBallTouchUuid = b.hitterUuid;
      lastBallVx = toy.vx;
      lastBallVy = toy.vy;
      lastRemoteBallTs = performance.now();
      // Fast ball nudges progressive interest upward smoothly
      if (b.fast && world.simTime >= chaseCooldown) {
        watchCharge = min(1, watchCharge + 0.38);
      }
    } else if (msg.type === 'goal_scored') {
      handleGoalScored(msg);
    } else if (msg.type === 'roomba' && msg.roomba) {
      startRoomba(msg.roomba);
    } else if (msg.type === 'soundwave') {
      handleIncomingSoundwave(msg);
    } else if (msg.type === 'prop' && msg.prop) {
      handleSpawnedProp(msg.prop);
    } else if (msg.type === 'prop_move') {
      const pr = activeProps.find(p => p.id === msg.id);
      if (pr) {
        pr.nx = msg.nx;
        pr.ny = msg.ny;
      }
    }
  };

  ws.onclose = () => {
    connected = false;
    updateOnlineStatus();
    setTimeout(connectLan, 2500);
  };
}

function broadcastBall(fast = false, hitterUuid = profile?.uuid || null) {
  const spanY = max(1, world.bottomY - world.topY);
  const {nx, ny} = toNorm(toy.x, toy.y);
  if (hitterUuid) lastBallTouchUuid = hitterUuid;
  wsSend({
    type: 'ball',
    nx, ny,
    nvx: toy.vx / max(1, world.width),
    nvy: toy.vy / spanY,
    spin: toy.spin || 0,
    hitterUuid,
    fast
  });
}

// =========================================================
// UI Wiring
// =========================================================
const HIDDEN_ACTIONS = new Set(['paw', 'roll']);

function rebuildActionBar() {
  actionBar.replaceChildren();
  for (const [id, label] of scene.animal.actions) {
    if (HIDDEN_ACTIONS.has(id)) continue;
    const btn = document.createElement('button');
    btn.className = 'act-btn';
    btn.dataset.mode = id;
    if (id === 'follow') {
      btn.textContent = mouseControl ? '🖱️ 鼠标操作' : '🐾 自由行动';
      btn.title = '点击切换 自由行动 / 鼠标操作';
      btn.onclick = () => {
        mouseControl = !mouseControl;
        activeFacility = null;
        chasePhase = 'none';
        watchCharge = 0;
        world.speedFactor = 1;
        syncFacilityButtons();
        if (!mouseControl) {
          world.pointer = null;
          showToast('🐾 已切换为「自由行动」：宠物将自主玩耍与休息', 1800);
        } else {
          scene.actor.autoPlay = false;
          scene.actor.returning = false;
          world.pointer = null;
          showToast('🖱️ 已切换为「鼠标操作」：点地板走位，点球冲上去拍球射门！', 2400);
        }
        scene.selectMode('follow');
        syncActionButtons();
      };
    } else {
      btn.textContent = label;
      btn.onclick = () => {
        activeFacility = null;
        syncFacilityButtons();
        scene.selectMode(id);
        syncActionButtons();
        // Meow / Quack emits a playful soundwave that interrupts nearby pets!
        if (id === 'meow' || id === 'quack') {
          const a = scene.actor;
          emitSoundwave(a.x, a.y, id);
          const {nx, ny} = toNorm(a.x, a.y);
          wsSend({type: 'soundwave', nx, ny, kind: id});
        }
      };
    }
    actionBar.append(btn);
  }
  syncActionButtons();
}

function syncActionButtons() {
  for (const btn of actionBar.children) {
    if (btn.dataset.mode === 'follow') {
      btn.textContent = mouseControl ? '🖱️ 鼠标操作' : '🐾 自由行动';
      btn.setAttribute('aria-pressed', String(mouseControl));
    } else {
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === scene.actor.mode));
    }
  }
}

function applyProfile(nextProfile) {
  profile = nextProfile;
  const entry = animals.find(a => a.id === profile.animalId) || animals[0];
  scene.switchAnimal(entry);
  scene.setPersonality(profile.personality);
  localLayer = createDecoration(entry, readOutfit(entry, profile.outfit));
  hudPetName.textContent = profile.petName;
  rebuildActionBar();
  wsSend({type: 'profile', profile, state: packLocalState()});
}

function openInlineRename() {
  if (!profile) return;
  inlineRenameInput.value = profile.petName;
  petNameBadge.hidden = true;
  inlineRenameBox.hidden = false;
  inlineRenameInput.focus();
  inlineRenameInput.select();
}

function closeInlineRename(commit) {
  if (commit && profile) {
    const nextName = inlineRenameInput.value.trim().slice(0, 16);
    if (nextName && nextName !== profile.petName) {
      profile.petName = nextName;
      saveProfile(profile);
      hudPetName.textContent = nextName;
      wsSend({type: 'profile', profile, state: packLocalState()});
      showToast(`✨ 宠物已改名为「${nextName}」`);
    }
  }
  inlineRenameBox.hidden = true;
  petNameBadge.hidden = false;
}

petNameBadge.onclick = openInlineRename;
inlineRenameSave.onclick = () => closeInlineRename(true);
inlineRenameCancel.onclick = () => closeInlineRename(false);
inlineRenameInput.onkeydown = e => {
  if (e.key === 'Enter') closeInlineRename(true);
  else if (e.key === 'Escape') closeInlineRename(false);
};

const onboarding = createOnboarding(p => {
  applyProfile(p);
  if (connected) wsSend({type: 'join', profile: p, state: packLocalState()});
});

editProfileBtn.onclick = () => onboarding.open(profile, {firstTime: false});

addBotBtn.onclick = () => {
  if (!connected) { showToast('需连接局域网服务器才能添加电脑玩家'); return; }
  wsSend({type: 'add_bot'});
};
removeBotBtn.onclick = () => {
  if (!connected) return;
  wsSend({type: 'remove_bot'});
};

for (const btn of facilityBar.querySelectorAll('.fac-btn')) {
  btn.onclick = () => goToFacility(btn.dataset.fac, true);
}

for (const btn of toyBar.querySelectorAll('.fac-btn')) {
  btn.onclick = () => {
    const kind = btn.dataset.prop;
    if (kind === 'roomba') {
      if (connected) wsSend({type: 'trigger_roomba'});
      else startRoomba({id: 'local', startX: -0.06, startY: 0.45, endX: 1.06, endY: 0.55, duration: 8});
      return;
    }
    const nx = 0.34 + Math.random() * 0.34;
    const ny = 0.36 + Math.random() * 0.32;
    if (connected) {
      wsSend({type: 'spawn_prop', kind, nx, ny});
    } else {
      handleSpawnedProp({
        id: 'lp' + Date.now(), kind, nx, ny,
        ownerName: profile?.petName || '你',
        createdAt: Date.now(), expiresAt: Date.now() + 20000
      });
    }
  };
}

shareUrlBtn.onclick = async () => {
  const best = lanUrls.find(u => !u.includes('localhost')) || lanUrls[0] || location.origin;
  try {
    await navigator.clipboard.writeText(best);
    showToast(`📋 已复制局域网地址：${best}`, 3200);
  } catch {
    showToast(`🌐 局域网地址：${best}`, 4200);
  }
};

// =========================================================
// Rendering
// =========================================================
function drawNameTag(ctx, x, y, petName, ownerName, isSelf, scale) {
  const s = max(0.75, min(1.15, scale));
  ctx.save();
  const mainText = petName || '小宠物';
  const subText = !isSelf && ownerName ? ` · ${ownerName}` : '';
  const fullText = mainText + subText;

  ctx.font = `800 ${Math.round(13.5 * s)}px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.88)';
  ctx.strokeText(fullText, x, y);
  ctx.fillStyle = isSelf ? '#5a3c28' : '#4a647a';
  ctx.fillText(fullText, x, y);
  ctx.restore();
}

function renderAll(nowSec, dt, sunspot) {
  const {width, height, scale} = viewport;
  ctx.clearRect(0, 0, width, height);

  // 1. Cozy room backdrop + moving sunspot + soccer goal + 4 corner facilities
  drawPlaygroundBackdrop(ctx, world, nowSec);
  drawMovingSunspot(ctx, sunspot, nowSec);
  if (goalZone) drawGoal(ctx, goalZone, goalFlash);
  drawFacilities(ctx, facilities, nowSec, hoveredFacId, {deferCatHouseFront: true});

  // Prune expired props & draw active wand/box props
  const nowMs = Date.now();
  activeProps = activeProps.filter(p => p.expiresAt > nowMs);
  drawProps(ctx, activeProps, fromNorm, scale, nowSec);

  // Soundwave rings
  drawSoundwaves(ctx, soundwaves, nowSec, scale);

  // 2. Tap ripple
  const {ripple, simTime, dragId} = world;
  if (ripple && simTime - ripple.t < 0.55) {
    const t = (simTime - ripple.t) / 0.55;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = '#80b4de38';
    ctx.strokeStyle = '#6194c0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(ripple.x, ripple.y, 8 + 28 * t, 5 + 18 * t, 0, 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // 3. Tennis ball feathered soft ground shadow
  const bScale = min(1.08, scale * 0.86);
  const liftY = dragId !== null ? 6 * bScale : 0;
  const sRx = 27 * bScale * (dragId !== null ? 0.86 : 1);
  const sRy = 8.5 * bScale;
  const sAlpha = dragId !== null ? 0.26 : 0.46;
  ctx.save();
  ctx.translate(toy.x - 3 * bScale, toy.y + 20 * bScale);
  ctx.scale(sRx, sRy);
  const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  sg.addColorStop(0, `rgba(54, 34, 18, ${sAlpha})`);
  sg.addColorStop(0.55, `rgba(54, 34, 18, ${sAlpha * 0.56})`);
  sg.addColorStop(1, 'rgba(54, 34, 18, 0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();

  const catHouse = facilities.find(f => f.id === 'catHouse');
  const localHiding = activeFacility?.phase === 'using' && activeFacility.action === 'hide';

  // 4. Pets hiding inside catHouse cave
  const hidingNameTags = [];
  const la = scene.actor;
  const localPose = scene.pose;
  const drawInCave = drawFn => {
    if (!catHouse) { drawFn(); return; }
    ctx.save();
    ctx.beginPath();
    const cx = catHouse.x, cy = catHouse.y, cs = catHouse.scale;
    ctx.moveTo(cx + 0 * cs, cy + 36 * cs);
    ctx.lineTo(cx + 0 * cs, cy + 12 * cs);
    ctx.quadraticCurveTo(cx + 0 * cs, cy - 10 * cs, cx + 18 * cs, cy - 11 * cs);
    ctx.quadraticCurveTo(cx + 35 * cs, cy - 12 * cs, cx + 35 * cs, cy + 6 * cs);
    ctx.lineTo(cx + 35 * cs, cy + 28 * cs);
    ctx.closePath();
    ctx.clip();
    drawFn();
    ctx.restore();
  };
  if (localHiding) {
    drawInCave(() => {
      const hx = catHouse ? catHouse.x + 17 * catHouse.scale : la.x;
      const hy = catHouse ? catHouse.y + 30 * catHouse.scale : la.y;
      scene.animal.draw(ctx, hx, hy, scale * 0.62, localPose, false, localLayer);
    });
    if (catHouse) {
      hidingNameTags.push(() => drawNameTag(ctx, catHouse.x + 12 * catHouse.scale, catHouse.y - 54 * catHouse.scale, profile?.petName || scene.animal.label, profile?.username, true, scale));
    }
  }
  for (const peer of peers.values()) {
    if (peer.facKind === 'hide') {
      const clipName = peer.animal.clips[peer.clip] ? peer.clip : 'sit';
      const rp = peer.animal.sample(clipName, peer.progress, peer.yaw);
      drawInCave(() => {
        const hx = catHouse ? catHouse.x + 17 * catHouse.scale : peer.x;
        const hy = catHouse ? catHouse.y + 30 * catHouse.scale : peer.y;
        peer.animal.draw(ctx, hx, hy, scale * 0.62, rp, false, peer.layer);
      });
      if (catHouse) {
        hidingNameTags.push(() => drawNameTag(ctx, catHouse.x + 12 * catHouse.scale, catHouse.y - 54 * catHouse.scale, peer.profile?.petName, peer.profile?.username, false, scale));
      }
    }
  }
  if (catHouse) drawCatHouseFront(ctx, catHouse, hoveredFacId === 'catHouse');
  for (const drawTag of hidingNameTags) drawTag();

  // 5. Depth-sort remaining pets, Roomba, and tennis ball by ground Y
  const drawables = [];
  drawables.push({
    y: toy.y + 17 * scale,
    draw: () => drawArenaBall(ctx, toy.x, toy.y - liftY, bScale, toy.spin, ballType, ballColorIdx)
  });

  if (roomba) {
    drawables.push({
      y: roomba.y + 10 * scale,
      draw: () => drawRoomba(ctx, roomba, scale, nowSec)
    });
  }

  if (!localHiding) {
    drawables.push({
      y: la.y,
      draw: () => {
        scene.animal.draw(ctx, la.x, la.y, scale, localPose, false, localLayer);
        const headH = (scene.animal.species === '猫' ? 84 : 74) * scale + (la.lift || 0) * scale * 0.927;
        drawNameTag(ctx, la.x, la.y - headH, profile?.petName || scene.animal.label, profile?.username, true, scale);
        if (localBubble) drawEmoteBubble(ctx, la.x, la.y - headH, localBubble.icon, nowSec - localBubble.t, scale);
      }
    });
  }

  for (const peer of peers.values()) {
    if (peer.facKind === 'hide') continue;
    drawables.push({
      y: peer.y,
      draw: () => {
        const clipName = peer.renderClip && peer.animal.clips[peer.renderClip]
          ? peer.renderClip
          : (peer.animal.clips[peer.clip] ? peer.clip : 'idle');
        const rp = peer.animal.sample(clipName, peer.progress || 0, peer.yaw);
        if (peer.lift > 0.5 && 'lift' in rp) rp.lift = peer.lift;
        peer.animal.draw(ctx, peer.x, peer.y, scale, rp, false, peer.layer);
        const headH = (peer.animal.species === '猫' ? 84 : 74) * scale + (peer.lift || 0) * scale * 0.927;
        drawNameTag(ctx, peer.x, peer.y - headH, peer.profile?.petName, peer.profile?.username, false, scale);
        if (peer.bubbleIcon) drawEmoteBubble(ctx, peer.x, peer.y - headH, peer.bubbleIcon, nowSec - peer.bubbleT, scale);
      }
    });
  }

  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  // 6. Confetti on top of everything
  updateAndDrawConfetti(ctx, confetti, dt);
}

function resize() {
  const width = innerWidth, height = innerHeight;
  const dpr = min(devicePixelRatio || 1, 2);
  field.width = width * dpr;
  field.height = height * dpr;
  field.style.width = width + 'px';
  field.style.height = height + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const topPad = 68;
  const botPad = 76;
  const scale = min(1.38, width / 300, (height - topPad - botPad) / 170);
  scene.resize(width, height, scale, topPad + scale * 88, height - botPad - scale * 22);
  viewport = {width, height, scale};
  facilities = getFacilities(world);
  goalZone = getGoalZone(world);
}

function hitActiveProp(x, y) {
  const sc = max(0.6, world.scale);
  for (let i = activeProps.length - 1; i >= 0; i--) {
    const pr = activeProps[i];
    const pos = fromNorm(pr.nx, pr.ny);
    if (hypot(x - pos.x, y - pos.y) < 38 * sc) return pr;
  }
  return null;
}

function syncCursor(x, y) {
  const fac = hitFacility(facilities, x, y);
  const prop = hitActiveProp(x, y);
  const onBall = hypot(x - toy.x, y - toy.y) < 46;
  hoveredFacId = fac ? fac.id : null;
  const canGrab = scene.canGrabPet(x, y) || scene.inPetHover(x, y) || Boolean(prop);
  field.classList.toggle('grabbable', canGrab && !draggingProp);
  field.classList.toggle('grabbing', world.grabId !== null || Boolean(draggingProp));
  field.classList.toggle('pointer', !canGrab && world.grabId === null && !draggingProp && (Boolean(fac) || (mouseControl && onBall)));
}

field.onpointermove = e => {
  if (draggingProp && e.pointerId === draggingProp.pointerId) {
    const {nx, ny} = toNorm(e.clientX, e.clientY);
    draggingProp.prop.nx = clamp(nx, 0.08, 0.92);
    draggingProp.prop.ny = clamp(ny, 0.14, 0.88);
    // Wiggling a cat wand lures our pet toward it!
    if (draggingProp.prop.kind === 'wand' && !scene.actor.grabbed && !scene.actor.autoPlay) {
      activeFacility = null;
      syncFacilityButtons();
      scene.selectMode('follow');
      world.pointer = world.bounds(e.clientX, e.clientY);
    }
    if (performance.now() - draggingProp.lastSend > 50) {
      draggingProp.lastSend = performance.now();
      wsSend({type: 'move_prop', id: draggingProp.prop.id, nx: draggingProp.prop.nx, ny: draggingProp.prop.ny});
    }
    syncCursor(e.clientX, e.clientY);
    return;
  }
  if (world.grabId !== null) {
    scene.move(e.clientX, e.clientY, performance.now(), e.pointerId);
  } else {
    // Keep head-petting & grab detection alive without auto-steering world.pointer on passive hover
    const prevPtr = world.pointer;
    scene.move(e.clientX, e.clientY, performance.now(), e.pointerId);
    world.pointer = prevPtr;
  }
  syncCursor(e.clientX, e.clientY);
};

field.onpointerdown = e => {
  if (e.button !== 0) return;
  // 1. Players can grab & drag entertainment props (逗猫棒 / 空纸箱)
  const prop = hitActiveProp(e.clientX, e.clientY);
  if (prop) {
    draggingProp = {prop, pointerId: e.pointerId, lastSend: 0};
    field.setPointerCapture(e.pointerId);
    syncCursor(e.clientX, e.clientY);
    return;
  }
  // 2. Corner interactive facilities
  const fac = hitFacility(facilities, e.clientX, e.clientY);
  if (fac && !scene.canGrabPet(e.clientX, e.clientY)) {
    goToFacility(fac.id, true);
    return;
  }
  // 3. Clicking the ball:
  //    - In 鼠标操作 mode: command our pet to sprint straight to the ball and swat it!
  //    - In 自由行动 mode: players cannot drag/control the goal ball directly.
  if (hypot(e.clientX - toy.x, e.clientY - toy.y) < 46 && !scene.canGrabPet(e.clientX, e.clientY)) {
    if (mouseControl) {
      activeFacility = null;
      chasePhase = 'none';
      world.speedFactor = 1;
      syncFacilityButtons();
      world.ripple = {x: toy.x, y: toy.y, t: world.simTime};
      scene.selectMode('tennis');
      syncActionButtons();
      return;
    }
    showToast('⚽ 自由行动下由萌宠自己踢球，切到「鼠标操作」可指挥宠物去拍球！', 2400);
    return;
  }
  // 4. In 自由行动 mode: floor clicks attract the pet ONLY if it doesn't already have an active goal
  if (!mouseControl && !scene.canGrabPet(e.clientX, e.clientY)) {
    const a = scene.actor;
    const sc = max(0.6, world.scale);
    const walkingToTarget = world.pointer && hypot(world.pointer.x - a.x, world.pointer.y - a.y) > 52 * sc;
    const hasGoal = Boolean(activeFacility) || a.autoPlay || a.mode === 'tennis'
      || chasePhase !== 'none' || celebrateTimer > 0 || walkingToTarget;
    world.ripple = {x: e.clientX, y: e.clientY, t: world.simTime};
    if (!hasGoal) {
      scene.selectMode('follow');
      world.pointer = world.bounds(e.clientX, e.clientY);
      syncActionButtons();
    }
    return;
  }
  // 5. In 鼠标操作 mode (or grabbing pet): full direct user control!
  activeFacility = null;
  chasePhase = 'none';
  world.speedFactor = 1;
  syncFacilityButtons();
  if (scene.canGrabPet(e.clientX, e.clientY)) {
    if (scene.press(e.clientX, e.clientY, performance.now(), e.pointerId)) {
      field.setPointerCapture(e.pointerId);
    }
  } else {
    scene.selectMode('follow');
    world.pointer = world.bounds(e.clientX, e.clientY);
    world.ripple = {x: e.clientX, y: e.clientY, t: world.simTime};
  }
  syncCursor(e.clientX, e.clientY);
  syncActionButtons();
};

field.onpointerup = field.onpointercancel = e => {
  if (draggingProp && e.pointerId === draggingProp.pointerId) {
    wsSend({type: 'move_prop', id: draggingProp.prop.id, nx: draggingProp.prop.nx, ny: draggingProp.prop.ny});
    draggingProp = null;
    syncCursor(e.clientX, e.clientY);
    return;
  }
  scene.release(performance.now(), e.pointerId);
  syncCursor(e.clientX, e.clientY);
};

window.addEventListener('resize', resize);
resize();

if (profile) {
  applyProfile(profile);
} else {
  rebuildActionBar();
  onboarding.open(null, {firstTime: true});
}

fetch('/api/info').then(r => r.json()).then(d => {
  if (Array.isArray(d.urls) && d.urls.length) lanUrls = d.urls;
}).catch(() => {});
connectLan();

// Main simulation + render loop
let lastTs = 0;
function loop(ts) {
  if (!lastTs) lastTs = ts;
  const dt = min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  const nowSec = ts / 1000;
  const roomTime = (Date.now() - roomEpoch) / 1000;
  const sunspot = getMovingSunspot(world, roomTime);

  if (goalFlash > 0) goalFlash = max(0, goalFlash - dt * 1.4);
  if (celebrateTimer > 0) {
    celebrateTimer = max(0, celebrateTimer - dt);
    if (celebrateTimer === 0) scene.selectMode('follow');
  }

  scene.advance(dt);
  if (mouseControl && scene.actor.autoPlay) {
    scene.actor.autoPlay = false;
    scene.actor.returning = false;
  }
  updateRoomba(dt);
  updateProgressiveBallInterest(dt);
  updatePetCollisions();
  updateFacilityLogic(dt, sunspot);
  syncActionButtons();

  // Detect ONLY genuine local pet kicks (speed actually increased sharply, NOT wall bounces or remote sync!)
  const bSpec = getBallSpec(ballType);
  const sc = max(0.6, world.scale);
  const prevSpd = hypot(lastBallVx, lastBallVy);
  const curSpd = hypot(toy.vx, toy.vy);
  const maxSpd = 560 * sc;

  if (world.dragId === null && ts - lastRemoteBallTs > 140 && ts - lastBallSend > 180 && curSpd > prevSpd + 65 * sc) {
    // Apply per-ball kick character once per genuine kick, strictly capped by maxSpd
    let vx = toy.vx * bSpec.speedMul;
    let vy = toy.vy * bSpec.speedMul;
    if (bSpec.zigzag > 0) {
      const ang = (Math.random() - 0.5) * bSpec.zigzag;
      const ca = cos(ang), sa = sin(ang);
      const nvx = vx * ca - vy * sa;
      const nvy = vx * sa + vy * ca;
      vx = nvx; vy = nvy;
    }
    const clampedSpd = hypot(vx, vy);
    if (clampedSpd > maxSpd) {
      const k = maxSpd / clampedSpd;
      vx *= k; vy *= k;
    }
    toy.vx = vx;
    toy.vy = vy;
    const fast = hypot(toy.vx, toy.vy) > 190 * sc;
    broadcastBall(fast, profile?.uuid || null);
    lastBallSend = ts;
  } else if (world.dragId === null && curSpd > 8) {
    // Gentle per-ball rolling nuance: yarn slows slightly faster, never accelerates
    if (bSpec.dragMul > 1) {
      const extra = Math.exp(-(bSpec.dragMul - 1) * 1.1 * dt);
      toy.vx *= extra;
      toy.vy *= extra;
    }
    // Bouncy ball keeps slightly livelier wall rebound (capped strictly <= 0.92 of pre-bounce speed so it always decays!)
    const bouncedWall = (lastBallVx * toy.vx < -900) || (lastBallVy * toy.vy < -900);
    if (bSpec.bounce > 1.1 && bouncedWall && prevSpd > 40) {
      const targetSpd = min(maxSpd, prevSpd * 0.90);
      if (curSpd > 1 && curSpd < targetSpd) {
        const k = targetSpd / curSpd;
        toy.vx *= k;
        toy.vy *= k;
      }
    }
    // Hard safety speed cap
    const sNow = hypot(toy.vx, toy.vy);
    if (sNow > maxSpd) {
      const k = maxSpd / sNow;
      toy.vx *= k; toy.vy *= k;
    }
  }
  lastBallVx = toy.vx;
  lastBallVy = toy.vy;

  // Goal scoring detection!
  if (goalZone && world.dragId === null && world.simTime >= goalCooldown && isBallInGoal(goalZone, toy)) {
    goalCooldown = world.simTime + 3.2;
    const scorerUuid = lastBallTouchUuid || profile?.uuid;
    if (connected) {
      wsSend({type: 'goal', scorerUuid});
    } else {
      const next = pickRandomBall(ballType);
      handleGoalScored({
        scorerUuid,
        petName: profile?.petName || '小宠物',
        scores: [{uuid: scorerUuid, petName: profile?.petName || '小宠物', goals: 1}],
        ball: {
          nx: 0.26 + Math.random() * 0.48,
          ny: 0.24 + Math.random() * 0.44,
          ballType: next.ballType,
          colorIdx: next.colorIdx
        }
      });
    }
  }

  // Smoothly interpolate remote peers & advance their local 60fps animation clocks!
  const posT = follow(10, dt);
  const liftT = follow(12, dt);
  for (const peer of peers.values()) {
    const prevX = peer.x, prevY = peer.y;
    peer.x = mix(peer.x, peer.tx, posT);
    peer.y = mix(peer.y, peer.ty, posT);
    peer.yaw = wrapAngle(peer.yaw + wrapAngle(peer.tyaw - peer.yaw) * posT);
    peer.lift = mix(peer.lift, peer.tlift, liftT);

    // Advance clip progress smoothly at 60fps so remote pets never freeze or glide!
    const movedSpd = hypot(peer.x - prevX, peer.y - prevY) / max(0.008, dt);
    const effSpeed = max(movedSpd, peer.remoteSpeed || 0);
    let activeClip = peer.animal.clips[peer.clip] ? peer.clip : 'idle';
    if ((activeClip === 'idle' || activeClip === 'sit') && effSpeed > 22 * sc && peer.lift < 2) {
      activeClip = effSpeed > 180 * sc && peer.animal.clips.run ? 'run' : 'walk';
    }
    peer.renderClip = activeClip;
    const cDef = peer.animal.clips[activeClip];
    if (cDef && cDef.duration > 0) {
      const rate = (activeClip === 'walk' || activeClip === 'run' || activeClip === 'jog')
        ? clamp(effSpeed / max(45 * sc, (cDef.stride || 60) * sc), 0.7, 2.2)
        : 1;
      const nextP = (peer.progress || 0) + (dt * rate) / cDef.duration;
      peer.progress = cDef.loop ? (nextP % 1) : min(1, nextP);
    }
  }

  // Periodically send local pet state (~15 Hz)
  if (connected && profile && ts - lastStateSend > 66) {
    lastStateSend = ts;
    wsSend({type: 'state', state: packLocalState()});
  }

  renderAll(nowSec, dt, sunspot);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__terryLan = {
  get profile() { return profile; },
  get peers() { return peers; },
  get facilities() { return facilities; },
  get goalZone() { return goalZone; },
  get scene() { return scene; },
  get watchCharge() { return watchCharge; },
  get chasePhase() { return chasePhase; },
  goToFacility
};
