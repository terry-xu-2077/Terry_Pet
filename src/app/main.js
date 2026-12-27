import { DIRS, createStudio } from './studio.js';
import { el } from './dom.js';
import { drawPlayground } from '../playground/draw.js';
import { createPlayground } from '../playground/scene.js';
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

const field = el('field');
const previewApp = el('previewApp');
const arenaFrame = el('soloArena');
const openArena = el('openArena');
const ctx = field.getContext('2d');
const scene = createPlayground();
const {world} = scene;
const {toy} = world;
const preview = createStudio(scene.animal, renderScene, 'sit');
const {studio, setStudioYaw} = preview;
let paused = false, lastTs = 0, studioOpen = false, studioDrag = null;
let lastMode, viewport;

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
  else drawPlayground(ctx, scene, showBones, layer);
  syncMode();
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
  scene.switchAnimal(entry);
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
  scene.release(performance.now());
  resize();
};

function setPause(v) {
  paused = v;
  const b = el('pause');
  b.setAttribute('aria-pressed', String(v));
  b.title = v ? '继续' : '暂停'; b.setAttribute('aria-label', b.title);
  b.querySelector('path').setAttribute('d', v ? 'M7 5l11 7-11 7Z' : 'M8 5v14M16 5v14');
}

function resize() {
  if (!arenaFrame.hidden) return;
  const width = innerWidth, height = innerHeight;
  const dpr = min(devicePixelRatio || 1, 2);
  field.width = width * dpr; field.height = height * dpr;
  field.style.width = width + 'px'; field.style.height = height + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const ceilH = document.querySelector('header').offsetHeight;
  const flr = studioOpen ? height - 30 : document.querySelector('footer').getBoundingClientRect().top;
  const scale = min(1.55 * el('size').value / 100, width / 260, (flr - ceilH) / 160);
  if (!studioOpen) scene.resize(width, height, scale, ceilH + scale * 115, flr - scale * 22);
  viewport = {width, height, scale};
  renderScene();
}

openArena.onclick = () => {
  scene.release(performance.now());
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
  scene.move(e.clientX, e.clientY, performance.now(), e.pointerId);
  syncCursor(e.clientX, e.clientY);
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
  if (scene.press(e.clientX, e.clientY, performance.now(), e.pointerId)) field.setPointerCapture(e.pointerId);
  syncCursor(e.clientX, e.clientY);
  syncMode();
};
field.onpointerup = field.onpointercancel = e => {
  if (studioDrag && e.pointerId === studioDrag.id) stopStudioDrag();
  scene.release(performance.now(), e.pointerId);
  syncCursor(e.clientX, e.clientY);
};
field.onlostpointercapture = field.onpointerup;
el('speed').oninput = () => { world.speedFactor = Number(el('speed').value) / 100; };
el('size').oninput = resize;
el('bones').onchange = () => renderScene();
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
  drawTennisBall, studio, setStudioYaw, get actor() { return scene.actor; }, get cat() { return scene.actor; }, get animal() { return scene.animal; }, toy, DIRS, LOAF_BASE, SLEEP_BASE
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
    scene.advance(dt, {landmarks:[
      {x:world.width * 0.22,y:world.bottomY - 28 * world.scale,kind:'edge',interest:0.62},
      {x:world.width * 0.78,y:world.bottomY - 28 * world.scale,kind:'edge',interest:0.58},
      {x:world.width * 0.55,y:world.topY + 32 * world.scale,kind:'edge',interest:0.52}
    ]});
    renderScene();
  }
  requestAnimationFrame(tick);
}

selectMode('follow');
window.onresize = resize;
resize();
requestAnimationFrame(tick);
