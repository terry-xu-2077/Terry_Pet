import { DIRS, createStudio } from './studio.js';
import { el } from './dom.js';
import {drawHabitat, drawInBox} from '../playground/habitat.js';
import { drawPlayground } from '../playground/draw.js';
import {createBehaviorLab, labStep} from './behavior-lab.js';
import { drawTennisBall } from '../toys/tennis-draw.js';
import {animals} from '../animals/catalog.js';
import {createWardrobe} from './wardrobe.js';
import {createPicker} from './picker.js';
import { siamese } from '../animals/cat/index.js';
import { createPlayer } from '../engine/runtime.js';
import { CLIPS } from '../animals/cat/clips.js';
import { LOAF_BASE, SLEEP_BASE } from '../animals/cat/rest.js';
import { Pose } from '../animals/cat/pose.js';
import { DEG } from '../engine/math.js';
const {min} = Math;

el('backToDesktop').onclick = () => {
  history.replaceState(null, '', location.href.split('#')[0]);
  location.reload();
};
const field = el('field');
const previewApp = el('previewApp');
const arenaFrame = el('soloArena');
const openArena = el('openArena');
const ctx = field.getContext('2d');
const lab = createBehaviorLab();
let scene = lab.scene, world = scene.world;
const preview = createStudio(scene.animal, renderScene, 'sit');
const {studio, setStudioYaw} = preview;
let paused = false, lastTs = 0, studioOpen = false, studioDrag = null;
let lastMode, viewport, frameBudget = 0;

function syncMode() {
  if (scene.actor.mode === lastMode) return;
  lastMode = scene.actor.mode;
  for (const btn of el('actions').children) btn.setAttribute('aria-pressed', btn.dataset.mode === scene.actor.mode);
}

function selectMode(id) {
  setPause(false);
  scene.selectMode(id);
  syncMode();
}

function renderScene() {
  ctx.clearRect(0, 0, viewport.width, viewport.height);
  const showBones = el('bones').checked;
  const layer = layerFor(scene.animal);
  if (studioOpen) preview.draw(ctx, viewport, showBones, layer);
  else {
    drawHabitat(ctx,lab.habitat,world,lab.climate);
    const companion = lab.companion;
    const drawCompanion = () => {
      const {animal, actor, clip, phase} = companion;
      if (actor.hidden) return drawInBox(ctx,animal,companion.pose,companion.shelter,world.scale,layerFor(animal));
      const pose = companion.pose ?? animal.sample(clip, phase, actor.yaw);
      animal.draw(ctx, actor.x, actor.y, world.scale, pose, showBones, layerFor(animal));
    };
    if (companion && companion.actor.y < scene.actor.y) drawCompanion();
    drawPlayground(ctx, scene, showBones, layer);
    if (companion && companion.actor.y >= scene.actor.y) drawCompanion();
    if (el('showVectors').checked) {
      const {actor} = scene;
      const v = world.toy;
      drawDirection(actor.x, actor.y, Math.sin(actor.yaw) * 46 * world.scale,
        Math.cos(actor.yaw) * 46 * world.scale, '#26776e');
      if (Math.hypot(v.vx, v.vy) > 4) drawDirection(v.x, v.y, v.vx * 0.15, v.vy * 0.15, '#925a22');
    }
  }
  syncMode();
}

function drawDirection(x, y, dx, dy, color) {
  const angle = Math.atan2(dy, dx);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dx, y + dy);
  for (const side of [-0.55, 0.55]) {
    ctx.moveTo(x + dx, y + dy);
    ctx.lineTo(x + dx - 9 * Math.cos(angle + side), y + dy - 9 * Math.sin(angle + side));
  }
  ctx.stroke();
  ctx.restore();
}

function rebuildActions(animal) {
  lastMode = null;
  el('actions').replaceChildren();
  el('actions').style.setProperty('--count', animal.actions.length);
  el('hintStart').textContent = animal.hints[0];
  el('hintEnd').textContent = animal.hints[1];
  field.setAttribute('aria-label', animal.label + '游乐场');
  for (const [id, label, clipName, deg, prog] of animal.actions) {
    const btn = document.createElement('button');
    btn.innerHTML = '<canvas width="184" height="136"></canvas>' + label;
    btn.dataset.mode = id;
    btn.onclick = () => selectMode(id);
    el('actions').append(btn);
    const tc = btn.firstChild.getContext('2d');
    tc.scale(2, 2);
    const p = animal.sample(clipName, prog, deg * DEG);
    const scale = id === 'fly' ? 0.5 : id === 'jump' ? 0.54 : 0.63;
    animal.draw(tc, id === 'tennis' ? 35 : 46, 55, scale, p, false, layerFor(animal));
    if (id === 'tennis') drawTennisBall(tc, 73, 45, 0.43);
  }
}
const {layerFor} = createWardrobe(animals, () => scene.animal, committed => {
  if (committed) {
    refreshPortrait(scene.animal);
    rebuildActions(scene.animal);
  }
  renderScene();
});
rebuildActions(scene.animal);
const refreshPortrait = createPicker(animals, entry => {
  lab.selectAnimal(entry);
  preview.switchAnimal(entry);
  rebuildActions(entry);
  renderScene();
}, layerFor);

el('studioBtn').onclick = () => {
  studioOpen = !studioOpen;
  el('pause').hidden = studioOpen;
  studioDrag = null;
  field.classList.toggle('orbit', studioOpen);
  field.classList.remove('dragging');
  el('studio').hidden = !studioOpen;
  el('studioBtn').setAttribute('aria-pressed', studioOpen);
  document.querySelector('footer').hidden = studioOpen;
  el('behaviorControls').hidden = studioOpen;
  el('playgroundWorkspace').classList.toggle('workshop-open', studioOpen);
  el('stageTitle').textContent = studioOpen ? '动作工坊' : '游乐场';
  scene.release(performance.now(), undefined, false);
  resize();
};

function setPause(v) {
  paused = v;
  frameBudget = 0;
  el('sceneStatus').textContent = v ? '已暂停' : '运行中';
  const b = el('pause');
  b.setAttribute('aria-pressed', String(v));
  b.title = v ? '继续' : '暂停'; b.setAttribute('aria-label', b.title);
  b.querySelector('path').setAttribute('d', v ? 'M7 5l11 7-11 7Z' : 'M8 5v14M16 5v14');
}

function resize() {
  if (!arenaFrame.hidden) return;
  const {width, height} = field.getBoundingClientRect();
  if (!width || !height) return;
  const dpr = min(devicePixelRatio || 1, 2);
  field.width = Math.round(width * dpr);
  field.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const scale = min(1.46 * el('size').value / 100, width / 354, height / 218);
  if (!studioOpen) lab.resize(width, height, scale, scale * 85, height - scale * 22);
  viewport = {width, height, scale};
  renderScene();
}

openArena.onclick = () => {
  scene.release(performance.now(), undefined, false);
  stopStudioDrag();
  previewApp.hidden = true;
  arenaFrame.hidden = false;
  if (!arenaFrame.hasAttribute('srcdoc') && !arenaFrame.hasAttribute('src')) {
    const html = JSON.parse(el('soloArenaDocument').textContent);
    if (html) arenaFrame.srcdoc = html;
    else arenaFrame.src = arenaFrame.dataset.devSrc;
  } else {
    arenaFrame.contentWindow.postMessage('terrypet:resume-solo', '*');
  }
  arenaFrame.focus();
};

window.addEventListener('message', event => {
  if (event.source !== arenaFrame.contentWindow || event.data !== 'terrypet:show-preview') return;
  arenaFrame.contentWindow.postMessage('terrypet:pause-solo', '*');
  arenaFrame.hidden = true;
  previewApp.hidden = false;
  resize();
  openArena.focus();
});

function stopStudioDrag() {
  if (!studioDrag) return;
  studioDrag = null;
  field.classList.remove('dragging');
}

function syncCursor(x = world.rawCursor.x, y = world.rawCursor.y) {
  const canGrab = !studioOpen && !paused && (scene.canGrabPet(x, y) || scene.inPetHover(x, y));
  field.classList.toggle('grabbable', canGrab);
  field.classList.toggle('grabbing', !studioOpen && world.grabId !== null);
}

function onPoint(e) {
  if (studioOpen) {
    if (studioDrag && e.pointerId === studioDrag.id) {
      const dx = e.clientX - studioDrag.lastX;
      studioDrag.lastX = e.clientX;
      setStudioYaw(studio.yawDeg + dx * 0.65, true);
    }
    return;
  }
  if (paused) return;
  const {left, top} = field.getBoundingClientRect();
  const x = e.clientX - left, y = e.clientY - top;
  scene.move(x, y, performance.now(), e.pointerId);
  syncCursor(x, y);
  syncMode();
}

field.onpointermove = onPoint;
field.onpointerdown = e => {
  if (e.button !== 0) return;
  if (studioOpen) {
    studioDrag = {id: e.pointerId, lastX: e.clientX};
    field.classList.add('dragging');
    field.setPointerCapture(e.pointerId);
    return;
  }
  if (paused) return;
  const {left, top} = field.getBoundingClientRect();
  const x = e.clientX - left, y = e.clientY - top;
  if (scene.press(x, y, performance.now(), e.pointerId)) {
    field.setPointerCapture(e.pointerId);
    if (world.dragId === e.pointerId) lab.record('抓住球');
  }
  syncCursor(x, y);
  syncMode();
};
field.onpointerup = field.onpointercancel = e => {
  if (studioDrag && e.pointerId === studioDrag.id) stopStudioDrag();
  const releasedBall = world.dragId !== null && world.dragId === e.pointerId;
  const now = performance.now();
  const releasedPet = e.type === 'pointerup' && world.grabId === e.pointerId;
  if (releasedPet) {
    const {left, top} = field.getBoundingClientRect();
    scene.move(e.clientX - left, e.clientY - top, now, e.pointerId);
  }
  scene.release(now, e.pointerId, releasedPet);
  if (releasedBall) lab.record(Math.hypot(world.toy.vx, world.toy.vy) > 4 ? '手动丢球' : '放下球');
  syncCursor(e.clientX, e.clientY);
};
field.onlostpointercapture = field.onpointerup;
el('speed').oninput = () => { world.speedFactor = Number(el('speed').value) / 100; };
el('size').oninput = resize;
el('bones').onchange = () => renderScene();
el('showVectors').onchange = () => renderScene();

function replay(change) {
  scene.release(performance.now(), undefined, false);
  const speedFactor = world.speedFactor;
  change();
  scene = lab.scene;
  world = scene.world;
  world.speedFactor = speedFactor;
  lastMode = null;
  setPause(false);
  syncCursor();
  renderScene();
}

el('scenarioList').onclick = event => {
  const button = event.target.closest('[data-scenario]');
  if (button) replay(() => lab.selectScenario(button.dataset.scenario));
};
el('replayScenario').onclick = () => replay(lab.reset);
el('stepScenario').onclick = () => {
  setPause(true);
  lab.advance(labStep, true);
  renderScene();
};
el('pause').onclick = () => setPause(!paused);
el('tune').onclick = () => {
  el('settings').hidden = !el('settings').hidden;
  el('tune').setAttribute('aria-expanded', !el('settings').hidden);
};
document.addEventListener('pointerdown', e => {
  if (!el('settings').hidden && !e.target.closest('#settings,#tune')) el('tune').click();
});
document.onkeydown = e => {
  if (e.key === 'Escape' && !el('settings').hidden) el('tune').click();
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault();
    if (studioOpen) el('stPlay').click();
    else setPause(!paused);
  }
};
el('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
if (!document.fullscreenEnabled) el('full').hidden = true;

// Expose API for automated visual verification
window.TerryPet = {
  animals, createPlayer, Pose, CLIPS, solveRig: siamese.solve, renderCat: siamese.draw,
  drawTennisBall, studio, setStudioYaw, get actor() { return scene.actor; }, get cat() { return scene.actor; }, get animal() { return scene.animal; }, get toy() { return world.toy; },
  get validation() { return lab.snapshot(); }, DIRS, LOAF_BASE, SLEEP_BASE
};

function tick(now) {
  const dt = lastTs ? min((now - lastTs) / 1000, 0.04) : 0.016;
  lastTs = now;
  if (!arenaFrame.hidden) {
    requestAnimationFrame(tick);
    return;
  }
  if (studioOpen) {
    if (studio.playing) {
      preview.advance(dt);
      renderScene();
    }
  } else if (!paused) {
    frameBudget += dt;
    while (frameBudget >= labStep) {
      lab.advance(labStep);
      frameBudget -= labStep;
    }
    renderScene();
  }
  requestAnimationFrame(tick);
}

selectMode('follow');
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe(field);
resize();
lab.selectScenario('free');
scene = lab.scene;
world = scene.world;
requestAnimationFrame(tick);
