import {animals} from '../animals/catalog.js';
import {readOutfit} from '../accessories/catalog.js';
import {createDecoration} from '../accessories/render.js';
import {createPlayground} from '../playground/scene.js';
import {drawTennisBall} from '../toys/tennis-draw.js';
import {TAU, clamp, follow, mix, wrapAngle} from '../engine/math.js';
import {
  getFacilities, hitFacility, drawPlaygroundBackdrop, drawFacilities, drawCatHouseFront
} from './facilities.js';
import {loadSavedProfile, saveProfile, createOnboarding, buildPersonality} from './onboarding.js';

const {min, max, sin, hypot} = Math;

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
const shareUrlBtn = document.getElementById('shareUrlBtn');
const actionBar = document.getElementById('actionBar');
const facilityBar = document.getElementById('facilityBar');
const toastEl = document.getElementById('toast');

const scene = createPlayground();
const {world} = scene;
const {toy} = world;

let profile = loadSavedProfile();
let localLayer = null;
let facilities = [];
let hoveredFacId = null;
let activeFacility = null; // {id, action, phase: 'walk'|'using', timer: 0}
let nextAutoFacTime = 14 + Math.random() * 12;
let attractCooldown = 0;
let toastTimer = 0;
let lanUrls = [location.origin];
let viewport = {width: innerWidth, height: innerHeight, scale: 1};

// Multiplayer state
let ws = null;
let myId = null;
let connected = false;
const peers = new Map(); // id -> remote peer record
let lastStateSend = 0;
let lastBallVx = 0, lastBallVy = 0;
let lastBallSend = 0;

function showToast(text, ms = 2400) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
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
  const total = 1 + peers.size;
  statusBadge.textContent = `局域网在线 ${total} 人`;
}

function packLocalState() {
  const a = scene.actor;
  const {nx, ny} = toNorm(a.x, a.y);
  const clip = a.clip || 'idle';
  const cObj = scene.animal.clips[clip];
  const progress = cObj && cObj.duration ? (a.time % cObj.duration) / cObj.duration : 0;
  return {
    nx, ny,
    yaw: a.yaw || 0,
    lift: a.lift || 0,
    clip,
    progress,
    facKind: activeFacility?.phase === 'using' ? activeFacility.action : null,
    meow: (a.meowTime ?? -1) >= 0 || (a.quackTime ?? -1) >= 0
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
      facKind: st?.facKind || null, meow: Boolean(st?.meow)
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
  peer.clip = st.clip || 'idle';
  peer.progress = Number(st.progress) || 0;
  peer.facKind = st.facKind || null;
  peer.meow = Boolean(st.meow);
}

// High-speed ball attraction: cats naturally get attracted when a fast ball zips across the room!
function maybeAttractToFastBall(sourceLabel = '') {
  if (!profile) return;
  const a = scene.actor;
  if (a.grabbed || world.dragId !== null) return;
  if (a.mode === 'tennis' || a.autoPlay) return;
  if (world.simTime < attractCooldown) return;

  const isCat = scene.animal.species === '猫';
  const p = profile.personality || buildPersonality({});
  const chance = isCat
    ? clamp(0.48 + p.playful * 0.34 + p.ballDrive * 0.18, 0.38, 0.96)
    : clamp(0.32 + p.playful * 0.35, 0.25, 0.80);

  attractCooldown = world.simTime + 3.2;
  if (Math.random() > chance) return;

  activeFacility = null;
  world.pointer = null;
  a.homeX = a.x;
  a.homeY = a.y;
  a.ballInterest = max(a.ballInterest ?? 0.7, 0.88);
  a.autoPlay = true;
  a.returning = false;
  if (a.mode === 'sleep' || a.mode === 'sit') a.mode = 'follow';
  showToast(`🎾 ${profile.petName} 被高速飞来的球吸引了${sourceLabel ? '（' + sourceLabel + '）' : ''}！`, 2200);
}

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
      if (Array.isArray(msg.urls) && msg.urls.length) lanUrls = msg.urls;
      peers.clear();
      for (const p of msg.peers || []) upsertPeer(peerKey(p), p.id, p.profile, p.state);
      if (msg.ball) {
        const bp = fromNorm(msg.ball.nx, msg.ball.ny);
        toy.x = bp.x; toy.y = bp.y;
        toy.vx = (msg.ball.nvx || 0) * max(1, world.width);
        toy.vy = (msg.ball.nvy || 0) * max(1, world.bottomY - world.topY);
        toy.spin = msg.ball.spin || 0;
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
      const bp = fromNorm(b.nx, b.ny);
      const spanY = max(1, world.bottomY - world.topY);
      toy.x = bp.x;
      toy.y = bp.y;
      toy.vx = (b.nvx || 0) * max(1, world.width);
      toy.vy = (b.nvy || 0) * spanY;
      toy.spin = b.spin || 0;
      lastBallVx = toy.vx;
      lastBallVy = toy.vy;
      if (b.fast) {
        const hitter = peers.get(b.hitterUuid) || peers.get(b.hitterId);
        maybeAttractToFastBall(hitter?.profile?.petName ? `${hitter.profile.petName} 拍出的球` : '');
      }
    }
  };

  ws.onclose = () => {
    connected = false;
    updateOnlineStatus();
    setTimeout(connectLan, 2500);
  };
}

function broadcastBall(fast = false) {
  const spanY = max(1, world.bottomY - world.topY);
  const {nx, ny} = toNorm(toy.x, toy.y);
  wsSend({
    type: 'ball',
    nx, ny,
    nvx: toy.vx / max(1, world.width),
    nvy: toy.vy / spanY,
    spin: toy.spin || 0,
    fast
  });
}

function goToFacility(facId, announce = true) {
  const fac = facilities.find(f => f.id === facId);
  if (!fac) return;
  activeFacility = {id: fac.id, action: fac.action, phase: 'walk', timer: 0};
  scene.actor.autoPlay = false;
  scene.actor.returning = false;
  scene.selectMode('follow');
  world.pointer = {x: fac.spotX, y: fac.spotY};
  syncFacilityButtons();
  if (announce && profile) showToast(`🐾 ${profile.petName} 正在前往${fac.label}...`, 1600);
}

function syncFacilityButtons() {
  for (const btn of facilityBar.querySelectorAll('.fac-btn')) {
    btn.classList.toggle('active', activeFacility?.id === btn.dataset.fac);
  }
}

function updateFacilityLogic(dt) {
  const a = scene.actor;
  if (a.grabbed || a.mode === 'tennis' || a.autoPlay) {
    if (activeFacility) {
      activeFacility = null;
      syncFacilityButtons();
    }
    return;
  }

  if (activeFacility) {
    const fac = facilities.find(f => f.id === activeFacility.id);
    if (!fac) { activeFacility = null; return; }
    const sc = max(0.6, world.scale);
    const isBowl = fac.action === 'drink' || fac.action === 'eat';

    if (activeFacility.phase === 'walk') {
      if (isBowl) {
        // Walk naturally toward the bowl center from ANY direction; stop right at the rim with zero teleporting!
        world.pointer = {x: fac.x, y: fac.y};
        const dist = hypot(fac.x - a.x, fac.y - a.y);
        if (dist < 56 * sc && a.speed < 28 * sc) {
          world.pointer = null;
          activeFacility.phase = 'using';
          activeFacility.timer = 0;
          activeFacility.targetYaw = Math.atan2(fac.x - a.x, fac.y - a.y);
          scene.selectMode('eat');
        }
      } else {
        // For catBed / catHouse: aim pointer slightly past the target so the pet WALKS all the way in with real footsteps
        const tx = fac.spotX, ty = fac.spotY;
        const dx = tx - a.x, dy = ty - a.y;
        const dist = hypot(dx, dy);
        if (dist < 18 * sc || (a.speed < 6 && dist < 52 * sc && activeFacility.timer > 0.6)) {
          world.pointer = null;
          activeFacility.phase = 'using';
          activeFacility.timer = 0;
          activeFacility.targetYaw = fac.action === 'hide' ? fac.faceYaw : a.yaw;
          scene.selectMode(fac.action === 'sleep' ? 'sleep' : 'sit');
        } else {
          activeFacility.timer += dt;
          const nx = dist > 1 ? dx / dist : 0;
          const ny = dist > 1 ? dy / dist : 0;
          // Offset pointer past spot by stopDist (~44*sc) so the pet walks smoothly onto the exact spot
          world.pointer = {x: tx + nx * 44 * sc, y: ty + ny * 44 * sc};
        }
      }
    } else {
      activeFacility.timer += dt;
      // Gently turn toward the bowl (or doorway for catHouse); never slide/teleport position!
      const desiredYaw = activeFacility.targetYaw ?? a.yaw;
      a.yaw = wrapAngle(a.yaw + wrapAngle(desiredYaw - a.yaw) * min(1, dt * 6));
      if (isBowl && activeFacility.timer > 4.5) {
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

  // Autonomous visit to a corner facility during calm idle
  if (world.simTime > nextAutoFacTime && !world.pointer && a.speed < 8 && (a.mode === 'follow' || a.mode === 'sit')) {
    const lazy = profile?.personality?.lazy ?? 0.5;
    nextAutoFacTime = world.simTime + mix(18, 10, lazy) + Math.random() * 14;
    if (Math.random() < 0.42 + lazy * 0.25 && facilities.length) {
      const weights = [
        {id: 'catBed', w: 0.22 + lazy * 0.45},
        {id: 'catHouse', w: 0.20 + lazy * 0.35},
        {id: 'waterBowl', w: 0.28},
        {id: 'foodBowl', w: 0.30}
      ];
      const sum = weights.reduce((s, x) => s + x.w, 0);
      let r = Math.random() * sum;
      for (const item of weights) {
        r -= item.w;
        if (r <= 0) { goToFacility(item.id, false); break; }
      }
    }
  }
}

const HIDDEN_ACTIONS = new Set(['paw', 'roll']);

function rebuildActionBar() {
  actionBar.replaceChildren();
  for (const [id, label] of scene.animal.actions) {
    if (HIDDEN_ACTIONS.has(id)) continue;
    const btn = document.createElement('button');
    btn.className = 'act-btn';
    btn.dataset.mode = id;
    btn.textContent = label;
    btn.onclick = () => {
      activeFacility = null;
      syncFacilityButtons();
      scene.selectMode(id);
      syncActionButtons();
    };
    actionBar.append(btn);
  }
  syncActionButtons();
}

function syncActionButtons() {
  for (const btn of actionBar.children) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === scene.actor.mode));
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

// Anytime inline pet rename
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

for (const btn of facilityBar.querySelectorAll('.fac-btn')) {
  btn.onclick = () => goToFacility(btn.dataset.fac, true);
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

function renderAll(nowSec) {
  const {width, height, scale} = viewport;
  ctx.clearRect(0, 0, width, height);

  // 1. Cozy playground rug + 4 corner facilities (defer catHouse front shell so hiding pets sit inside the cave!)
  drawPlaygroundBackdrop(ctx, world, nowSec);
  drawFacilities(ctx, facilities, nowSec, hoveredFacId, {deferCatHouseFront: true});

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

  // 4. Draw any pets hiding inside the catHouse cave BEFORE drawing the catHouse front shell
  const hidingNameTags = [];
  const la = scene.actor;
  const localPose = scene.pose;
  const drawInCave = (drawFn) => {
    if (!catHouse) { drawFn(); return; }
    ctx.save();
    ctx.translate(catHouse.x, catHouse.y);
    ctx.scale(catHouse.scale, catHouse.scale);
    ctx.beginPath();
    ctx.moveTo(-30, 34);
    ctx.lineTo(-30, 7);
    ctx.quadraticCurveTo(-30, -9, -14, -8);
    ctx.quadraticCurveTo(2, -7, 2, 11);
    ctx.lineTo(2, 36);
    ctx.closePath();
    ctx.clip();
    ctx.restore();
    // Use world-space clip matching the cave doorway so ears never poke through the roof
    ctx.save();
    ctx.beginPath();
    const cx = catHouse.x, cy = catHouse.y, cs = catHouse.scale;
    ctx.moveTo(cx - 30 * cs, cy + 36 * cs);
    ctx.lineTo(cx - 30 * cs, cy + 7 * cs);
    ctx.quadraticCurveTo(cx - 30 * cs, cy - 9 * cs, cx - 14 * cs, cy - 8 * cs);
    ctx.quadraticCurveTo(cx + 2 * cs, cy - 7 * cs, cx + 2 * cs, cy + 11 * cs);
    ctx.lineTo(cx + 2 * cs, cy + 38 * cs);
    ctx.closePath();
    ctx.clip();
    drawFn();
    ctx.restore();
  };
  if (localHiding) {
    drawInCave(() => {
      const hx = catHouse ? catHouse.x - 14 * catHouse.scale : la.x;
      const hy = catHouse ? catHouse.y + 33 * catHouse.scale : la.y;
      scene.animal.draw(ctx, hx, hy, scale * 0.62, localPose, false, localLayer);
    });
    if (catHouse) {
      hidingNameTags.push(() => drawNameTag(ctx, catHouse.x - 10 * catHouse.scale, catHouse.y - 54 * catHouse.scale, profile?.petName || scene.animal.label, profile?.username, true, scale));
    }
  }
  for (const peer of peers.values()) {
    if (peer.facKind === 'hide') {
      const clipName = peer.animal.clips[peer.clip] ? peer.clip : 'sit';
      const rp = peer.animal.sample(clipName, peer.progress, peer.yaw);
      drawInCave(() => {
        const hx = catHouse ? catHouse.x - 14 * catHouse.scale : peer.x;
        const hy = catHouse ? catHouse.y + 33 * catHouse.scale : peer.y;
        peer.animal.draw(ctx, hx, hy, scale * 0.62, rp, false, peer.layer);
      });
      if (catHouse) {
        hidingNameTags.push(() => drawNameTag(ctx, catHouse.x - 10 * catHouse.scale, catHouse.y - 54 * catHouse.scale, peer.profile?.petName, peer.profile?.username, false, scale));
      }
    }
  }
  if (catHouse) drawCatHouseFront(ctx, catHouse, hoveredFacId === 'catHouse');
  for (const drawTag of hidingNameTags) drawTag();

  // 5. Depth-sort remaining pets and tennis ball by ground Y
  const drawables = [];
  drawables.push({
    y: toy.y + 17 * scale,
    draw: () => drawTennisBall(ctx, toy.x, toy.y - liftY, bScale, toy.spin)
  });

  if (!localHiding) {
    drawables.push({
      y: la.y,
      draw: () => {
        scene.animal.draw(ctx, la.x, la.y, scale, localPose, false, localLayer);
        const headH = (scene.animal.species === '猫' ? 84 : 74) * scale + (la.lift || 0) * scale * 0.927;
        drawNameTag(ctx, la.x, la.y - headH, profile?.petName || scene.animal.label, profile?.username, true, scale);
      }
    });
  }

  for (const peer of peers.values()) {
    if (peer.facKind === 'hide') continue;
    drawables.push({
      y: peer.y,
      draw: () => {
        const clipName = peer.animal.clips[peer.clip] ? peer.clip : 'idle';
        const rp = peer.animal.sample(clipName, peer.progress, peer.yaw);
        if (peer.lift > 0.5 && 'lift' in rp) rp.lift = peer.lift;
        peer.animal.draw(ctx, peer.x, peer.y, scale, rp, false, peer.layer);
        const headH = (peer.animal.species === '猫' ? 84 : 74) * scale + (peer.lift || 0) * scale * 0.927;
        drawNameTag(ctx, peer.x, peer.y - headH, peer.profile?.petName, peer.profile?.username, false, scale);
      }
    });
  }

  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();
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
  renderAll(performance.now() / 1000);
}

function syncCursor(x, y) {
  const fac = hitFacility(facilities, x, y);
  hoveredFacId = fac ? fac.id : null;
  const canGrab = scene.canGrabPet(x, y) || scene.inPetHover(x, y);
  field.classList.toggle('grabbable', canGrab);
  field.classList.toggle('grabbing', world.grabId !== null);
  field.classList.toggle('pointer', !canGrab && world.grabId === null && Boolean(fac));
}

field.onpointermove = e => {
  scene.move(e.clientX, e.clientY, performance.now(), e.pointerId);
  syncCursor(e.clientX, e.clientY);
  if (world.dragId === e.pointerId && performance.now() - lastBallSend > 55) {
    lastBallSend = performance.now();
    broadcastBall(false);
  }
};

field.onpointerdown = e => {
  if (e.button !== 0) return;
  const fac = hitFacility(facilities, e.clientX, e.clientY);
  const onBall = hypot(e.clientX - toy.x, e.clientY - toy.y) < 42;
  if (fac && !onBall && !scene.canGrabPet(e.clientX, e.clientY)) {
    goToFacility(fac.id, true);
    return;
  }
  activeFacility = null;
  syncFacilityButtons();
  if (scene.press(e.clientX, e.clientY, performance.now(), e.pointerId)) {
    field.setPointerCapture(e.pointerId);
  }
  syncCursor(e.clientX, e.clientY);
  syncActionButtons();
};

field.onpointerup = field.onpointercancel = e => {
  const wasDraggingBall = world.dragId === e.pointerId;
  scene.release(performance.now(), e.pointerId);
  if (wasDraggingBall) {
    const spd = hypot(toy.vx, toy.vy);
    const fast = spd > 220 * max(0.6, world.scale);
    broadcastBall(fast);
    lastBallVx = toy.vx;
    lastBallVy = toy.vy;
    if (fast) maybeAttractToFastBall('高速投球');
  }
  syncCursor(e.clientX, e.clientY);
};

window.addEventListener('resize', resize);
resize();

// Initialize profile or open first-time creation wizard
if (profile) {
  applyProfile(profile);
} else {
  rebuildActionBar();
  onboarding.open(null, {firstTime: true});
}

// Fetch LAN info & connect WebSocket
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

  scene.advance(dt);
  updateFacilityLogic(dt);
  syncActionButtons();

  // Detect local pet hitting the tennis ball at high speed -> broadcast to all LAN peers!
  const dv = hypot(toy.vx - lastBallVx, toy.vy - lastBallVy);
  const spd = hypot(toy.vx, toy.vy);
  if (world.dragId === null && dv > 85 * max(0.6, world.scale)) {
    const fast = spd > 210 * max(0.6, world.scale);
    broadcastBall(fast);
    lastBallSend = ts;
  }
  lastBallVx = toy.vx;
  lastBallVy = toy.vy;

  // Smoothly interpolate remote peers
  const posT = follow(10, dt);
  const liftT = follow(12, dt);
  for (const peer of peers.values()) {
    peer.x = mix(peer.x, peer.tx, posT);
    peer.y = mix(peer.y, peer.ty, posT);
    peer.yaw = wrapAngle(peer.yaw + wrapAngle(peer.tyaw - peer.yaw) * posT);
    peer.lift = mix(peer.lift, peer.tlift, liftT);
  }

  // Periodically send local pet state (~15 Hz)
  if (connected && profile && ts - lastStateSend > 66) {
    lastStateSend = ts;
    wsSend({type: 'state', state: packLocalState()});
  }

  renderAll(ts / 1000);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Expose tiny debug hook for automated tests
window.__terryLan = {
  get profile() { return profile; },
  get peers() { return peers; },
  get facilities() { return facilities; },
  get scene() { return scene; },
  goToFacility
};
