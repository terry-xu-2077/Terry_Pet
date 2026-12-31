import {playsBall} from '../animals/ball-play.js';
import {animals} from '../animals/catalog.js';
import {readOutfit} from '../accessories/catalog.js';
import {createDecoration} from '../accessories/render.js';
import {createPlayground} from '../playground/scene.js';
import {carriedBallScale, createYarnPoseLayer, yarnCarryWeight, yarnInMouth} from '../toys/yarn-play.js';
import {aimTongue} from '../animals/frog/tongue.js';
import {applyDogPant,dogPantDuration} from '../animals/companions/motions.js';
import {createPoseLayer} from '../engine/runtime.js';
import {drawArenaBall, getBallSpec, pickRandomBall} from './balls.js';
import {TAU, clamp, follow, mix, wrapAngle} from '../engine/math.js';
import {
  getFacilities, hitFacility, drawPlaygroundBackdrop, drawFacilities, drawCatHouseFront, clipCatHouseDoor
} from './facilities.js';
import {
  ARENA_WORLD, getGoalZone, crossedGoalLine, collideBallWithGoal, collideBallWithFacilities, drawGoalBase, drawGoalFront,
  getMovingSunspot, drawMovingSunspot,
  drawRoomba, drawProps, drawEmoteBubble, drawSoundwaves,
  spawnConfetti, updateAndDrawConfetti
} from './arena.js';
import {planGoalShot} from './shot.js';
import {createArenaBehavior} from './behavior.js';
import {createCareStore} from '../behavior/care.js';
import {applyRunningFire,runningFireDuration} from '../behavior/antics/surprises.js';
import {drawFoodBubble} from '../engine/render/treat.js';
import {loadSavedProfile, saveProfile, createOnboarding, buildPersonality} from './onboarding.js';
import {sfx} from './sfx.js';

const {min, max, sin, cos, hypot, atan2} = Math;
const solo = document.body.dataset.mode === 'solo'
  || (window.parent !== window && new URLSearchParams(location.search).get('mode') === 'solo');
const profileStorageKey = solo ? 'TerryPet.solo.profile.v1' : undefined;

const field = document.getElementById('field');
const ctx = field.getContext('2d');
const hudTop = document.querySelector('.hud-top');
const onboardModalEl = document.getElementById('onboardModal');
const hudPetName = document.getElementById('hudPetName');
const petNameBadge = document.getElementById('petNameBadge');
const inlineRenameBox = document.getElementById('inlineRenameBox');
const inlineRenameInput = document.getElementById('inlineRenameInput');
const inlineRenameSave = document.getElementById('inlineRenameSave');
const inlineRenameCancel = document.getElementById('inlineRenameCancel');
const editProfileBtn = document.getElementById('editProfileBtn');
const controlModeBtn = document.getElementById('controlModeBtn');
const fetchBallBtn = document.getElementById('fetchBallBtn');
const passBallBtn = document.getElementById('passBallBtn');
const statusBadge = document.getElementById('statusBadge');
const addBotBtn = document.getElementById('addBotBtn');
const removeBotBtn = document.getElementById('removeBotBtn');
const sfxToggleBtn = document.getElementById('sfxToggleBtn');
const scoreText = document.getElementById('scoreText');
const scorePetName = document.getElementById('scorePetName');
const scoreLeaders = document.getElementById('scoreLeaders');
const shareUrlBtn = document.getElementById('shareUrlBtn');
const actionBar = document.getElementById('actionBar');
const facilityBar = document.getElementById('facilityBar');
const toyBar = document.getElementById('toyBar');
const toastEl = document.getElementById('toast');

const scene = createPlayground();
const {world} = scene;
const {toy} = world;

let profile = loadSavedProfile(profileStorageKey);
let care = createCareStore(profile?.uuid || (solo ? 'solo' : 'lan'));
let arenaBehavior = createArenaBehavior({care});
window.addEventListener('pagehide', () => care.save());
let localLayer = null;
let facilities = [];
let goalZone = null;
let hoveredFacId = null;
let activeFacility = null; // {id, action, phase: 'walk'|'using', timer: 0, targetYaw}
let nextAutoFacTime = 14 + Math.random() * 12;
let toastTimer = 0;
let lanUrls = [location.origin];
let viewport = {...ARENA_WORLD, screenW: innerWidth, screenH: innerHeight, dpr: 1};
let camera = {x: 0, y: 0, zoom: 1, ready: false};
world.planBallShot = (actor, animalId, standOff) =>
  planGoalShot(world, actor, animalId, goalZone, facilities, standOff, profile?.uuid);

function screenToWorld(clientX, clientY) {
  return {
    x: clientX / camera.zoom + camera.x,
    y: clientY / camera.zoom + camera.y
  };
}

function updateCamera(dt, snap = false) {
  const {screenW, screenH} = viewport;
  const viewW = screenW / camera.zoom;
  const viewH = screenH / camera.zoom;
  const maxX = max(0, world.width - viewW);
  const maxY = max(0, world.height - viewH);
  const a = scene.actor;
  const targetX = maxX > 0
    ? clamp(a.x - viewW * 0.5, 0, maxX)
    : (world.width - viewW) * 0.5;
  const targetY = maxY > 0
    ? clamp((a.y - 24 * world.scale) - viewH * 0.5, 0, maxY)
    : (world.height - viewH) * 0.5;
  if (snap || !camera.ready) {
    camera.x = targetX;
    camera.y = targetY;
    camera.ready = true;
  } else {
    const t = follow(5.5, dt);
    camera.x = mix(camera.x, targetX, t);
    camera.y = mix(camera.y, targetY, t);
  }
}

// Core gameplay state ("萌宠客厅大乱斗")
let mouseControl = solo;
let soloPaused = false;
let floorDragId = null;    // active pointer guiding the pet in 鼠标操作 mode
let roomEpoch = Date.now();
let chasePhase = 'none';   // 'none' | 'watching' | 'stalking' | 'chasing' | 'evading'
let prevArenaIntent = 'idle';
let lastBallTouchUuid = null;
let ballRound = 0;
let remotePlay = null;
let lastPlaySync = 0;
let publishingPlay = false;
let scores = [];
let localGoals = 0;
let ballCorrectionX = 0;
let ballCorrectionY = 0;
let respawnVisual = null;
const BALL_FADE_OUT = 0.18;
const BALL_FADE_IN = 0.24;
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
let reconnectTimer = null;
let replacedByNewTab = false;
const peers = new Map(); // uuid -> remote peer record
let lastStateSend = 0;
let lastBallVx = 0, lastBallVy = 0;
let lastBallSend = 0;
let lastRemoteBallTs = 0;
let prevLocalVocal = false;

function syncSfxButton() {
  if (!sfxToggleBtn) return;
  sfxToggleBtn.textContent = sfx.isMuted() ? '🔇' : '🔊';
  sfxToggleBtn.title = sfx.isMuted() ? '音效已静音，点击开启' : '音效已开启，点击静音';
}
if (sfxToggleBtn) {
  syncSfxButton();
  sfxToggleBtn.onclick = () => {
    const nowMuted = sfx.toggleMute();
    syncSfxButton();
    if (!nowMuted) sfx.playClick();
  };
}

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
    statusBadge.textContent = solo ? '离线单人' : '离线模式（单机）';
    return;
  }
  statusBadge.textContent = `局域网在线 ${1 + peers.size} 人`;
}

function updateScoreboard() {
  const own = scores.find(score => score.uuid === profile?.uuid);
  scorePetName.textContent = profile?.petName || '我的宠物';
  const goals = String(connected ? (own?.goals ?? 0) : localGoals);
  if (scoreText.textContent !== goals) scoreText.textContent = goals;
  const leaders = connected ? scores.filter(score => score !== own).slice(0, 3) : [];
  scoreLeaders.replaceChildren();
  for (const score of leaders) {
    const item = document.createElement('li');
    const name = document.createElement('span');
    const count = document.createElement('strong');
    name.textContent = peers.get(score.uuid)?.profile?.petName || score.petName;
    name.title = name.textContent;
    count.textContent = score.goals;
    item.append(name, count);
    scoreLeaders.append(item);
  }
  scoreLeaders.hidden = leaders.length === 0;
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
    kickPhase: scene.animal.sampleKick ? a.pounce?.phase ?? a.gaitPhase : undefined,
    runFireTime: a.clip === 'run' ? a.runFireTime ?? null : null,
    dogPantTime: a.dogPantTime ?? null,
    facKind: activeFacility?.phase === 'using' ? activeFacility.action : null,
    meow: (a.meowTime ?? -1) >= 0 || (a.quackTime ?? -1) >= 0,
    greetingTo: scene.encounter.greetingTo ?? null, approaching: scene.encounter.approaching ?? null,
    bubble
  };
}

function peerKey(msg) {
  return msg.uuid || msg.profile?.uuid || msg.id;
}

function upsertPeer(key, id, pData, st) {
  // Never add our own local pet as a remote peer (prevents self-ghost on reconnect)
  if (profile?.uuid && (key === profile.uuid || pData?.uuid === profile.uuid)) return;
  if (myId && id === myId) return;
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
      lastNx: st?.nx ?? 0.5, lastNy: st?.ny ?? 0.5, lastMoveMs: performance.now(),
      clip: st?.clip || 'idle', progress: st?.progress || 0,
      runFireStartedAt: Number.isFinite(st?.runFireTime) ? performance.now()/1000-st.runFireTime : null,
      dogPantStartedAt: Number.isFinite(st?.dogPantTime) ? performance.now()/1000-st.dogPantTime : null,
      smoothSpeed: Number(st?.speed) || 0, remoteSpeed: Number(st?.speed) || 0,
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
  const facKind = st.facKind || null;
  // Anchor remote pets using a bowl/bed directly to our local facility's exact spot so different screen aspect ratios never cause "drinking thin air"!
  const facTarget = facKind && facKind !== 'hide'
    ? facilities.find(f => f.action === facKind)
    : null;
  const targetX = facTarget ? facTarget.spotX : pos.x;
  const targetY = facTarget ? facTarget.spotY : pos.y;
  const movedNorm = hypot((st.nx ?? 0) - (peer.lastNx ?? st.nx ?? 0), (st.ny ?? 0) - (peer.lastNy ?? st.ny ?? 0));
  if (movedNorm > 0.0015) {
    peer.lastMoveMs = performance.now();
    peer.lastNx = st.nx;
    peer.lastNy = st.ny;
  }
  peer.tx = targetX;
  peer.ty = targetY;
  peer.tyaw = facTarget ? facTarget.faceYaw : (Number(st.yaw) || 0);
  peer.tlift = Number(st.lift) || 0;
  const nextClip = st.clip || 'idle';
  peer.gaitPhase = Number.isFinite(st.kickPhase) ? st.kickPhase : undefined;
  peer.runFireStartedAt = Number.isFinite(st.runFireTime) ? performance.now()/1000-st.runFireTime : null;
  peer.dogPantStartedAt = Number.isFinite(st.dogPantTime) ? performance.now()/1000-st.dogPantTime : null;
  const nextProg = Number.isFinite(Number(st.progress)) ? Number(st.progress) : 0;
  if (nextClip !== peer.clip) {
    const isNextGait = nextClip === 'walk' || nextClip === 'run' || nextClip === 'jog';
    const wasGait = peer.clip === 'walk' || peer.clip === 'run' || peer.clip === 'jog';
    peer.clip = nextClip;
    // Keep gait phase continuous across walk <-> run transitions; only reset on non-gait clip changes
    if (!(isNextGait && wasGait)) {
      peer.progress = isNextGait ? (peer.progress || 0) % 1 : nextProg;
    }
  } else {
    // Only sync progress for non-looping one-shot clips; looping clips advance smoothly at 60fps locally!
    const cDef = peer.animal.clips[nextClip];
    if (cDef && !cDef.loop) {
      peer.progress = nextProg;
    }
  }
  peer.remoteSpeed = Number(st.speed) || 0;
  peer.facKind = st.facKind || null;
  peer.meow = Boolean(st.meow);
  peer.greetingTo = st.greetingTo ?? null;
  peer.approaching = st.approaching ?? null;
  if (st.bubble && st.bubble !== peer.bubbleIcon) {
    peer.bubbleIcon = st.bubble;
    peer.bubbleT = performance.now() / 1000;
  } else if (!st.bubble) {
    peer.bubbleIcon = null;
  }
}

// =========================================================
// Core Mechanic 1: Shared Arena Behavior Application
// =========================================================
function applyArenaDecision(decision, dt) {
  if (!decision || !profile || mouseControl) return;
  const a = scene.actor;
  const prev = prevArenaIntent;
  prevArenaIntent = decision.intent;

  if (decision.shouldRest) {
    a.autoPlay = false;
    a.returning = false;
    world.pursuit = undefined;
    world.speedFactor = 1;
    arenaBehavior.coolDown(world.simTime + 4.5);
    pickRestDestination();
    return;
  }

  if (a.grabbed || world.dragId !== null || a.mode === 'tennis' || celebrateTimer > 0) return;
  if (prev === 'evade' && decision.intent !== 'evade') {
    world.directMove = false;
    world.pointer = null;
  }

  if (decision.evadeTarget) {
    if (activeFacility) { activeFacility = null; syncFacilityButtons(); }
    a.autoPlay = false;
    a.returning = false;
    world.speedFactor = 1;
    world.pursuit = 1;
    world.pointer = decision.evadeTarget;
    world.directMove = true;
    if (a.mode !== 'follow') scene.selectMode('follow');
    if (prev !== 'evade') popBubble('💦');
  } else if (decision.faceBall) {
    if (activeFacility) { activeFacility = null; syncFacilityButtons(); }
    a.autoPlay = false;
    a.returning = false;
    world.speedFactor = 1;
    world.pursuit = undefined;
    world.pointer = null;
    if (prev !== 'watch') {
      scene.selectMode('sit');
      popBubble('👀');
    }
    const desired = atan2(toy.x - a.x, toy.y - a.y);
    a.yaw = wrapAngle(a.yaw + wrapAngle(desired - a.yaw) * min(1, dt * 7));
  } else if (decision.chasing) {
    if (activeFacility) { activeFacility = null; syncFacilityButtons(); }
    if (a.mode === 'beg') scene.selectMode('follow');
    world.pointer = null;
    world.speedFactor = 1;
    world.pursuit = decision.pursuit;
    if (!a.autoPlay) {
      a.homeX = a.x;
      a.homeY = a.y;
    }
    a.autoPlay = true;
    a.returning = false;
    if (a.mode === 'sleep' || a.mode === 'sit') a.mode = 'follow';
  } else if (decision.begging) {
    if (activeFacility) { activeFacility = null; syncFacilityButtons(); }
    a.autoPlay = false;
    a.returning = false;
    world.speedFactor = 1;
    world.pursuit = undefined;
    world.pointer = null;
  } else {
    world.speedFactor = 1;
    world.pursuit = undefined;
    if (a.autoPlay) {
      a.autoPlay = false;
      a.returning = false;
    }
    if ((prev === 'watch' || prev === 'evade' || prev === 'beg') && (a.mode === 'sit' || a.mode === 'beg')) {
      scene.selectMode('follow');
    }
  }
}

// Multi-pet scramble collision: gentle bounce + comic bubble (？/💢) + brief scatter
function petBodyRadius(animal) {
  return animal?.species === '鸭' ? 15 : 19;
}

function updatePetCollisions() {
  const a = scene.actor;
  const localHiding = activeFacility?.phase === 'using' && activeFacility.action === 'hide';
  if (a.grabbed || (a.lift || 0) > 8 || localHiding) return;
  const sc = max(0.6, world.scale);
  const myR = petBodyRadius(scene.animal);
  const chasingNow = a.autoPlay || a.mode === 'tennis' || chasePhase === 'stalking';

  // 1. Soft spherical body collision volume (slightly smaller than visual body so pets don't overlap)
  let pushX = 0, pushY = 0;
  for (const peer of peers.values()) {
    if (peer.facKind === 'hide' || (peer.lift || 0) > 8) continue;
    const dx = a.x - peer.x;
    const dy = a.y - peer.y;
    const d = hypot(dx, dy);
    const minDist = (myR + petBodyRadius(peer.animal)) * sc;
    if (d < minDist) {
      const nx = d > 0.5 ? dx / d : (a.x >= world.width * 0.5 ? -1 : 1);
      const ny = d > 0.5 ? dy / d : 0;
      const overlap = minDist - d;
      pushX += nx * overlap * 0.45;
      pushY += ny * overlap * 0.45;

      // 2. Extra playful chase-bump reaction when competing for the ball
      if (chasingNow && world.simTime >= bumpCooldown && hypot(toy.x - a.x, toy.y - a.y) < 110 * sc) {
        bumpCooldown = world.simTime + 2.8;
        const bounce = world.bounds(a.x + nx * 24 * sc, a.y + ny * 18 * sc);
        a.x = bounce.x;
        a.y = bounce.y;
        a.autoPlay = false;
        a.ballInterest = max(0.15, (a.ballInterest ?? 0.5) - 0.35);
        chasePhase = 'none';
        arenaBehavior.coolDown(world.simTime + 3.2);
        world.speedFactor = 1;
        scene.selectMode('follow');
        world.pointer = world.bounds(a.x + nx * 64 * sc, a.y + ny * 48 * sc);
        popBubble(Math.random() < 0.5 ? '💢' : '？');
        return;
      }
    }
  }
  if (pushX !== 0 || pushY !== 0) {
    const clamped = world.bounds(a.x + pushX, a.y + pushY);
    a.x = clamped.x;
    a.y = clamped.y;
  }
}

// Rebound the ball off any pet's spherical body volume (local pet + remote/bot peers)
function collideBallWithPets() {
  if (world.dragId !== null) return false;
  const sc = max(0.6, world.scale);
  const ballR = 15 * sc;
  let hit = false;
  let hitSelf = false;

  const resolveBody = (px, py, radius, isSelf) => {
    const dx = toy.x - px;
    const dy = toy.y - py;
    const d = hypot(dx, dy);
    const minDist = radius * sc + ballR;
    if (d >= minDist) return;
    const nx = d > 0.5 ? dx / d : (toy.vx < 0 ? -1 : 1);
    const ny = d > 0.5 ? dy / d : 1;
    const bouncedPos = world.bounds(px + nx * minDist, py + ny * minDist);
    toy.x = bouncedPos.x;
    toy.y = bouncedPos.y;
    const vn = toy.vx * nx + toy.vy * ny;
    if (vn < 0) {
      toy.vx -= 1.78 * vn * nx;
      toy.vy -= 1.78 * vn * ny;
    } else if (hypot(toy.vx, toy.vy) < 42 * sc) {
      toy.vx += nx * 42 * sc;
      toy.vy += ny * 42 * sc;
    }
    toy.spin = (toy.spin || 0) + (nx * toy.vy - ny * toy.vx) * 0.015;
    hit = true;
    if (isSelf) hitSelf = true;
  };

  // Local pet body (skip when hiding in catHouse or lifted in air)
  const a = scene.actor;
  const localHiding = activeFacility?.phase === 'using' && activeFacility.action === 'hide';
  if (!a.grabbed && (a.lift || 0) <= 8 && !localHiding) {
    resolveBody(a.x, a.y, petBodyRadius(scene.animal), true);
  }

  // Remote & bot peer bodies
  for (const peer of peers.values()) {
    if (peer.facKind === 'hide' || (peer.lift || 0) > 8) continue;
    resolveBody(peer.x, peer.y, petBodyRadius(peer.animal), false);
  }

  if (hit && hitSelf && performance.now() - lastBallSend > 180) {
    const fast = hypot(toy.vx, toy.vy) > 190 * sc;
    broadcastBall(fast, profile?.uuid || null);
    lastBallSend = performance.now();
  }
  return hit;
}

// =========================================================
// Core Mechanic 2: Soccer Goal & Celebration
// =========================================================
function handleGoalScored(msg) {
  scene.stopBallPlay();
  arenaBehavior.resetRound();
  remotePlay = null;
  publishingPlay = false;
  sfx.playConfirm();
  goalFlash = 1.0;
  if (Array.isArray(msg.scores)) scores = msg.scores;
  updateScoreboard();
  if (goalZone) spawnConfetti(confetti, goalZone.x, goalZone.y - 26 * goalZone.scale);

  if (msg.ball) {
    respawnVisual = {
      x: toy.x + ballCorrectionX, y: toy.y + ballCorrectionY,
      spin: toy.spin, ballType, ballColorIdx, elapsed: 0
    };
    ballCorrectionX = ballCorrectionY = 0;
    if (Number.isInteger(msg.ball.round)) ballRound = msg.ball.round;
    if (msg.ball.ballType) ballType = msg.ball.ballType;
    if (typeof msg.ball.colorIdx === 'number') ballColorIdx = msg.ball.colorIdx;
    const bp = fromNorm(msg.ball.nx, msg.ball.ny);
    toy.x = bp.x; toy.y = bp.y;
    toy.vx = 0; toy.vy = 0; toy.spin = 0;
    lastBallVx = 0; lastBallVy = 0;
    lastBallTouchUuid = null;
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
  world.speedFactor = 1;
  scene.selectMode('follow');
  world.pointer = {x: fac.spotX, y: fac.spotY};
  syncFacilityButtons();
  if (announce && profile) showToast(`🐾 ${profile.petName} 正在前往${fac.label}...`, 1500);
}

function syncFacilityButtons() {
  if (!facilityBar) return;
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
        activeFacility.timer += dt;
        world.pointer = world.bounds(fac.x, fac.y);
        const dist = hypot(fac.x - a.x, fac.y - a.y);
        if (dist < 62 * sc && (a.speed < 48 * sc || activeFacility.timer > 1.8)) {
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
        } else if (activeFacility.timer > 9.5) {
          // Failsafe: never stay stuck running toward a corner bowl
          world.pointer = null;
          activeFacility = null;
          scene.selectMode('follow');
          syncFacilityButtons();
        }
      } else {
        const rawTx = isSun ? fac.x : fac.spotX;
        const rawTy = isSun ? fac.y : fac.spotY;
        const targetPos = world.bounds(rawTx, rawTy);
        const tx = targetPos.x;
        const ty = targetPos.y;
        const dx = tx - a.x, dy = ty - a.y;
        const dist = hypot(dx, dy);
        if (
          dist < (isSun ? 32 : 26) * sc ||
          (dist < 68 * sc && activeFacility.timer > 1.6) ||
          (a.speed < 10 && dist < 58 * sc && activeFacility.timer > 0.6)
        ) {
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
        } else if (activeFacility.timer > 9.5) {
          // Failsafe: never stay stuck running against a corner wall
          world.pointer = null;
          activeFacility = null;
          scene.selectMode('follow');
          syncFacilityButtons();
        } else {
          activeFacility.timer += dt;
          world.pointer = targetPos;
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
        care.feed(fac.action === 'eat' ? 0.45 : 0.22);
        arenaBehavior.feedback('fed');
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
    chasePhase = 'none';
    arenaBehavior.coolDown(world.simTime + 1.8);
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
  sfx.playCall(msg.kind, 0.5);
  const a = scene.actor;
  if (a.grabbed) return;
  const sc = max(0.6, world.scale);
  if (hypot(pos.x - a.x, pos.y - a.y) < 230 * sc) {
    // Interrupt watching / stalking / resting and turn toward the caller!
    if (chasePhase === 'watching' || chasePhase === 'stalking') {
      chasePhase = 'none';
      arenaBehavior.coolDown(world.simTime + 2.4);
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
  if (solo || replacedByNewTab) return;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  let sock;
  try {
    sock = new WebSocket(`${proto}//${location.host}`);
    ws = sock;
  } catch {
    connected = false;
    updateOnlineStatus();
    return;
  }

  sock.onopen = () => {
    if (sock !== ws) return;
    connected = true;
    updateOnlineStatus();
    if (profile) wsSend({type: 'join', profile, state: packLocalState()});
  };

  sock.onmessage = ev => {
    if (sock !== ws) return;
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.type === 'replaced') {
      replacedByNewTab = true;
      connected = false;
      peers.clear();
      statusBadge.textContent = '已在其他标签页联机';
      showToast('⚠️ 检测到你在另一个标签页打开了游乐场，本页已暂停联机（刷新可接管）', 5000);
      return;
    }
    if (msg.type === 'welcome') {
      myId = msg.id;
      if (msg.roomEpoch) roomEpoch = msg.roomEpoch;
      if (Array.isArray(msg.urls) && msg.urls.length) lanUrls = msg.urls;
      if (Array.isArray(msg.scores)) scores = msg.scores;
      updateScoreboard();
      if (Array.isArray(msg.props)) activeProps = msg.props;
      // Clear any stale locomotion/facility state on reconnect after a server restart
      activeFacility = null;
      chasePhase = 'none';
      arenaBehavior.resetRound();
      world.speedFactor = 1;
      world.pointer = null;
      syncFacilityButtons();
      peers.clear();
      for (const p of msg.peers || []) upsertPeer(peerKey(p), p.id, p.profile, p.state);
      if (msg.ball) {
        if (Number.isInteger(msg.ball.round)) ballRound = msg.ball.round;
        ballCorrectionX = ballCorrectionY = 0;
        respawnVisual = null;
        if (msg.ball.ballType) ballType = msg.ball.ballType;
        if (typeof msg.ball.colorIdx === 'number') ballColorIdx = msg.ball.colorIdx;
        const bp = fromNorm(msg.ball.nx, msg.ball.ny);
        toy.x = bp.x; toy.y = bp.y;
        toy.vx = (msg.ball.nvx || 0) * max(1, world.width);
        toy.vy = (msg.ball.nvy || 0) * max(1, world.bottomY - world.topY);
        toy.spin = msg.ball.spin || 0;
        lastBallTouchUuid = msg.ball.hitterUuid || null;
        lastBallVx = toy.vx; lastBallVy = toy.vy;
      }
      updateOnlineStatus();
    } else if (msg.type === 'peer_profile') {
      const key = peerKey(msg);
      if (profile?.uuid && key === profile.uuid) return;
      const existed = peers.has(key);
      upsertPeer(key, msg.id, msg.profile, msg.state);
      if (scores.some(score => score.uuid === key)) updateScoreboard();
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
      if (Number.isInteger(b.round) && b.round !== ballRound) return;
      remotePlay = b.play ? {job:b.play, received:performance.now()} : null;
      if (remotePlay && scene.localPlay) scene.stopBallPlay();
      if (b.ballType) ballType = b.ballType;
      if (typeof b.colorIdx === 'number') ballColorIdx = b.colorIdx;
      const bp = fromNorm(b.nx, b.ny);
      const spanY = max(1, world.bottomY - world.topY);
      // Reconcile physics immediately and ease the drawn ball onto the synced path.
      ballCorrectionX += toy.x - bp.x;
      ballCorrectionY += toy.y - bp.y;
      toy.x = bp.x;
      toy.y = bp.y;
      toy.vx = (b.nvx || 0) * max(1, world.width);
      toy.vy = (b.nvy || 0) * spanY;
      toy.spin = b.spin || 0;
      if (b.hitterUuid) lastBallTouchUuid = b.hitterUuid;
      lastBallVx = toy.vx;
      lastBallVy = toy.vy;
      lastRemoteBallTs = performance.now();
      // Fast ball or teammate pass wakes the shared decision loop immediately
      if (b.fast || b.play?.partner === profile?.uuid) {
        if (b.fast) sfx.playPawHit(0.5);
        arenaBehavior.noticeBall(world.simTime, hypot(toy.vx, toy.vy) / max(0.6, world.scale), b.hitterUuid ?? null);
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

  sock.onclose = () => {
    if (sock !== ws) return;
    ws = null;
    connected = false;
    peers.clear();
    updateScoreboard();
    if (replacedByNewTab) {
      statusBadge.textContent = '已在其他标签页联机';
      return;
    }
    updateOnlineStatus();
    reconnectTimer = setTimeout(connectLan, 2500);
  };
}

function broadcastBall(fast = false, hitterUuid = profile?.uuid || null, play) {
  const spanY = max(1, world.bottomY - world.topY);
  const {nx, ny} = toNorm(toy.x, toy.y);
  if (hitterUuid) lastBallTouchUuid = hitterUuid;
  wsSend({
    type: 'ball',
    round: ballRound,
    nx, ny,
    nvx: toy.vx / max(1, world.width),
    nvy: toy.vy / spanY,
    spin: toy.spin || 0,
    hitterUuid,
    fast, ...(play === undefined ? {} : {play})
  });
}

// =========================================================
// UI Wiring
// =========================================================
const HIDDEN_ACTIONS = new Set(['paw']);

function requestBallExercise(mode) {
  if (!playsBall(scene.animal.species)) return;
  activeFacility = null;
  chasePhase = 'none';
  world.speedFactor = 1;
  world.pointer = null;
  scene.selectMode('follow');
  if (!scene.requestBallPlay(mode)) return;
  syncFacilityButtons();
}

fetchBallBtn.onclick = () => requestBallExercise('fetch');
passBallBtn.onclick = () => requestBallExercise('pass');

function syncControlModeBtn() {
  world.directMove = mouseControl;
  if (!controlModeBtn) return;
  controlModeBtn.textContent = mouseControl ? '🖱️ 鼠标操作' : '🐾 自由行动';
  controlModeBtn.title = mouseControl ? (playsBall(scene.animal.species) ? '点击地面走位，点击球射门' : '点击地面引导宠物') : '宠物自主行动，点击切换鼠标操作';
}
if (controlModeBtn) {
  syncControlModeBtn();
  controlModeBtn.onclick = () => {
    sfx.playClick();
    mouseControl = !mouseControl;
    activeFacility = null;
    chasePhase = 'none';
    world.speedFactor = 1;
    if (!mouseControl) {
      world.pointer = null;
      scene.selectMode('follow');
    } else {
      scene.actor.autoPlay = false;
      scene.actor.returning = false;
      scene.selectMode('follow');
    }
    syncControlModeBtn();
    showToast(mouseControl ? controlModeBtn.title : '已切换到自由行动', 2200);
  };
}

function rebuildActionBar() {
  syncControlModeBtn();
  if (!actionBar) return;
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
        // Calling emits a playful soundwave that interrupts nearby pets!
        if (id === scene.animal.call) {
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
  if (!actionBar) return;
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
  if (nextProfile.uuid && nextProfile.uuid !== profile?.uuid) {
    care.save();
    care = createCareStore(nextProfile.uuid);
    arenaBehavior = createArenaBehavior({care});
  }
  profile = nextProfile;
  if (profile?.uuid) peers.delete(profile.uuid);
  const entry = animals.find(a => a.id === profile.animalId) || animals[0];
  scene.switchAnimal(entry);
  scene.setPersonality(profile.personality);
  localLayer = createDecoration(entry, readOutfit(entry, profile.outfit));
  hudPetName.textContent = profile.petName;
  updateScoreboard();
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
      profile.petNameIsDefault = false;
      saveProfile(profile, profileStorageKey);
      hudPetName.textContent = nextName;
      updateScoreboard();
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
  if (solo && localGoals === 0) showToast('点击地面走位，绕到球的上方后，点击球朝球门射门。', 3500);
}, profileStorageKey);

if (solo) {
  for (const button of [addBotBtn, removeBotBtn, shareUrlBtn]) button.hidden = true;
  for (const button of document.querySelectorAll('[data-return-to-preview]')) {
    button.hidden = false;
    button.onclick = () => window.parent.postMessage('terrypet:show-preview', '*');
  }
  window.addEventListener('message', event => {
    if (event.source !== window.parent) return;
    if (event.data === 'terrypet:pause-solo') soloPaused = true;
    if (event.data === 'terrypet:resume-solo') soloPaused = false;
  });
}

editProfileBtn.onclick = () => {
  sfx.playPanelOpen();
  onboarding.open(profile, {firstTime: false});
};

addBotBtn.onclick = () => {
  sfx.playClick();
  if (!connected) { showToast('需连接局域网服务器才能添加电脑玩家'); return; }
  wsSend({type: 'add_bot'});
};
removeBotBtn.onclick = () => {
  sfx.playClick();
  if (!connected) return;
  wsSend({type: 'remove_bot'});
};

if (facilityBar) {
  for (const btn of facilityBar.querySelectorAll('.fac-btn')) {
    btn.onclick = () => {
      sfx.playClick();
      goToFacility(btn.dataset.fac, true);
    };
  }
}

if (toyBar) {
  for (const btn of toyBar.querySelectorAll('.fac-btn')) {
    btn.onclick = () => {
      sfx.playClick();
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
}

shareUrlBtn.onclick = async () => {
  sfx.playClick();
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

  ctx.font = `700 ${Math.round(13.5 * s)}px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = '#3b2a23';
  ctx.strokeText(fullText, x, y);
  ctx.fillStyle = '#fff';
  ctx.fillText(fullText, x, y);
  ctx.restore();
}

const IS_MOBILE_DEVICE = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
const PEER_SPRITE_W = 240;
const PEER_SPRITE_H = 236;
const PEER_SPRITE_AX = 120;
const PEER_SPRITE_AY = 152;
let backdropCache = null;
let smoothFrameMs = 16.6;
let mobileThrottleOn = false;

function rebuildBackdropCache() {
  if (typeof document === 'undefined' || !world.width || !world.height) return;
  const bDpr = IS_MOBILE_DEVICE ? min(viewport.dpr || 1, 1.25) : min(viewport.dpr || 1, 1.5);
  const bw = max(1, Math.round(world.width * bDpr));
  const bh = max(1, Math.round(world.height * bDpr));
  if (!backdropCache) backdropCache = document.createElement('canvas');
  if (backdropCache.width !== bw || backdropCache.height !== bh) {
    backdropCache.width = bw;
    backdropCache.height = bh;
  }
  const bCtx = backdropCache.getContext('2d');
  bCtx.setTransform(bDpr, 0, 0, bDpr, 0, 0);
  bCtx.clearRect(0, 0, world.width, world.height);
  drawPlaygroundBackdrop(bCtx, world, 0);
}

function isPointInView(x, y, padX, padY) {
  const viewW = viewport.screenW / camera.zoom;
  const viewH = viewport.screenH / camera.zoom;
  return (
    x >= camera.x - padX &&
    x <= camera.x + viewW + padX &&
    y >= camera.y - padY &&
    y <= camera.y + viewH + padY
  );
}

function drawPeerAnimal(ctx, peer, x, y, scale, rp, nowMs, budget) {
  // Full native 60fps by default on all devices; only engages gentle ~30fps cache if real frame time drops below ~43fps!
  if (!mobileThrottleOn || rp.fx?.jet) {
    peer.animal.draw(ctx, x, y, scale, rp, false, peer.layer);
    return;
  }
  const cw = PEER_SPRITE_W;
  const ch = PEER_SPRITE_H;
  if (!peer._sprite) {
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    peer._sprite = cv;
    peer._spriteCtx = cv.getContext('2d');
    peer._spriteAt = 0;
    peer._spriteLayer = null;
  }
  const interval = 32; // Gentle ~30fps cap only under heavy mobile load (never choppy 13fps!)
  const mustInit = peer._spriteAt === 0 || peer._spriteLayer !== peer.layer || peer._spriteAnimal !== peer.animal;
  const due = (nowMs - peer._spriteAt) >= interval;
  if (mustInit || (due && budget.rem > 0)) {
    const sCtx = peer._spriteCtx;
    sCtx.setTransform(1, 0, 0, 1, 0, 0);
    sCtx.clearRect(0, 0, cw, ch);
    peer.animal.draw(sCtx, PEER_SPRITE_AX, PEER_SPRITE_AY, 1, rp, false, peer.layer);
    peer._spriteAt = nowMs;
    peer._spriteLayer = peer.layer;
    peer._spriteAnimal = peer.animal;
    if (!mustInit) budget.rem--;
  }
  ctx.drawImage(
    peer._sprite,
    x - PEER_SPRITE_AX * scale,
    y - PEER_SPRITE_AY * scale,
    PEER_SPRITE_W * scale,
    PEER_SPRITE_H * scale
  );
}

function samplePeerPose(peer, clip, dt, scale, play, toy) {
  peer.clipPose ??= createPoseLayer();
  peer.yarnPose ??= createYarnPoseLayer();
  const base = peer.animal.pose.rest();
  base.root.yaw = peer.yaw;
  const pose = peer.clipPose.apply(peer.animal, base, dt, clip,
    () => clip==='pounce' && peer.animal.sampleKick ?
      peer.animal.sampleKick(peer.progress||0,peer.gaitPhase,peer.yaw) :
      aimTongue(peer.animal.sample(clip, peer.progress || 0, peer.yaw), peer, play?.contact ?? toy, scale));
  if (clip === 'run' && peer.animal.id === 'dino' && peer.runFireStartedAt != null) {
    const elapsed = performance.now()/1000-peer.runFireStartedAt;
    if (elapsed >= 0 && elapsed < runningFireDuration) applyRunningFire(pose,elapsed);
  }
  if (peer.animal.species === '犬' && peer.dogPantStartedAt != null) {
    const elapsed = performance.now()/1000-peer.dogPantStartedAt;
    if (elapsed >= 0 && elapsed < dogPantDuration) applyDogPant(pose,elapsed);
  }
  if (peer.lift > 0.5 && 'lift' in pose) pose.lift = peer.lift;
  return peer.yarnPose(peer.animal, pose, dt, peer, scale, play?.slot === peer.uuid ? play : null,
    play?.struck === peer.uuid ? play.strike_elapsed : null, play?.contact ?? toy);
}

function renderAll(nowSec, dt, sunspot) {
  const {screenW, screenH, dpr, scale} = viewport;
  const frameMs = nowSec * 1000;
  // Adaptive performance monitor with hysteresis (off by default; only engages if real FPS dips < 43)
  smoothFrameMs = mix(smoothFrameMs, clamp(dt * 1000, 8, 60), 0.12);
  if (!mobileThrottleOn && smoothFrameMs > 23 && peers.size >= 3) mobileThrottleOn = true;
  else if (mobileThrottleOn && (smoothFrameMs < 17.5 || peers.size < 3)) mobileThrottleOn = false;
  const peerRasterBudget = {rem: 2};
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, screenW, screenH);
  ctx.save();
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // 1. Cached static room backdrop + moving sunspot + soccer goal floor base + 4 corner facilities
  if (backdropCache) {
    ctx.drawImage(backdropCache, 0, 0, world.width, world.height);
  } else {
    drawPlaygroundBackdrop(ctx, world, nowSec);
  }
  drawMovingSunspot(ctx, sunspot, nowSec);
  if (goalZone) drawGoalBase(ctx, goalZone, goalFlash);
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
  const fadingOut = respawnVisual && respawnVisual.elapsed < BALL_FADE_OUT;
  const ballX = fadingOut ? respawnVisual.x : toy.x + ballCorrectionX;
  const ballY = fadingOut ? respawnVisual.y : toy.y + ballCorrectionY;
  const ballOpacity = fadingOut ? 1 - respawnVisual.elapsed / BALL_FADE_OUT
    : respawnVisual ? min(1, (respawnVisual.elapsed - BALL_FADE_OUT) / BALL_FADE_IN) : 1;
  const sRx = 27 * bScale * (dragId !== null ? 0.86 : 1);
  const sRy = 8.5 * bScale;
  const sAlpha = dragId !== null ? 0.26 : 0.46;
  ctx.save();
  ctx.globalAlpha *= ballOpacity;
  ctx.translate(ballX - 3 * bScale, ballY + 20 * bScale);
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
    clipCatHouseDoor(ctx, catHouse);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    drawFn();
    ctx.restore();
  };
  if (localHiding) {
    drawInCave(() => {
      const hx = catHouse ? catHouse.x + 26 * catHouse.scale : la.x;
      const hy = catHouse ? catHouse.y + 46 * catHouse.scale : la.y;
      scene.animal.draw(ctx, hx, hy, scale, localPose, false, localLayer);
    });
    if (catHouse) {
      hidingNameTags.push(() => drawNameTag(ctx, catHouse.x + 18 * catHouse.scale, catHouse.y - 76 * catHouse.scale, profile?.petName || scene.animal.label, profile?.username, true, scale));
    }
  }
  for (const peer of peers.values()) {
    if (peer.facKind === 'hide') {
      const hx = catHouse ? catHouse.x + 26 * catHouse.scale : peer.x;
      const hy = catHouse ? catHouse.y + 46 * catHouse.scale : peer.y;
      if (!isPointInView(hx, hy, 140 * scale, 160 * scale)) continue;
      const clipName = peer.animal.clips[peer.clip] ? peer.clip : 'sit';
      const rp = samplePeerPose(peer, clipName, dt, scale, null, toy);
      drawInCave(() => {
        drawPeerAnimal(ctx, peer, hx, hy, scale, rp, frameMs, peerRasterBudget);
      });
      if (catHouse) {
        hidingNameTags.push(() => drawNameTag(ctx, catHouse.x + 18 * catHouse.scale, catHouse.y - 76 * catHouse.scale, peer.profile?.petName, peer.profile?.username, false, scale));
      }
    }
  }
  if (catHouse) drawCatHouseFront(ctx, catHouse, hoveredFacId === 'catHouse');
  for (const drawTag of hidingNameTags) drawTag();

  // 5. Depth-sort remaining pets, Roomba, and tennis ball by ground Y
  const drawables = [];
  const carried = yarnCarryWeight(scene.play);
  const drawCarriedBall = (animal, pose, point, drawPet) => {
    const mouth = yarnInMouth(animal, pose);
    const bodyScale = scale * animal.bodyScale;
    const drawBall = () => drawArenaBall(ctx, mix(toy.x, point.x + mouth.x * bodyScale, carried),
      mix(toy.y, point.y + mouth.y * bodyScale, carried), mix(bScale, scale * carriedBallScale, carried),
      toy.spin, ballType, ballColorIdx);
    const behindPet = mouth.behind || carried < 0.72;
    if (behindPet) drawBall();
    drawPet();
    if (!behindPet) drawBall();
  };
  if (carried === null) drawables.push({
    y: ballY + 17 * scale,
    draw: () => {
      ctx.save();
      ctx.globalAlpha *= ballOpacity;
      drawArenaBall(ctx, ballX, ballY - liftY, bScale, fadingOut ? respawnVisual.spin : toy.spin,
        fadingOut ? respawnVisual.ballType : ballType, fadingOut ? respawnVisual.ballColorIdx : ballColorIdx);
      ctx.restore();
    }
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
        const drawPet = () => scene.animal.draw(ctx, la.x, la.y, scale, localPose, false, localLayer);
        if (carried !== null && scene.play?.slot === (profile?.uuid ?? 0)) {
          drawCarriedBall(scene.animal, localPose, la, drawPet);
        } else drawPet();
        const headH = (scene.animal.species === '猫' ? 84 : 74) * scale + (la.lift || 0) * scale * 0.927;
        drawNameTag(ctx, la.x, la.y - headH, profile?.petName || scene.animal.label, profile?.username, true, scale);
        if (la.clip === 'beg') drawFoodBubble(ctx, la.x, la.y, scale, la, scene.animal, la.y, la.x, world.width - la.x);
        else if (localBubble) drawEmoteBubble(ctx, la.x, la.y - headH, localBubble.icon, nowSec - localBubble.t, scale);
      }
    });
  }

  for (const peer of peers.values()) {
    if (peer.facKind === 'hide') continue;
    // Skip completely off-screen peers (huge CPU win on mobile zoomed camera!)
    const paintRange = peer.animal.id === 'dino' && (peer.clip === 'yawn' || peer.runFireStartedAt != null) ? 220 : 0;
    if (!isPointInView(peer.x, peer.y, max(130,paintRange) * scale, max(150,paintRange) * scale)) continue;
    drawables.push({
      y: peer.y,
      draw: () => {
        const clipName = peer.renderClip && peer.animal.clips[peer.renderClip]
          ? peer.renderClip
          : (peer.animal.clips[peer.clip] ? peer.clip : 'idle');
        const play = scene.play;
        const rp = samplePeerPose(peer, clipName, dt, scale, play, toy);
        const drawPet = () => drawPeerAnimal(ctx, peer, peer.x, peer.y, scale, rp, frameMs, peerRasterBudget);
        if (carried !== null && play?.slot === peer.uuid) drawCarriedBall(peer.animal, rp, peer, drawPet);
        else drawPet();
        const headH = (peer.animal.species === '猫' ? 84 : 74) * scale + (peer.lift || 0) * scale * 0.927;
        drawNameTag(ctx, peer.x, peer.y - headH, peer.profile?.petName, peer.profile?.username, false, scale);
        if (peer.bubbleIcon) drawEmoteBubble(ctx, peer.x, peer.y - headH, peer.bubbleIcon, nowSec - peer.bubbleT, scale);
      }
    });
  }

  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  // 5b. Raised 3D soccer goal frame & translucent net on top of pets and ball!
  if (goalZone) drawGoalFront(ctx, goalZone, goalFlash);

  // 6. Confetti on top of everything
  updateAndDrawConfetti(ctx, confetti, dt);
  ctx.restore();

  // 7. Screen-space edge arrow indicator when the soccer goal is outside the camera view
  if (goalZone) drawOffscreenGoalIndicator(ctx, goalZone, nowSec);
}

function drawOffscreenGoalIndicator(ctx, goal, nowSec) {
  const {screenW, screenH} = viewport;
  const gx = (goal.x - camera.x) * camera.zoom;
  const gy = (goal.y - 16 * goal.scale - camera.y) * camera.zoom;
  const compact = screenH < 500;
  const topSafe = min(screenH * 0.48, hudTop.offsetTop + hudTop.offsetHeight + 6);
  const botSafe = compact ? 16 : 24;
  const halfGoalW = goal.halfW * camera.zoom * 0.65;

  // Hide when the goal mouth is already visible on screen
  if (
    gx + halfGoalW >= 8 &&
    gx - halfGoalW <= screenW - 8 &&
    gy >= topSafe - 18 &&
    gy <= screenH - botSafe + 20
  ) {
    return;
  }

  const cx = screenW * 0.5;
  const cy = (topSafe + (screenH - botSafe)) * 0.5;
  const dx = gx - cx;
  const dy = gy - cy;
  const dist = hypot(dx, dy);
  if (dist < 1) return;
  const ux = dx / dist;
  const uy = dy / dist;
  const ang = atan2(uy, ux);

  const minX = 30, maxX = screenW - 30;
  const minY = topSafe + 22, maxY = screenH - botSafe - 22;
  let tMax = Infinity;
  if (ux > 0.0001) tMax = min(tMax, (maxX - cx) / ux);
  else if (ux < -0.0001) tMax = min(tMax, (minX - cx) / ux);
  if (uy > 0.0001) tMax = min(tMax, (maxY - cy) / uy);
  else if (uy < -0.0001) tMax = min(tMax, (minY - cy) / uy);

  const bob = sin(nowSec * 4.6) * 3;
  const ix = clamp(cx + ux * tMax - ux * (4 - bob), minX, maxX);
  const iy = clamp(cy + uy * tMax - uy * (4 - bob), minY, maxY);
  const r = compact ? 15 : 18;

  ctx.save();
  ctx.translate(ix, iy);

  // Soft drop shadow
  ctx.save();
  ctx.fillStyle = 'rgba(74, 48, 26, 0.22)';
  ctx.beginPath();
  ctx.arc(0, 3, r + 1, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Directional pointer triangle on the outer edge toward the goal
  ctx.save();
  ctx.rotate(ang);
  ctx.fillStyle = '#e57a59';
  ctx.strokeStyle = '#fffdf8';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(r + 10, 0);
  ctx.lineTo(r - 2, -7.5);
  ctx.lineTo(r - 2, 7.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Warm cream circular badge with coral ring
  ctx.fillStyle = '#fffaf0';
  ctx.strokeStyle = '#e57a59';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Crisp soccer ball glyph inside the badge
  ctx.font = `${compact ? 14 : 16}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚽', 0, 1);

  ctx.restore();
}

function resize() {
  const rect = field.getBoundingClientRect();
  if (solo && (!rect.width || !rect.height)) return;
  const screenW = max(1, Math.round(rect.width || innerWidth));
  const screenH = max(1, Math.round(rect.height || innerHeight));
  const isMobile = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  const dpr = min(devicePixelRatio || 1, isMobile ? 1.5 : 2);
  const bufW = max(1, Math.round(screenW * dpr));
  const bufH = max(1, Math.round(screenH * dpr));
  if (field.width !== bufW) field.width = bufW;
  if (field.height !== bufH) field.height = bufH;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Unified canonical playground world (1440x820) on EVERY device so desktop, mobile, and 4K
  // share identical cozy room proportions, pet sizes, physics, and exact facility coordinates!
  const {width: worldW, height: worldH, scale, topY, bottomY} = ARENA_WORLD;
  const coverZoom = max(screenW / worldW, screenH / worldH);
  // Fill screen edge-to-edge with zero black bars; on very small screens keep a minimum comfortable zoom
  camera.zoom = isMobile ? max(coverZoom, 0.62) : coverZoom;

  scene.resize(worldW, worldH, scale, topY, bottomY);
  viewport = {width: worldW, height: worldH, screenW, screenH, dpr, scale};
  facilities = getFacilities(world);
  goalZone = getGoalZone(world);
  rebuildBackdropCache();
  updateCamera(0, !camera.ready);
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
  const canGrab = (!mouseControl && scene.canGrabPet(x, y)) || scene.inPetHover(x, y) || Boolean(prop);
  field.classList.toggle('grabbable', canGrab && !draggingProp);
  field.classList.toggle('grabbing', world.grabId !== null || Boolean(draggingProp));
  field.classList.toggle('pointer', !canGrab && world.grabId === null && !draggingProp && (Boolean(fac) || (mouseControl && onBall)));
}

field.onpointermove = e => {
  const pt = screenToWorld(e.clientX, e.clientY);
  if (draggingProp && e.pointerId === draggingProp.pointerId) {
    const {nx, ny} = toNorm(pt.x, pt.y);
    draggingProp.prop.nx = clamp(nx, 0.08, 0.92);
    draggingProp.prop.ny = clamp(ny, 0.14, 0.88);
    // Wiggling a cat wand lures our pet toward it!
    if (draggingProp.prop.kind === 'wand' && !scene.actor.grabbed && !scene.actor.autoPlay) {
      activeFacility = null;
      syncFacilityButtons();
      scene.selectMode('follow');
      world.pointer = world.bounds(pt.x, pt.y);
    }
    if (performance.now() - draggingProp.lastSend > 50) {
      draggingProp.lastSend = performance.now();
      wsSend({type: 'move_prop', id: draggingProp.prop.id, nx: draggingProp.prop.nx, ny: draggingProp.prop.ny});
    }
    syncCursor(pt.x, pt.y);
    return;
  }
  if (world.grabId !== null) {
    scene.move(pt.x, pt.y, performance.now(), e.pointerId);
  } else if (mouseControl && floorDragId !== null && e.pointerId === floorDragId) {
    // In 鼠标操作 mode, dragging finger/mouse continuously guides the pet to the exact spot
    world.pointer = world.bounds(pt.x, pt.y);
    scene.actor.following = true;
  } else {
    // Keep head-petting & grab detection alive without auto-steering world.pointer on passive hover
    const prevPtr = world.pointer;
    scene.move(pt.x, pt.y, performance.now(), e.pointerId);
    world.pointer = prevPtr;
  }
  syncCursor(pt.x, pt.y);
};

field.onpointerdown = e => {
  if (e.button !== 0) return;
  const pt = screenToWorld(e.clientX, e.clientY);
  // 1. Players can grab & drag entertainment props (逗猫棒 / 空纸箱)
  const prop = hitActiveProp(pt.x, pt.y);
  if (prop) {
    draggingProp = {prop, pointerId: e.pointerId, lastSend: 0};
    field.setPointerCapture(e.pointerId);
    syncCursor(pt.x, pt.y);
    return;
  }
  const allowGrab = !mouseControl && scene.canGrabPet(pt.x, pt.y);
  if (scene.localPlay?.phase === 'offer' && hypot(pt.x - toy.x, pt.y - toy.y) < 42 && !allowGrab) {
    if (scene.press(pt.x, pt.y, performance.now(), e.pointerId)) field.setPointerCapture(e.pointerId);
    syncCursor(pt.x, pt.y);
    return;
  }
  // 2. Clicking the ball (prioritized over nearby facilities so tapping the ball never sends pet into a house!)
  //    - In 鼠标操作 mode: command our pet to sprint straight to the ball and swat it!
  //    - In 自由行动 mode: players cannot drag/control the goal ball directly.
  if (hypot(pt.x - toy.x, pt.y - toy.y) < 46 && !allowGrab) {
    if (!playsBall(scene.animal.species)) {
      showToast('这只宠物喜欢别的活动。', 2400);
      return;
    }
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
  // 3. Corner interactive facilities
  const fac = hitFacility(facilities, pt.x, pt.y);
  if (fac && !allowGrab) {
    goToFacility(fac.id, true);
    return;
  }
  // 4. In 自由行动 mode: floor clicks attract the pet ONLY if it doesn't already have an active goal
  if (!mouseControl && !allowGrab) {
    const a = scene.actor;
    const sc = max(0.6, world.scale);
    const walkingToTarget = world.pointer && hypot(world.pointer.x - a.x, world.pointer.y - a.y) > 52 * sc;
    const hasGoal = Boolean(activeFacility) || a.autoPlay || a.mode === 'tennis'
      || chasePhase !== 'none' || celebrateTimer > 0 || walkingToTarget;
    world.ripple = {x: pt.x, y: pt.y, t: world.simTime};
    if (!hasGoal) {
      scene.selectMode('follow');
      world.pointer = world.bounds(pt.x, pt.y);
      syncActionButtons();
    }
    return;
  }
  // 5. In 鼠标操作 mode (or grabbing pet in 自由行动): full immediate "point-and-go" control!
  activeFacility = null;
  chasePhase = 'none';
  celebrateTimer = 0;
  world.speedFactor = 1;
  syncFacilityButtons();
  if (allowGrab) {
    if (scene.press(pt.x, pt.y, performance.now(), e.pointerId)) {
      field.setPointerCapture(e.pointerId);
    }
  } else {
    const a = scene.actor;
    a.autoPlay = false;
    a.returning = false;
    a.autoStretch = false;
    a.startDelay = 0;
    a.following = true;
    scene.selectMode('follow');
    world.pointer = world.bounds(pt.x, pt.y);
    world.ripple = {x: pt.x, y: pt.y, t: world.simTime};
    floorDragId = e.pointerId;
  }
  syncCursor(pt.x, pt.y);
  syncActionButtons();
};

field.onpointerup = field.onpointercancel = e => {
  const pt = screenToWorld(e.clientX, e.clientY);
  if (floorDragId !== null && e.pointerId === floorDragId) {
    floorDragId = null;
  }
  if (draggingProp && e.pointerId === draggingProp.pointerId) {
    wsSend({type: 'move_prop', id: draggingProp.prop.id, nx: draggingProp.prop.nx, ny: draggingProp.prop.ny});
    draggingProp = null;
    syncCursor(pt.x, pt.y);
    return;
  }
  scene.release(performance.now(), e.pointerId);
  syncCursor(pt.x, pt.y);
};

window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();

if (solo) {
  const start = fromNorm(0.57, 0.55);
  toy.x = start.x;
  toy.y = start.y;
}

if (profile) {
  applyProfile(profile);
} else {
  rebuildActionBar();
  onboarding.open(null, {firstTime: true});
}

if (solo) {
  updateOnlineStatus();
} else {
  fetch('/api/info').then(r => r.json()).then(d => {
    if (Array.isArray(d.urls) && d.urls.length) lanUrls = d.urls;
  }).catch(() => {});
  connectLan();
}

// Main simulation + render loop
let lastTs = 0;
function loop(ts) {
  if (solo && (soloPaused || !onboardModalEl.hidden)) {
    lastTs = 0;
    requestAnimationFrame(loop);
    return;
  }
  if (!lastTs) lastTs = ts;
  const dt = min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  const nowSec = ts / 1000;
  const roomTime = (Date.now() - roomEpoch) / 1000;
  const sunspot = getMovingSunspot(world, roomTime);
  if (respawnVisual) {
    respawnVisual.elapsed += dt;
    if (respawnVisual.elapsed >= BALL_FADE_OUT + BALL_FADE_IN) respawnVisual = null;
  }
  const correctionDist = hypot(ballCorrectionX, ballCorrectionY);
  if (correctionDist > 0) {
    const correction = correctionDist < 0.5 ? 1 : min(follow(12, dt), 720 * dt / correctionDist);
    ballCorrectionX *= 1 - correction;
    ballCorrectionY *= 1 - correction;
  }

  if (goalFlash > 0) goalFlash = max(0, goalFlash - dt * 1.4);
  if (celebrateTimer > 0) {
    celebrateTimer = max(0, celebrateTimer - dt);
    if (celebrateTimer === 0) scene.selectMode('follow');
  }

  const prevBallX = toy.x;
  const prevBallY = toy.y;
  if (remotePlay && ts - remotePlay.received > 1800) remotePlay = null;
  const remoteJob = remotePlay && {...remotePlay.job,
    elapsed:remotePlay.job.elapsed + max(0, ts - remotePlay.received) / 1000,
    strike_elapsed:remotePlay.job.strike_elapsed + max(0, ts - remotePlay.received) / 1000};
  const companions = [...peers.values()].map(peer => ({
    slot:peer.uuid, x:peer.x, y:peer.y, yaw:peer.yaw, scale:world.scale, moving:peer.remoteSpeed > 12 * world.scale,
    pet_id:peer.uuid, species:peer.animal.species, is_duck:peer.animal.species === '鸭', ball_reach:peer.animal.ballReach,
    airborne:peer.lift > 0 || peer.clip === 'fly',
    play_available:playsBall(peer.animal.species) && !peer.facKind && ['idle','sit','walk','run','jog'].includes(peer.clip),
    available:!peer.facKind && ['idle','sit','walk','run','jog'].includes(peer.clip),
    greeting_to:peer.greetingTo, approaching:peer.approaching
  }));
  const arenaLandmarks = [
    ...activeProps.map(prop => {
      const focus = fromNorm(prop.nx, prop.ny);
      const dx = scene.actor.x - focus.x, dy = scene.actor.y - focus.y;
      const step = 42 * world.scale / max(1, hypot(dx, dy));
      return {x:focus.x + dx * step, y:focus.y + dy * step, focus, kind:'prop', interest:0.95};
    }),
    {x:world.width * 0.22,y:world.bottomY - 50 * world.scale,kind:'edge',interest:0.58},
    {x:world.width * 0.82,y:world.topY + 70 * world.scale,kind:'edge',interest:0.52}
  ];
  const arenaDecision = profile ? arenaBehavior.advance(dt, {
    time: world.simTime,
    actor: scene.actor,
    toy,
    scale: world.scale,
    bounds: world.bounds,
    traits: profile.personality || buildPersonality({}),
    species: scene.animal.species,
    ballSpec: getBallSpec(ballType),
    mouseControl,
    held: world.grabId !== null || Boolean(scene.actor.grabbed) || (scene.actor.lift || 0) > 0,
    dragBall: world.dragId !== null,
    napping: scene.napping,
    celebrating: celebrateTimer > 0,
    facility: activeFacility,
    play: remoteJob ?? scene.localPlay,
    encounter: scene.encounter,
    companions,
    hasLandmarks: arenaLandmarks.length > 0,
    canAskForFood: care.hungry && Boolean(scene.canAskForFood(care)) && !draggingProp,
    slot: profile.uuid ?? 0,
    care
  }) : null;
  care.advance(dt, {
    resting: scene.napping || activeFacility?.action === 'sleep' || activeFacility?.action === 'sun',
    playing: Boolean(scene.actor.autoPlay || scene.play),
    active: scene.actor.speed > 15 * world.scale
  });
  chasePhase = arenaDecision?.chasePhase ?? 'none';
  if (arenaDecision && !remoteJob && !scene.localPlay && !scene.encounter.active && !scene.napping) {
    applyArenaDecision(arenaDecision, dt);
  }
  const landmarks = arenaDecision?.allowExplore ? arenaLandmarks : undefined;
  fetchBallBtn.hidden = !playsBall(scene.animal.species);
  passBallBtn.hidden = fetchBallBtn.hidden || !companions.some(pet => playsBall(pet.species));
  scene.advance(dt, {
    slot:profile?.uuid ?? 0, companions, remotePlay:remoteJob,
    allowBallPlay:!activeFacility && celebrateTimer === 0 && floorDragId === null,
    facilitySleep:activeFacility?.phase === 'using', landmarks,
    socializing:Boolean(arenaDecision?.allowSocial),
    askForFood: Boolean(arenaDecision?.begging), foodCare: care
  });
  if (scene.encounter.greet) arenaBehavior.feedback('greeted');
  fetchBallBtn.disabled = passBallBtn.disabled = Boolean(scene.play);
  if (scene.localPlay && (scene.playedBall || ts - lastPlaySync >= 100)) {
    broadcastBall(false, null, scene.localPlay);
    publishingPlay = true;
    lastPlaySync = ts;
  } else if (!scene.localPlay && publishingPlay) {
    broadcastBall(false, null, null);
    publishingPlay = false;
  }
  const aimedShot = toy.aimedShotAt === world.simTime;
  let scored = false;
  if (world.dragId === null && !scene.play) {
    const hitGoalSide = goalZone ? collideBallWithGoal(goalZone, toy, prevBallX, prevBallY) : false;
    scored = !hitGoalSide && crossedGoalLine(goalZone, toy, prevBallX, prevBallY);
    const hitFac = collideBallWithFacilities(facilities, toy);
    const hitPetBody = collideBallWithPets();
    if ((hitGoalSide || hitFac || hitPetBody) && hypot(toy.vx, toy.vy) > 45 * max(0.6, world.scale)) {
      sfx.playBounce(clamp(hypot(toy.vx, toy.vy) / (460 * max(0.6, world.scale)), 0.22, 0.9));
    }
  }
  if (mouseControl && scene.actor.autoPlay) {
    scene.actor.autoPlay = false;
    scene.actor.returning = false;
  }
  if (!scene.play) {
    updateRoomba(dt);
  }
  updatePetCollisions();
  if (!scene.napping && !scene.play && !scene.encounter.active) updateFacilityLogic(dt, sunspot);
  syncActionButtons();

  // Play local vocalizations and petting purrs
  const localActor = scene.actor;
  if (localActor) {
    const isCat = scene.animal.species === '猫';
    const vocalNow = (localActor.meowTime ?? -1) >= 0 || (localActor.quackTime ?? -1) >= 0 ||
      localActor.clip === scene.animal.call;
    if (vocalNow && !prevLocalVocal) {
      sfx.playCall(scene.animal.call, 0.68);
    }
    prevLocalVocal = vocalNow;
    if (isCat && (localActor.petCharge > 0.45 || localActor.clip === 'pet')) {
      sfx.playPurr(0.52);
    }
  }

  // Detect ONLY genuine local pet kicks (speed actually increased sharply, NOT wall bounces or remote sync!)
  const bSpec = getBallSpec(ballType);
  const sc = max(0.6, world.scale);
  const prevSpd = hypot(lastBallVx, lastBallVy);
  const curSpd = hypot(toy.vx, toy.vy);
  const maxSpd = 560 * sc;

  if (world.dragId === null && !scene.play && (aimedShot
    || (ts - lastRemoteBallTs > 140 && ts - lastBallSend > 180 && curSpd > prevSpd + 65 * sc))) {
    // Apply per-ball kick character once per genuine kick, strictly capped by maxSpd
    let vx = toy.vx * bSpec.speedMul;
    let vy = toy.vy * bSpec.speedMul;
    if (bSpec.zigzag > 0) {
      const ang = (Math.random() - 0.5) * bSpec.zigzag * (aimedShot ? 0.25 : 1);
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
    if (ballType === 'bouncy') ballColorIdx = (ballColorIdx + 1) % 5;
    sfx.playPawHit(clamp(hypot(toy.vx, toy.vy) / maxSpd, 0.25, 1));
    arenaBehavior.feedback('contact');
    broadcastBall(fast, profile?.uuid || null);
    lastBallSend = ts;
  } else if (world.dragId === null && !scene.play && curSpd > 8) {
    // Gentle per-ball rolling nuance: yarn slows slightly faster, never accelerates
    if (bSpec.dragMul > 1) {
      const extra = Math.exp(-(bSpec.dragMul - 1) * 1.1 * dt);
      toy.vx *= extra;
      toy.vy *= extra;
    }
    // Bouncy ball keeps slightly livelier wall rebound (capped strictly <= 0.92 of pre-bounce speed so it always decays!)
    const bouncedWall = (lastBallVx * toy.vx < -900) || (lastBallVy * toy.vy < -900);
    if (bouncedWall && prevSpd > 65 * sc) {
      sfx.playBounce(clamp(prevSpd / maxSpd, 0.2, 0.85));
    }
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

  if (scored && profile) {
    const scorerUuid = lastBallTouchUuid || profile.uuid;
    if (connected) {
      wsSend({type: 'goal', scorerUuid, round: ballRound});
    } else {
      const next = pickRandomBall(ballType);
      localGoals++;
      handleGoalScored({
        scorerUuid,
        petName: profile.petName,
        ball: {
          nx: 0.38 + Math.random() * 0.24,
          ny: 0.24 + Math.random() * 0.44,
          ballType: next.ballType,
          colorIdx: next.colorIdx
        }
      });
    }
  }

  // Smoothly interpolate remote peers & advance their local 60fps animation clocks!
  const posT = follow(9, dt);
  const yawT = follow(10, dt);
  const liftT = follow(12, dt);
  const spdT = follow(8, dt);
  for (const peer of peers.values()) {
    const prevX = peer.x, prevY = peer.y;
    peer.x = mix(peer.x, peer.tx, posT);
    peer.y = mix(peer.y, peer.ty, posT);
    peer.yaw = wrapAngle(peer.yaw + wrapAngle(peer.tyaw - peer.yaw) * yawT);
    peer.lift = mix(peer.lift, peer.tlift, liftT);

    // Smooth movement speed so discrete network ticks never cause walk/idle flicker or leg jitter
    const movedSpd = hypot(peer.x - prevX, peer.y - prevY) / max(0.008, dt);
    const remDist = hypot(peer.tx - peer.x, peer.ty - peer.y);
    const stationary = (ts - (peer.lastMoveMs || 0) > 420) && remDist < 4 * sc;
    if (stationary) peer.remoteSpeed = 0;
    peer.smoothSpeed = mix(peer.smoothSpeed || 0, stationary ? 0 : max(movedSpd, peer.remoteSpeed || 0), spdT);
    const effSpeed = peer.smoothSpeed;
    let activeClip = peer.animal.clips[peer.clip] ? peer.clip : 'idle';
    if (stationary && (activeClip === 'walk' || activeClip === 'run' || activeClip === 'jog')) {
      activeClip = 'idle';
    } else if ((activeClip === 'idle' || activeClip === 'sit') && effSpeed > 32 * sc && peer.lift < 2) {
      activeClip = effSpeed > 180 * sc && peer.animal.clips.run ? 'run' : 'walk';
    }
    peer.renderClip = activeClip;
    const cDef = peer.animal.clips[activeClip];
    if (cDef && cDef.duration > 0) {
      const rate = (activeClip === 'walk' || activeClip === 'run' || activeClip === 'jog')
        ? clamp(effSpeed / max(55 * sc, (cDef.stride || 65) * sc), 0.75, 1.85)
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

  // Skip heavy background playground rendering while the full-screen creation modal is open
  if (onboardModalEl && !onboardModalEl.hidden) {
    requestAnimationFrame(loop);
    return;
  }

  updateCamera(dt);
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
  get camera() { return camera; },
  get decision() { return arenaBehavior.decision; },
  get care() { return care; },
  get watchCharge() { return arenaBehavior.ballInterest; },
  get chasePhase() { return chasePhase; },
  goToFacility
};
