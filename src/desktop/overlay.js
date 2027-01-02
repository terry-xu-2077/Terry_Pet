import {createDensitySampler,densityKey,paintDensity} from './desktop-density.js';
import {createFurnishings,furnitureArea} from './furnishings.js';
import {clamp} from '../engine/math.js';
import {createPet} from './pet-instance.js';
import {createPetMenu, createBoxMenu} from './menu.js';
import {buildControlPoints, bounceBallInPlayZone, clampToPlayZone, hitControlPoint, insertControlPoint, removeControlPoint, zoneFromControls} from './play-zone.js';
import {propPosition} from '../behavior/antics/choreography.js';
import {ballTypeKey, playZoneKey, randomDesktopBall, readDesktopBall, readPetBehavior, readPlayZoneState, readRoster, rosterKey, setPlayZoneEnabled, writeDesktopBall, writePetBehavior, writePlayZone} from './profile.js';
import {clampPropBoxPosition, defaultPropBoxPosition, drawDesktopTreat, drawPropBox, hitsPropBox, propBoxHitArea, propBoxKey, readPropBoxState, writePropBoxState} from './prop-box.js';
import {desktopYarnBounds, desktopYarnOpenEdges} from './yarn-play.js';
import {createBall, dragBall, throwBall, updateBall} from '../toys/ball.js';
import {getBallSpec} from '../lan/balls.js';
import {drawDesktopYarn, drawScreenToy, interpolateScreenToy, updateScreenTexture} from './toy-render.js';

const lab = window.terryLab;
const {invoke} = (lab ?? window.__TAURI__).core;
const density=createDensitySampler(invoke);
let preferQuiet=localStorage.getItem(densityKey)!=='0';
const canvas = document.getElementById('pet');
document.body.classList.add('overlay');
// Isolate pet depth sorting so even a crowded desktop stays behind the menus.
const spriteLayer = document.createElement('div');
spriteLayer.className = 'desktop-sprites';
canvas.after(spriteLayer);
const sprites = new Map();
const texture = document.createElement('canvas');
let screenProp;
let scanPending = false;
let redraw = true;
const statusLine = document.getElementById('petStatus');
const pets = new Map();
const points = new Map();
const grabbers = new Map();
let statusTimer;
let frame;
let origin = {x: 0, y: 0};
let dpr = 1;
let lastTime = 0;
let menuSlot = null;
let yarnState = null;
let yarnPointer = null;
let yarnOverBox = false;
let extraBalls = []; // [{id, toy, spec, dragOffset, cueId, cueUntil}]
let extraBallSeq = 1;
let extraCueSeq = 1;
let extraBallPointer = null; // {pointerId, ballId}
let screenPointer = null;
let lastYarnSent = 0;
let ballSpec = writeDesktopBall(randomDesktopBall());
let propBoxState = readPropBoxState();
let propBoxDrag = null;
let foodDrag = null; // {pointerId, startX, startY, x, y, moved}
let treat = null;
let playZoneState = readPlayZoneState();
let playZone = playZoneState?.polygon ?? null;
let playZoneControls = playZoneState?.controls ?? null;
let playZoneEnabled = playZoneState?.enabled ?? true;
const lassoCanvas = document.getElementById('lassoCanvas');
const lassoCtx = lassoCanvas?.getContext('2d');
const zoneBar = document.getElementById('zoneBar');
const zoneBarHint = document.getElementById('zoneBarHint');
const zoneToggleBtn = document.getElementById('zoneToggle');
const zoneRedrawBtn = document.getElementById('zoneRedraw');
const zoneClearBtn = document.getElementById('zoneClear');
const zoneCloseBtn = document.getElementById('zoneClose');
const zoneCloseLabel = document.getElementById('zoneCloseLabel');
// mode: 'off' | 'draw' | 'view'
const lasso = {mode: 'off', drawing: false, pointerId: null, points: [], dragIdx: -1, hoverIdx: -1};

const host = {
  takeTrigger(id,rule) {
    for (const pet of pets.values()) if (pet.petId === id) return pet.takeTrigger(rule);
  },
  parametersFor(id) {
    for (const pet of pets.values()) if (pet.petId === id) return pet.parameters();
  },
  invoke,
  async scanCircle(request) {
    if (screenProp || scanPending) return null;
    scanPending = true;
    try {
      return await invoke('find_screen_circle', {request});
    } finally {
      scanPending = false;
    }
  },
  paintCircle(slot, visual) {
    if (screenProp && screenProp.slot !== slot) return false;
    if (!visual) {
      screenProp = null;
      redraw = true;
      return true;
    }
    const now = performance.now();
    const from = !visual.texture && screenProp ? screenToyAt(now) : null;
    if (visual.texture) updateScreenTexture(texture, visual);
    if (!from && !visual.texture) return false;
    screenProp = {slot, visual, from, receivedAt: now,
      tweenMs: from ? clamp(now - screenProp.receivedAt, 16, 42) : 0};
    return true;
  },
  status(text, slot) {
    const pet = pets.get(slot);
    if (!pet) return;
    const display = displayAt(pet.actor.x, pet.actor.y);
    statusLine.style.left = `${((display.workLeft + display.workRight) / 2 - origin.x) / dpr}px`;
    statusLine.style.top = `${(display.workBottom - origin.y) / dpr - 10}px`;
    statusLine.textContent = text;
    statusLine.hidden = false;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { statusLine.hidden = true; }, 1800);
  },
  releaseCapture(id) {
    grabbers.delete(id);
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
};

function saveAllPets() {
  for (const pet of pets.values()) pet.saveSessionState?.();
}

async function quitDesktop() {
  saveAllPets();
  await window.terryPetStorage?.flush().catch(console.error);
  invoke('quit_desktop').catch(console.error);
}

const menu = createPetMenu({
  quit: quitDesktop,
  configure: () => invoke('open_settings', {slot: menuSlot ?? 0}).catch(console.error),
  scan: enabled => {
    menu.close();
    for (const pet of pets.values()) pet.screenToy.setEnabled(enabled, pet.slot === menuSlot);
  },
  getBehavior: () => readPetBehavior(),
  setBehavior: next => {
    const mode = writePetBehavior(next);
    for (const pet of pets.values()) pet.setBehaviorMode(mode);
  },
  openZone: () => openZonePanel(),
  quietMode: {
    enabled:()=>preferQuiet,
    toggle() {
      preferQuiet=!preferQuiet;
      localStorage.setItem(densityKey,preferQuiet?'1':'0');
      density.clear();
      host.status(preferQuiet?'智能避让已开启 · 在活动区域中查看分布':'已关闭智能避让',menuSlot??0);
    }
  },
  getPropBoxVisible: () => propBoxState.visible,
  setPropBoxVisible: visible => {
    propBoxState = writePropBoxState({...propBoxState, visible});
    if (!visible) boxMenu.close();
    redraw = true;
  },
  onUnmute: () => pets.get(menuSlot ?? 0)?.playVoice()
});

function drawDashedPolygon(ctx, pts, active = true) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const x = (pts[i].x - origin.x) / dpr;
    const y = (pts[i].y - origin.y) / dpr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = active ? 'rgba(39, 135, 131, 0.13)' : 'rgba(130, 112, 98, 0.08)';
  ctx.fill();
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = active ? '#278783' : '#9a8878';
  ctx.stroke();
  ctx.restore();
}

function positionZoneBar() {
  if (!zoneBar || !frame?.displays?.length) return;
  const pet = pets.get(menuSlot ?? 0);
  const display = pet ? displayAt(pet.actor.x, pet.actor.y) : frame.displays[0];
  const centerX = ((display.workLeft + display.workRight) / 2 - origin.x) / dpr;
  const topY = (display.workTop - origin.y) / dpr + 18;
  zoneBar.style.left = `${centerX}px`;
  zoneBar.style.top = `${topY}px`;
}

function drawControlHandles(ctx, controls, active = true) {
  if (!controls?.length) return;
  const stroke = active ? '#278783' : '#9a8878';
  ctx.save();
  for (let i = 0; i < controls.length; i++) {
    const x = (controls[i].x - origin.x) / dpr;
    const y = (controls[i].y - origin.y) / dpr;
    const hot = i === lasso.dragIdx || i === lasso.hoverIdx;
    ctx.beginPath();
    ctx.arc(x, y, hot ? 7.5 : 6, 0, Math.PI * 2);
    ctx.fillStyle = hot ? stroke : '#fffaf3';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
  ctx.restore();
}

function commitZoneControls(controls, enabled = playZoneEnabled) {
  playZoneControls = controls;
  playZoneEnabled = controls ? Boolean(enabled) : true;
  const polygon = controls ? zoneFromControls(controls) : null;
  playZone = polygon;
  const effective = controls ? writePlayZone(polygon, controls, playZoneEnabled) : writePlayZone(null);
  for (const pet of pets.values()) pet.setPlayZone?.(effective);
}

function renderLasso() {
  if (!lassoCanvas || !lassoCtx) return;
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (lassoCanvas.width !== w) lassoCanvas.width = w;
  if (lassoCanvas.height !== h) lassoCanvas.height = h;
  lassoCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  lassoCtx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  if (lasso.mode === 'off') return;
  if (preferQuiet) paintDensity(lassoCtx,density.maps,origin,dpr);
  if (lasso.mode === 'draw') {
    lassoCtx.fillStyle = 'rgba(39, 135, 131, 0.04)';
    lassoCtx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    drawDashedPolygon(lassoCtx, lasso.points, true);
  } else if (lasso.mode === 'view' && playZone) {
    drawDashedPolygon(lassoCtx, playZone, playZoneEnabled);
    drawControlHandles(lassoCtx, playZoneControls, playZoneEnabled);
  }
}

function syncZoneBar() {
  if (!zoneBar) return;
  const open = lasso.mode !== 'off';
  zoneBar.hidden = !open;
  if (!open) return;
  positionZoneBar();
  const drawing = lasso.mode === 'draw';
  if (zoneBarHint) {
    const legend = preferQuiet && density.maps.length ? '绿区宜停 · 橙区快行 ｜ ' : '';
    zoneBarHint.textContent = legend + (drawing ? '拖动绘制活动区域，松开闭合' : '拖动调点 · 双击点删除 · 双击边加点');
  }
  if (zoneToggleBtn) {
    zoneToggleBtn.hidden = drawing || !playZone;
    zoneToggleBtn.setAttribute('aria-checked', String(playZoneEnabled));
  }
  if (zoneRedrawBtn) zoneRedrawBtn.hidden = drawing;
  if (zoneClearBtn) zoneClearBtn.hidden = !playZone;
  if (zoneCloseLabel) zoneCloseLabel.textContent = drawing ? '取消' : '确定';
}

function stopLasso() {
  if (lasso.pointerId !== null && lassoCanvas?.hasPointerCapture?.(lasso.pointerId)) {
    lassoCanvas.releasePointerCapture(lasso.pointerId);
  }
  lasso.mode = 'off';
  lasso.drawing = false;
  lasso.pointerId = null;
  lasso.points = [];
  lasso.dragIdx = -1;
  lasso.hoverIdx = -1;
  if (lassoCanvas) {
    lassoCanvas.classList.remove('drawing');
    lassoCanvas.style.cursor = '';
    lassoCanvas.hidden = true;
    lassoCtx?.clearRect(0, 0, lassoCanvas.width, lassoCanvas.height);
  }
  syncZoneBar();
}

function startLassoDraw() {
  if (!lassoCanvas) return;
  lasso.mode = 'draw';
  lasso.drawing = false;
  lasso.pointerId = null;
  lasso.points = [];
  lasso.dragIdx = -1;
  lasso.hoverIdx = -1;
  lassoCanvas.style.cursor = '';
  lassoCanvas.classList.add('drawing');
  lassoCanvas.hidden = false;
  syncZoneBar();
  renderLasso();
}

function openZonePanel() {
  if (!lassoCanvas) return;
  if (!playZone) {
    startLassoDraw();
    return;
  }
  if (!playZoneControls) playZoneControls = readPlayZoneState()?.controls ?? null;
  lasso.mode = 'view';
  lasso.drawing = false;
  lasso.pointerId = null;
  lasso.points = [];
  lasso.dragIdx = -1;
  lasso.hoverIdx = -1;
  lassoCanvas.style.cursor = '';
  lassoCanvas.classList.remove('drawing');
  lassoCanvas.hidden = false;
  syncZoneBar();
  renderLasso();
}

if (zoneToggleBtn) {
  zoneToggleBtn.onclick = () => {
    if (!playZone) return;
    playZoneEnabled = !playZoneEnabled;
    const effective = setPlayZoneEnabled(playZoneEnabled);
    for (const pet of pets.values()) pet.setPlayZone?.(effective);
    syncZoneBar();
    renderLasso();
    host.status(playZoneEnabled ? '已启用活动区域' : '已暂停活动区域（区域已保留）', menuSlot ?? 0);
  };
}
if (zoneRedrawBtn) zoneRedrawBtn.onclick = () => startLassoDraw();
if (zoneClearBtn) {
  zoneClearBtn.onclick = () => {
    commitZoneControls(null);
    stopLasso();
    host.status('已清除活动区域', menuSlot ?? 0);
  };
}
if (zoneCloseBtn) zoneCloseBtn.onclick = () => stopLasso();

if (lassoCanvas) {
  lassoCanvas.addEventListener('pointerdown', event => {
    if (lasso.mode === 'view') {
      if (event.button === 2) {
        stopLasso();
        return;
      }
      if (event.button !== 0 || !playZoneControls) return;
      const pt = physical(event);
      const idx = hitControlPoint(pt.x, pt.y, playZoneControls, 13 * dpr);
      if (idx >= 0) {
        event.preventDefault();
        lasso.dragIdx = idx;
        lasso.hoverIdx = idx;
        lasso.pointerId = event.pointerId;
        lassoCanvas.style.cursor = 'grabbing';
        lassoCanvas.setPointerCapture(event.pointerId);
        renderLasso();
      }
      return;
    }
    if (lasso.mode !== 'draw') return;
    if (event.button === 2) {
      stopLasso();
      host.status('已取消绘制活动区域', menuSlot ?? 0);
      return;
    }
    if (event.button !== 0 || lasso.drawing) return;
    event.preventDefault();
    lasso.drawing = true;
    lasso.pointerId = event.pointerId;
    lasso.points = [physical(event)];
    lassoCanvas.setPointerCapture(event.pointerId);
    renderLasso();
  });
  lassoCanvas.addEventListener('pointermove', event => {
    if (lasso.mode === 'view' && playZoneControls) {
      const pt = physical(event);
      if (lasso.dragIdx >= 0 && event.pointerId === lasso.pointerId) {
        playZoneControls[lasso.dragIdx] = {x: Math.round(pt.x), y: Math.round(pt.y)};
        playZone = zoneFromControls(playZoneControls);
        renderLasso();
        return;
      }
      const hover = hitControlPoint(pt.x, pt.y, playZoneControls, 13 * dpr);
      if (hover !== lasso.hoverIdx) {
        lasso.hoverIdx = hover;
        lassoCanvas.style.cursor = hover >= 0 ? 'grab' : 'default';
        renderLasso();
      }
      return;
    }
    if (!lasso.drawing || event.pointerId !== lasso.pointerId) return;
    const pt = physical(event);
    const prev = lasso.points[lasso.points.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 5 * dpr) {
      lasso.points.push(pt);
      renderLasso();
    }
  });
  const finishLasso = event => {
    if (lasso.mode === 'view' && lasso.dragIdx >= 0 && event.pointerId === lasso.pointerId) {
      if (lassoCanvas.hasPointerCapture(event.pointerId)) lassoCanvas.releasePointerCapture(event.pointerId);
      lasso.dragIdx = -1;
      lasso.pointerId = null;
      lassoCanvas.style.cursor = lasso.hoverIdx >= 0 ? 'grab' : 'default';
      commitZoneControls(playZoneControls);
      renderLasso();
      return;
    }
    if (!lasso.drawing || event.pointerId !== lasso.pointerId) return;
    const controls = buildControlPoints(lasso.points, {epsilon: 22 * dpr, minSpan: 48 * dpr, minGap: 34 * dpr});
    stopLasso();
    if (controls) {
      commitZoneControls(controls, true);
      host.status('已设定活动区域，宠物正在跑进去', menuSlot ?? 0);
    } else {
      host.status('绘制区域太小，已取消', menuSlot ?? 0);
    }
  };
  lassoCanvas.addEventListener('dblclick', event => {
    if (lasso.mode !== 'view' || !playZoneControls) return;
    event.preventDefault();
    const pt = physical(event);
    const idx = hitControlPoint(pt.x, pt.y, playZoneControls, 15 * dpr);
    if (idx >= 0) {
      const reduced = removeControlPoint(playZoneControls, idx);
      if (!reduced) {
        host.status('至少需要保留 3 个控制点', menuSlot ?? 0);
        return;
      }
      lasso.hoverIdx = -1;
      commitZoneControls(reduced);
    } else {
      commitZoneControls(insertControlPoint(playZoneControls, pt.x, pt.y));
    }
    renderLasso();
  });
  lassoCanvas.addEventListener('pointerup', finishLasso);
  lassoCanvas.addEventListener('pointercancel', () => { stopLasso(); });
  lassoCanvas.addEventListener('contextmenu', event => event.preventDefault());
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && lasso.mode !== 'off') {
      stopLasso();
    }
  });
}

function removeDesktopBall(targetId = null) {
  if (targetId !== null) {
    extraBalls = extraBalls.filter(b => b.id !== targetId);
    const spriteKey = 'extra-ball-' + targetId;
    sprites.get(spriteKey)?.canvas.remove();
    sprites.delete(spriteKey);
    boxMenu.sync();
    redraw = true;
    return;
  }
  ballSpec = writeDesktopBall({...ballSpec, visible: false});
  for (const pet of pets.values()) pet.removeBall?.();
  boxMenu.sync();
  redraw = true;
}

function spawnExtraBall(spec, fromPoint, spreadIndex = 0) {
  if (!fromPoint || extraBalls.length >= 6) return;
  const display = displayAt(fromPoint.x, fromPoint.y);
  const s = display.scale;
  const area = desktopYarnBounds(display);
  const dirX = fromPoint.x > (display.workLeft + display.workRight) * 0.5 ? -1 : 1;
  const start = {
    x: clamp(fromPoint.x + dirX * (38 + spreadIndex * 10) * s, area.leftX + area.ballMargin, area.leftX + area.width - area.ballMargin),
    y: clamp(fromPoint.y - (6 + spreadIndex * 8) * s, area.topY, area.bottomY)
  };
  const landed = playZoneEnabled && playZone ? clampToPlayZone(start.x, start.y, playZone, 18 * s) : start;
  const toy = createBall();
  Object.assign(toy, {
    x: landed.x, y: landed.y,
    vx: dirX * (190 + spreadIndex * 32 + Math.random() * 70) * s,
    vy: (-45 - spreadIndex * 18 - Math.random() * 55) * s,
    spin: 0
  });
  extraBalls.push({
    id: extraBallSeq++, toy, spec: {...spec, visible: true}, dragOffset: null,
    cueId: `extra-${extraCueSeq++}`, cueUntil: performance.now() + 2000
  });
  redraw = true;
}

function takeBallFromBox(next, spreadIndex = 0) {
  if (!next?.ballType || activeBallTypes().has(next.ballType)) return;
  const pos = propBoxPos();
  if (ballSpec.visible === false) {
    ballSpec = writeDesktopBall({...next, visible: true});
    for (const pet of pets.values()) pet.spawnBall?.(ballSpec, pos);
    boxMenu.sync();
    redraw = true;
    return;
  }
  spawnExtraBall(next, pos, spreadIndex);
  boxMenu.sync();
}

function propBoxPos() {
  if (!frame?.displays?.length) return null;
  const primary = frame.displays[0];
  if (!Number.isFinite(propBoxState.x) || !Number.isFinite(propBoxState.y)) {
    return defaultPropBoxPosition(primary, primary.scale);
  }
  const display = displayAt(propBoxState.x, propBoxState.y);
  return clampPropBoxPosition(propBoxState.x, propBoxState.y, display, display.scale);
}

function dropDesktopFood(atPoint = null) {
  const pos = atPoint ?? propBoxPos();
  if (!pos) return;
  const display = displayAt(pos.x, pos.y);
  const s = display.scale;
  let fx, fy;
  if (atPoint) {
    fx = clamp(pos.x, display.workLeft + 36 * s, display.workRight - 36 * s);
    fy = clamp(pos.y, display.workTop + 36 * s, display.workBottom - 26 * s);
  } else {
    const dirX = pos.x > (display.workLeft + display.workRight) * 0.5 ? -1 : 1;
    fx = clamp(pos.x + dirX * 76 * s, display.workLeft + 44 * s, display.workRight - 44 * s);
    fy = clamp(pos.y + 8 * s, display.workTop + 44 * s, display.workBottom - 26 * s);
  }
  if (playZoneEnabled && playZone) {
    ({x: fx, y: fy} = clampToPlayZone(fx, fy, playZone, 24 * s));
  }
  treat = {x: fx, y: fy, remaining: 1};
  redraw = true;
}

function petAtFoodDrop(x, y) {
  for (const pet of frontToBack()) {
    const s = displayAt(pet.actor.x, pet.actor.y).scale;
    const dx = x - pet.actor.x, dy = y - (pet.actor.y - 40 * s);
    if (pet.contextAt(x, y) || pet.grabAt?.(x, y) || Math.hypot(dx, dy) <= 78 * s) return pet;
  }
  return null;
}

function feedPetWithTreat(pet) {
  const s = displayAt(pet.actor.x, pet.actor.y).scale;
  const yaw = Number.isFinite(pet.actor.yaw) ? pet.actor.yaw : 0;
  dropDesktopFood({
    x: pet.actor.x + Math.sin(yaw) * 26 * s,
    y: pet.actor.y + Math.cos(yaw) * 14 * s
  });
  if (treat) treat.fedSlot = pet.slot;
  pet.feed(0.45);
}

function activeBallTypes() {
  const set = new Set();
  if (ballSpec.visible !== false) set.add(ballSpec.ballType);
  for (const b of extraBalls) set.add(b.spec.ballType);
  return set;
}

function stowAllDesktopBalls() {
  for (const b of [...extraBalls]) removeDesktopBall(b.id);
  removeDesktopBall(null);
}

const furnishings=createFurnishings({
  displayAt,boxPosition:propBoxPos,storage:localStorage,
  insideZone:(x,y,k)=>playZoneEnabled && playZone ? clampToPlayZone(x,y,playZone,32*k) : {x,y}
});
const boxMenu = createBoxMenu({
  furnishings,
  dropFood: () => dropDesktopFood(),
  startFoodDrag: event => {
    const {x, y} = physical(event);
    foodDrag = {pointerId: event.pointerId, startX: x, startY: y, x, y, moved: false};
  },
  getActiveBallTypes: activeBallTypes,
  toggleBall: ballType => {
    const existingExtra = extraBalls.find(b => b.spec.ballType === ballType);
    if (existingExtra) {
      removeDesktopBall(existingExtra.id);
      return;
    }
    if (ballSpec.visible !== false && ballSpec.ballType === ballType) {
      removeDesktopBall(null);
      return;
    }
    takeBallFromBox({ballType, colorIdx: ballType === 'bouncy' ? (ballSpec.colorIdx + 1) % 5 : 0, visible: true}, 0);
  },
  spawnAllBalls: list => {
    const present = activeBallTypes();
    let idx = 0;
    for (const spec of list) {
      if (present.has(spec.ballType)) continue;
      takeBallFromBox(spec, idx++);
    }
  },
  stowAllBalls: stowAllDesktopBalls,
  boxVisible: () => propBoxState.visible,
  toggleBox: () => {
    propBoxState = writePropBoxState({...propBoxState, visible: !propBoxState.visible});
    redraw = true;
  },
  configure: () => invoke('open_settings', {slot: menuSlot ?? 0}).catch(console.error),
  quit: quitDesktop
});

function displayAt(x, y) {
  let nearest, best = Infinity;
  for (const display of frame.displays) {
    const dx = x - clamp(x, display.left, display.right - 1);
    const dy = y - clamp(y, display.top, display.bottom - 1);
    const distance = dx * dx + dy * dy;
    if (distance < best) {
      nearest = display;
      best = distance;
    }
  }
  return nearest;
}

function syncRoster() {
  const count = readRoster().enabled.length;
  for (let slot = 0; slot < count; slot++) {
    if (pets.has(slot)) continue;
    const pet = createPet(host, slot);
    pet.init(frame, lab?.placement(slot));
    pets.set(slot, pet);
  }
  for (const [slot, pet] of [...pets]) {
    if (slot < count) continue;
    pet.releaseGrab();
    pet.screenToy.clear();
    sprites.get(slot)?.canvas.remove();
    sprites.delete(slot);
    if (menuSlot === slot) menu.close();
    pets.delete(slot);
    points.delete(slot);
  }
  redraw = true;
}

function frameFor(pet) {
  const peers = [];
  for (const [slot, point] of points) if (slot !== pet.slot && pets.has(slot)) peers.push({slot, ...point});
  const nowMs = performance.now();
  const extra_balls = extraBalls.map(b => ({
    id: b.id, x: b.toy.x, y: b.toy.y, vx: b.toy.vx, vy: b.toy.vy,
    ballType: b.spec.ballType, colorIdx: b.spec.colorIdx,
    held: extraBallPointer?.ballId === b.id,
    hidden: (!pet.primary && pets.get(0)?.groupEvent?.ball?.id === String(b.id)) || [...pets.values()].some(other => other !== pet && other.stuntBallId === b.id),
    freshCue: nowMs < (b.cueUntil ?? 0), cueId: b.cueId
  }));
  const shelter = propBoxState.visible && !propBoxDrag ? propBoxPos() : null;
  return {...frame, density, peers, shelter, furnishings:furnishings.items, yarn_motion: pet.primary ? null : yarnState, extra_balls, treat};
}

const boundsFor = display => ({
  left: Math.max(0, (display.workLeft - origin.x) / dpr),
  top: Math.max(0, (display.workTop - origin.y) / dpr),
  right: Math.min(canvas.clientWidth, (display.workRight - origin.x) / dpr),
  bottom: Math.min(canvas.clientHeight, (display.workBottom - origin.y) / dpr)
});

const hitsYarn = (x, y) => {
  const primary = pets.get(0);
  if (!primary || primary.yarnIsCarried()) return false;
  const {x: cx, y: cy, rx, ry} = primary.yarnHitArea();
  return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
};

const hitExtraBall = (x, y) => {
  for (let i = extraBalls.length - 1; i >= 0; i--) {
    const b = extraBalls[i];
    const r = 18 * displayAt(b.toy.x, b.toy.y).scale;
    if (((x - b.toy.x) / r) ** 2 + ((y - b.toy.y) / r) ** 2 <= 1) return b;
  }
  return null;
};

const screenToyHitArea = () => {
  if (!screenProp) return null;
  return pets.get(screenProp.slot)?.screenToy?.hitArea?.() ?? null;
};

const hitsScreenToy = (x, y) => {
  const area = screenToyHitArea();
  if (!area) return false;
  return ((x - area.x) / area.rx) ** 2 + ((y - area.y) / area.ry) ** 2 <= 1;
};

const physical = event => ({x: origin.x + event.clientX * dpr, y: origin.y + event.clientY * dpr});
const frontToBack = () => [...pets.values()].sort((a, b) => b.actor.y - a.actor.y);

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !frame?.visible || frame.paused) return;
  const {x, y} = physical(event);
  for (const pet of frontToBack()) {
    const action = pet.pointerDown(x, y, event.pointerId, event.timeStamp);
    if (!action) continue;
    event.preventDefault();
    if (action === 'spit') return;
    grabbers.set(event.pointerId, pet);
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  const primary = pets.get(0);
  if (primary && yarnPointer === null && hitsYarn(x, y)) {
    event.preventDefault();
    yarnPointer = event.pointerId;
    yarnOverBox = false;
    canvas.setPointerCapture(yarnPointer);
    primary.handleYarnEvent({phase: 'start', x, y});
    return;
  }
  const hitExtra = extraBallPointer === null ? hitExtraBall(x, y) : null;
  if (hitExtra) {
    event.preventDefault();
    extraBallPointer = {pointerId: event.pointerId, ballId: hitExtra.id};
    yarnOverBox = false;
    hitExtra.dragOffset = {x: hitExtra.toy.x - x, y: hitExtra.toy.y - y};
    hitExtra.toy.dragTrail = [{x: hitExtra.toy.x, y: hitExtra.toy.y, t: performance.now()}];
    hitExtra.toy.vx = hitExtra.toy.vy = 0;
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  if (screenProp && screenPointer === null && hitsScreenToy(x, y)) {
    const owner = pets.get(screenProp.slot);
    if (owner?.screenToy?.handlePointer?.({phase: 'start', x, y, now: performance.now()})) {
      event.preventDefault();
      screenPointer = {pointerId: event.pointerId, slot: screenProp.slot};
      canvas.setPointerCapture(event.pointerId);
      redraw = true;
      return;
    }
  }
  if (furnishings.down(x,y,event.pointerId)) {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  const boxPos = propBoxState.visible ? propBoxPos() : null;
  if (boxPos && hitsPropBox(x, y, boxPos, displayAt(boxPos.x, boxPos.y).scale)) {
    event.preventDefault();
    propBoxDrag = {
      pointerId: event.pointerId, startX: x, startY: y,
      offsetX: boxPos.x - x, offsetY: boxPos.y - y, moved: false,
      wasOpen: boxMenu.visible
    };
    canvas.setPointerCapture(event.pointerId);
  }
});

function finishPointer(event, phase) {
  if (furnishings.finish(event.pointerId,phase==='release')) {
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    redraw=true;
    return;
  }
  const grabbedPet = grabbers.get(event.pointerId);
  if (grabbedPet && phase === 'release') {
    const {x, y} = physical(event);
    grabbedPet.releaseGrab(x, y, event.timeStamp);
  } else grabbedPet?.releaseGrab();
  if (foodDrag && event.pointerId === foodDrag.pointerId) {
    if (phase === 'lostcapture') return;
    const drag = foodDrag;
    foodDrag = null;
    if (phase === 'release') {
      if (!drag.moved) {
        dropDesktopFood();
      } else {
        const {x, y} = physical(event);
        const targetPet = petAtFoodDrop(x, y);
        if (targetPet) feedPetWithTreat(targetPet);
        else dropDesktopFood({x, y});
      }
    }
    redraw = true;
    return;
  }
  if (propBoxDrag && event.pointerId === propBoxDrag.pointerId) {
    const drag = propBoxDrag;
    propBoxDrag = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (drag.moved) {
      propBoxState = writePropBoxState(propBoxState);
    } else if (phase === 'release') {
      if (drag.wasOpen) {
        boxMenu.close();
      } else {
        menu.close();
        const pos = propBoxPos();
        if (pos) {
          boxMenu.open((pos.x - origin.x) / dpr, (pos.y - origin.y) / dpr, boundsFor(displayAt(pos.x, pos.y)));
        }
      }
      redraw = true;
    }
    return;
  }
  if (extraBallPointer && event.pointerId === extraBallPointer.pointerId) {
    const {ballId} = extraBallPointer;
    extraBallPointer = null;
    const droppedInBox = yarnOverBox && phase === 'release';
    yarnOverBox = false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (droppedInBox) {
      removeDesktopBall(ballId);
      return;
    }
    const ball = extraBalls.find(b => b.id === ballId);
    if (ball) {
      ball.dragOffset = null;
      if (phase === 'release') {
        throwBall(ball.toy, performance.now(), getBallSpec(ball.spec.ballType));
        if (Math.hypot(ball.toy.vx, ball.toy.vy) > 40) {
          ball.cueId = `extra-${extraCueSeq++}`;
          ball.cueUntil = performance.now() + 2000;
        }
      } else {
        ball.toy.dragTrail = [];
      }
    }
    return;
  }
  if (screenPointer && event.pointerId === screenPointer.pointerId) {
    const owner = pets.get(screenPointer.slot);
    screenPointer = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    const {x, y} = physical(event);
    owner?.screenToy?.handlePointer?.({phase, x, y, now: performance.now()});
    redraw = true;
    return;
  }
  if (event.pointerId !== yarnPointer) return;
  yarnPointer = null;
  const droppedInBox = yarnOverBox && phase === 'release';
  yarnOverBox = false;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  if (droppedInBox) {
    removeDesktopBall();
    return;
  }
  const {x, y} = physical(event);
  pets.get(0)?.handleYarnEvent({phase, x, y});
}

canvas.addEventListener('pointerup', event => {
  if (event.button === 2) {
    if (!frame?.visible || grabbers.size) return;
    const {x, y} = physical(event);
    for (const pet of frontToBack()) {
      if (!pet.contextAt(x, y)) continue;
      boxMenu.close();
      menuSlot = pet.slot;
      menu.open(event.clientX, event.clientY, boundsFor(displayAt(x, y)));
      return;
    }
    return;
  }
  finishPointer(event, 'release');
});
canvas.addEventListener('pointercancel', event => finishPointer(event, 'cancel'));
canvas.addEventListener('lostpointercapture', event => finishPointer(event, 'lostcapture'));
window.addEventListener('pointermove', event => {
  if (!foodDrag || event.pointerId !== foodDrag.pointerId) return;
  const {x, y} = physical(event);
  if (!foodDrag.moved && Math.hypot(x - foodDrag.startX, y - foodDrag.startY) > 6 * dpr) {
    foodDrag.moved = true;
  }
  foodDrag.x = x;
  foodDrag.y = y;
  redraw = true;
});
window.addEventListener('pointerup', event => {
  if (foodDrag && event.pointerId === foodDrag.pointerId) finishPointer(event, 'release');
});
window.addEventListener('pointercancel', event => {
  if (foodDrag && event.pointerId === foodDrag.pointerId) finishPointer(event, 'cancel');
});
canvas.addEventListener('pointermove', event => {
  const {x, y} = physical(event);
  const grabbedPet = grabbers.get(event.pointerId);
  if ((event.buttons & 1) === 0) grabbedPet?.releaseGrab();
  else grabbedPet?.pointerDrag(x, y, event.timeStamp);
  if (furnishings.move(x,y,event.pointerId)) { redraw=true; return; }
  if (foodDrag && event.pointerId === foodDrag.pointerId) {
    if (!foodDrag.moved && Math.hypot(x - foodDrag.startX, y - foodDrag.startY) > 6 * dpr) {
      foodDrag.moved = true;
    }
    foodDrag.x = x;
    foodDrag.y = y;
    redraw = true;
  }
  if (propBoxDrag && event.pointerId === propBoxDrag.pointerId) {
    if (!propBoxDrag.moved && Math.hypot(x - propBoxDrag.startX, y - propBoxDrag.startY) > 5 * dpr) {
      propBoxDrag.moved = true;
      boxMenu.close();
    }
    if (propBoxDrag.moved) {
      const display = displayAt(x, y);
      const next = clampPropBoxPosition(x + propBoxDrag.offsetX, y + propBoxDrag.offsetY, display, display.scale);
      propBoxState = {...propBoxState, x: next.x, y: next.y};
      redraw = true;
    }
  }
  if (screenPointer && event.pointerId === screenPointer.pointerId) {
    pets.get(screenPointer.slot)?.screenToy?.handlePointer?.({phase: 'move', x, y, now: performance.now()});
    redraw = true;
  }
  if (extraBallPointer && event.pointerId === extraBallPointer.pointerId) {
    const ball = extraBalls.find(b => b.id === extraBallPointer.ballId);
    if (ball) {
      const tx = x + (ball.dragOffset?.x ?? 0), ty = y + (ball.dragOffset?.y ?? 0);
      const display = displayAt(tx, ty);
      const bounds = desktopYarnBounds(display);
      const openEdges = desktopYarnOpenEdges(display, frame.displays, tx, ty);
      dragBall(ball.toy, {...bounds, scale: display.scale, openEdges}, tx, ty, performance.now());
      if (playZoneEnabled && playZone) Object.assign(ball.toy, clampToPlayZone(ball.toy.x, ball.toy.y, playZone));
      const pos = propBoxState.visible ? propBoxPos() : null;
      const over = Boolean(pos && hitsPropBox(x, y, pos, displayAt(pos.x, pos.y).scale));
      if (over !== yarnOverBox) yarnOverBox = over;
      redraw = true;
    }
  }
  if (yarnPointer !== null && event.pointerId === yarnPointer) {
    const pos = propBoxState.visible ? propBoxPos() : null;
    const over = Boolean(pos && hitsPropBox(x, y, pos, displayAt(pos.x, pos.y).scale));
    if (over !== yarnOverBox) {
      yarnOverBox = over;
      redraw = true;
    }
  }
});

window.addEventListener('storage', event => {
  if (!frame?.ready) return;
  if (event.key === densityKey) {
    preferQuiet=localStorage.getItem(densityKey)!=='0';
    density.clear();
  }
  if (event.key === rosterKey) syncRoster();
  if (event.key === ballTypeKey) ballSpec = readDesktopBall();
  if (event.key === propBoxKey) {
    propBoxState = readPropBoxState();
    boxMenu.sync();
  }
  if (event.key === playZoneKey) {
    playZoneState = readPlayZoneState();
    playZone = playZoneState?.polygon ?? null;
    playZoneControls = playZoneState?.controls ?? null;
    playZoneEnabled = playZoneState?.enabled ?? true;
  }
  for (const pet of pets.values()) pet.onStorage(event);
  redraw = true;
});

function screenToyAt(now) {
  const {from, visual, receivedAt, tweenMs} = screenProp;
  return interpolateScreenToy(from, visual, now, receivedAt, tweenMs);
}

function renderSprite(key, {x, y, w, h}, layer, draw, {revision, now, interval = 0} = {}) {
  let sprite = sprites.get(key);
  if (!sprite) {
    const element = document.createElement('canvas');
    element.className = 'desktop-sprite';
    element.setAttribute('aria-hidden', 'true');
    spriteLayer.append(element);
    sprite = {canvas: element, ctx: element.getContext('2d')};
    sprites.set(key, sprite);
  }
  const {canvas: element, ctx} = sprite;
  // Snap the origin once in physical pixels, including on mixed-DPI desktops.
  const left = Math.floor(x * dpr), top = Math.floor(y * dpr);
  const width = Math.ceil(w * dpr) + 2, height = Math.ceil(h * dpr) + 2;
  const moved = sprite.left !== left || sprite.top !== top || sprite.dpr !== dpr;
  const resized = element.width !== width || element.height !== height || sprite.dpr !== dpr;
  if (moved) {
    element.style.transform = `translate(${left / dpr}px, ${top / dpr}px)`;
    Object.assign(sprite, {left, top, dpr});
  }
  if (resized) {
    element.width = width;
    element.height = height;
    element.style.width = `${width / dpr}px`;
    element.style.height = `${height / dpr}px`;
  }
  if (sprite.layer !== layer) {
    element.style.zIndex = layer;
    sprite.layer = layer;
  }
  const revealed = element.hidden;
  element.hidden = false;
  if (!resized && !revealed) {
    if (revision !== undefined && revision === sprite.revision) return;
    if (!moved && !redraw && interval && now - sprite.drawnAt < interval) return;
  }
  sprite.revision = revision;
  sprite.drawnAt = now;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(dpr, 0, 0, dpr, -left, -top);
  ctx.save();
  try {
    draw(ctx);
  } finally {
    ctx.restore();
  }
}

function render(now) {
  if (!frame.visible) return;
  const ordered = [...pets.values()].sort((a, b) => a.renderDepth - b.renderDepth);
  let layer = 1;
  const hide = key => {
    const sprite = sprites.get(key);
    if (sprite) sprite.canvas.hidden = true;
  };
  if (screenProp) {
    const visual = screenToyAt(now);
    const x = (visual.x - origin.x) / dpr, y = (visual.y - origin.y) / dpr;
    const size = Math.max(152, Math.ceil(visual.radius / dpr * 6 + 48));
    renderSprite('circle', {x: x - size / 2, y: y - size / 2, w: size, h: size}, layer++,
      ctx => drawScreenToy(ctx, x, y, visual, texture, dpr));
  } else hide('circle');
  const boxPos = propBoxState.visible ? propBoxPos() : null;
  if (boxPos) {
    const k = displayAt(boxPos.x, boxPos.y).scale / dpr;
    const x = (boxPos.x - origin.x) / dpr, y = (boxPos.y - origin.y) / dpr;
    const open = boxMenu.visible || yarnOverBox || [...points.values()].some(p => p.hidden);
    const padX = 60 * k, padY = 60 * k;
    renderSprite('propbox', {x: x - padX, y: y - padY, w: padX * 2, h: padY * 2}, layer++,
      ctx => drawPropBox(ctx, x, y, k, {open, dropHighlight: yarnOverBox}),
      {revision: `${Math.round(x)},${Math.round(y)},${k},${open},${yarnOverBox}`});
  } else hide('propbox');
  if (foodDrag?.moved) {
    const k = displayAt(foodDrag.x, foodDrag.y).scale / dpr;
    const x = (foodDrag.x - origin.x) / dpr, y = (foodDrag.y - origin.y) / dpr;
    renderSprite('food-drag', {x: x - 26 * k, y: y - 18 * k, w: 52 * k, h: 36 * k}, layer + 20,
      ctx => drawDesktopTreat(ctx, x, y, k, 1),
      {revision: `${Math.round(x)},${Math.round(y)},${k}`});
  } else hide('food-drag');
  if (treat && treat.remaining > 0) {
    const k = displayAt(treat.x, treat.y).scale / dpr;
    const x = (treat.x - origin.x) / dpr, y = (treat.y - origin.y) / dpr;
    renderSprite('treat', {x: x - 26 * k, y: y - 18 * k, w: 52 * k, h: 36 * k}, layer++,
      ctx => drawDesktopTreat(ctx, x, y, k, treat.remaining),
      {revision: `${Math.round(x)},${Math.round(y)},${k},${Math.round(treat.remaining * 20)}`});
  } else hide('treat');
  for (const ball of extraBalls) {
    const k = displayAt(ball.toy.x, ball.toy.y).scale / dpr;
    const x = (ball.toy.x - origin.x) / dpr, y = (ball.toy.y - origin.y) / dpr;
    const held = extraBallPointer?.ballId === ball.id;
    renderSprite('extra-ball-' + ball.id, {x: x - 30 * k, y: y - 30 * k, w: 60 * k, h: 60 * k}, layer++,
      ctx => drawDesktopYarn(ctx, x, y, k, ball.toy.spin, held, ball.spec),
      {revision: `${x},${y},${k},${ball.toy.spin},${held},${ball.spec.ballType},${ball.spec.colorIdx}`});
  }
  if (yarnState && !yarnState.hidden) {
    const k = displayAt(yarnState.x, yarnState.y).scale / dpr;
    const x = (yarnState.x - origin.x) / dpr, y = (yarnState.y - origin.y) / dpr;
    const held = yarnPointer !== null;
    renderSprite('yarn', {x: x - 30 * k, y: y - 30 * k, w: 60 * k, h: 60 * k}, layer++,
      ctx => drawDesktopYarn(ctx, x, y, k, yarnState.spin, held, ballSpec),
      {revision: `${x},${y},${k},${yarnState.spin},${held},${ballSpec.ballType},${ballSpec.colorIdx}`});
  } else hide('yarn');
  const leader=pets.get(0),scene=leader?.groupEvent,bedVisit=leader?.bedEvent;
  layer=furnishings.render(false,scene,origin,dpr,renderSprite,hide,layer,bedVisit);
  for (const pet of ordered) {
    if (!pet.canRender()) {
      hide(pet.slot);
      continue;
    }
    const area = pet.region(origin.x, origin.y, dpr);
    renderSprite(pet.slot, area, layer++, ctx => pet.render(ctx, origin.x, origin.y, dpr),
      {now, interval: pet.renderInterval()});
  }
  furnishings.render(true,scene,origin,dpr,renderSprite,hide,layer,bedVisit);
}

async function tick(now) {
  const dt = lab?.step() ?? Math.min((now - (lastTime || now)) / 1000, 0.04);
  if (lab && dt === 0) { lastTime = now; return; }
  lastTime = now;
  const scale = window.devicePixelRatio || 1;
  if (scale !== dpr) redraw = true;
  dpr = scale;
  const active = frame.visible && !frame.paused;
  const ordered = [...pets.values()].sort((a, b) => a.slot - b.slot);
  if (!active || !preferQuiet) {
    if (density.maps.length) density.clear();
  } else if (lasso.mode==='off' && !menu.visible && !boxMenu.visible) {
    density.update(now,points.values());
  }
  // Commit the peer snapshot only after every pet has read the previous tick.
  const leader=pets.get(0);
  furnishings.update(active?dt:0,leader?.groupEvent,leader?.bedEvent);
  const nextPoints = new Map();
  let eaters = 0;
  for (const pet of ordered) {
    pet.update(frameFor(pet), dt, menu.visible && menuSlot === pet.slot);
    if (pet.primary) {
      yarnState = pet.yarnMotion();
      if (ballSpec.ballType === 'bouncy' && Number.isInteger(yarnState.colorIdx) && yarnState.colorIdx !== ballSpec.colorIdx) {
        ballSpec = writeDesktopBall({...ballSpec, colorIdx: yarnState.colorIdx});
      }
    }
    if (pet.eatingFromBowl) eaters++;
    const extraHit = pet.consumeExtraBallHit?.();
    if (extraHit) {
      const target = extraBalls.find(b => b.id === extraHit.id);
      if (target && extraHit.steering && extraBallPointer?.ballId !== target.id) {
        target.toy.vx = extraHit.vx;
        target.toy.vy = extraHit.vy;
      } else if (target && extraBallPointer?.ballId !== target.id) {
        const spec = getBallSpec(target.spec.ballType);
        let vx = extraHit.vx, vy = extraHit.vy;
        if (spec.zigzag > 0) {
          const ang = (Math.random() - 0.5) * spec.zigzag;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          [vx, vy] = [vx * ca - vy * sa, vx * sa + vy * ca];
        }
        target.toy.vx = vx;
        target.toy.vy = vy;
        pets.get(0)?.noteStrike(target.id,pet.petId,target.toy);
        target.cueId = `extra-${extraCueSeq++}`;
        target.cueUntil = now + 1800;
        if (target.spec.ballType === 'bouncy') {
          target.spec = {...target.spec, colorIdx: ((target.spec.colorIdx ?? 0) + 1) % 5};
        }
        redraw = true;
      }
    }
    const point = pet.petPoint();
    if (point) nextPoints.set(pet.slot, point);
  }
  lab?.inspect(ordered, nextPoints, dt);
  points.clear();
  for (const [slot, point] of nextPoints) points.set(slot, point);
  if (treat && eaters > 0) {
    treat.remaining = Math.max(0, treat.remaining - (dt / 3.4) * Math.min(2, eaters));
    if (treat.remaining <= 0) treat = null;
    redraw = true;
  }
  for (const ball of extraBalls) {
    if (extraBallPointer?.ballId === ball.id) continue;
    const scene = pets.get(0)?.groupEvent;
    if (scene?.ball?.id === String(ball.id)) {
      const prop = propPosition(scene);
      if (prop) {
        Object.assign(ball.toy,prop,{vx:0,vy:0});
        continue;
      }
    }
    const display = displayAt(ball.toy.x, ball.toy.y);
    const bounds = desktopYarnBounds(display);
    const openEdges = desktopYarnOpenEdges(display, frame.displays, ball.toy.x, ball.toy.y);
    const spec = getBallSpec(ball.spec.ballType);
    updateBall(ball.toy, {...bounds, scale: display.scale, openEdges, dragId: null, simTime: now / 1000, ballDragMul: spec.dragMul, ballBounce: spec.bounce}, dt);
    if (playZoneEnabled && playZone) bounceBallInPlayZone(ball.toy, playZone);
    if (ordered.some(pet => pet.stuntBallId === ball.id)) continue;
    // Let pets playfully nudge extra balls when walking into them.
    for (const pet of ordered) {
      const dx = ball.toy.x - pet.actor.x, dy = ball.toy.y - pet.actor.y;
      const d = Math.hypot(dx, dy);
      const minD = 32 * display.scale;
      if (d > 0.5 && d < minD && pet.actor.speed > 15 * display.scale) {
        const push = Math.max(140 * display.scale, pet.actor.speed * 1.4);
        ball.toy.vx = (dx / d) * push;
        ball.toy.vy = (dy / d) * push;
        if (ball.spec.ballType === 'bouncy' && (!ball.colorCooldown || now - ball.colorCooldown > 350)) {
          ball.colorCooldown = now;
          ball.spec = {...ball.spec, colorIdx: ((ball.spec.colorIdx ?? 0) + 1) % 5};
          redraw = true;
        }
      }
    }
  }
  if (!active && yarnPointer !== null) finishPointer({pointerId: yarnPointer, clientX: 0, clientY: 0}, 'cancel');
  if (!active && extraBallPointer !== null) finishPointer({pointerId: extraBallPointer.pointerId, clientX: 0, clientY: 0}, 'cancel');
  const sampling = ordered.map(pet => pet.wantsForeground(now)).some(Boolean);
  const primary = pets.get(0);
  const sendYarn = primary && frame.visible && now - lastYarnSent > 200;
  if (sendYarn) lastYarnSent = now;
  const draggingFood = Boolean(foodDrag);
  const activeMenuBounds = menu.visible ? menu.screenBounds(origin, dpr)
    : boxMenu.visible ? boxMenu.screenBounds(origin, dpr) : null;
  const boxPos = propBoxState.visible && active ? propBoxPos() : null;
  const boxArea = boxPos ? propBoxHitArea(boxPos, displayAt(boxPos.x, boxPos.y).scale) : null;
  const circleArea = active ? screenToyHitArea() : null;
  const overlayPets = ordered.map(pet => ({...pet.areas(), point: points.get(pet.slot) ?? null}));
  let hitSlot = ordered.length;
  if (active) for (const item of furnishings.items) if(!item.inUse)
    overlayPets.push({slot:hitSlot++,grab:furnitureArea(item),context:null,point:null});
  if (boxArea) overlayPets.push({slot: hitSlot++, grab: boxArea, context: null, point: null});
  if (circleArea) overlayPets.push({slot: hitSlot++, grab: circleArea, context: null, point: null});
  extraBalls.forEach(ball => {
    const r = 18 * displayAt(ball.toy.x, ball.toy.y).scale;
    const area = {x: ball.toy.x, y: ball.toy.y, rx: r, ry: r};
    overlayPets.push({slot: hitSlot++, grab: area, context: null, point: null});
  });
  frame = await invoke('overlay_frame', {
    pets: overlayPets,
    yarn: sendYarn ? {...yarnState, play: null} : null,
    yarnArea: primary && active && !primary.yarnIsCarried() ? primary.yarnHitArea() : null,
    menuBounds: activeMenuBounds,
    dragging: furnishings.dragging || grabbers.size > 0 || yarnPointer !== null || extraBallPointer !== null || screenPointer !== null || propBoxDrag !== null || foodDrag !== null || lasso.mode !== 'off',
    sampleForeground: sampling
  });
  if (origin.x !== frame.overlay.left || origin.y !== frame.overlay.top) redraw = true;
  origin = {x: frame.overlay.left, y: frame.overlay.top};
  if (sampling) for (const pet of ordered) pet.receiveForeground(frame);
  if (menu.visible && (!frame.visible || frame.dismiss_menu)) menu.close();
  if (boxMenu.visible && (!frame.visible || (frame.dismiss_menu && !draggingFood && !foodDrag && !propBoxDrag))) {
    boxMenu.close();
    redraw = true;
  }
  canvas.classList.toggle('configurable', Boolean(frame.configurable));
  canvas.classList.toggle('grabbable', Boolean(frame.grabbable || frame.over_yarn));
  canvas.classList.toggle('grabbing', furnishings.dragging || grabbers.size > 0 || yarnPointer !== null || extraBallPointer !== null || screenPointer !== null || propBoxDrag !== null || Boolean(foodDrag?.moved));
  if (frame.visible && (!frame.paused || redraw)) {
    render(now);
    redraw = false;
  }
}

function schedule() {
  // A frame timestamp can predate the last timer callback when resuming.
  // Sample the same monotonic clock at callback entry in both modes.
  const next = () => tick(performance.now()).catch(console.error).finally(schedule);
  if (lab?.paused()) lab.wait(next);
  else if (frame.paused || !frame.visible) setTimeout(next, 125);
  else requestAnimationFrame(next);
}

async function start() {
  const probe = {pets: [], yarn: null, yarnArea: null, menuBounds: null, dragging: false, sampleForeground: false};
  do {
    frame = await invoke('overlay_frame', probe);
    if (!frame.ready) await new Promise(resolve => setTimeout(resolve, 30));
  } while (!frame.ready);
  origin = {x: frame.overlay.left, y: frame.overlay.top};
  dpr = window.devicePixelRatio || 1;
  syncRoster();
  yarnState = pets.get(0).yarnMotion();
  frame = await invoke('overlay_frame', {...probe, yarn: {...yarnState, play: null}});
  origin = {x: frame.overlay.left, y: frame.overlay.top};
  frame.visible = true;
  for (const pet of pets.values()) pet.update(frameFor(pet), 0, true);
  render(performance.now());
  await invoke('show_pet');
  schedule();
}

window.addEventListener('beforeunload', saveAllPets);
window.addEventListener('pagehide', saveAllPets);

start().catch(console.error);
