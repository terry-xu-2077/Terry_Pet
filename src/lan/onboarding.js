import {coatControls} from '../app/coat-controls.js';
import {randomCoat} from '../animals/coat-colors.js';
import {personalityPresets} from '../behavior/presets.js';
import {createTypePicker} from '../app/type-picker.js';
import {animals} from '../animals/catalog.js';
import {personalities} from '../animals/cat/personality.js';
import {items, slotFor, itemId, labelFor, readOutfit} from '../accessories/catalog.js';
import {createDecoration} from '../accessories/render.js';
import {createPlayground} from '../playground/scene.js';
import {drawPlayground} from '../playground/draw.js';
import {sfx} from './sfx.js';
import {icon} from '../app/accessory-icons.js';
import {DEG, clamp, mix} from '../engine/math.js';

const STORAGE_KEY = 'TerryPet.lan.profile.v1';
const UUID_KEY = 'TerryPet.lan.uuid.v1';

export function createUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function getOrCreatePlayerUuid(existing = null) {
  if (typeof existing === 'string' && existing.length >= 8) return existing;
  try {
    const saved = localStorage.getItem(UUID_KEY);
    if (saved && saved.length >= 8) return saved;
    const id = createUuid();
    localStorage.setItem(UUID_KEY, id);
    return id;
  } catch {
    return createUuid();
  }
}

export function buildPersonality(sliders, baseLabel = '自定义性格') {
  const talkative = clamp(Number(sliders.talkative ?? 0.52), 0.05, 1);
  const playful = clamp(Number(sliders.playful ?? 0.55), 0.05, 1);
  const lazy = clamp(Number(sliders.lazy ?? 0.5), 0.05, 1);
  const ballDrive = clamp(Number(sliders.ballDrive ?? 0.6), 0.05, 1);
  const rollChance = clamp(Number(sliders.rollChance ?? 0.04), 0.01, 0.3);
  return {
    label: baseLabel,
    talkative,
    playful,
    lazy,
    ballDrive,
    rollChance,
    ...Object.fromEntries(['clingy', 'curiosity', 'agility', 'endurance']
      .filter(key => Number.isFinite(sliders[key]))
      .map(key => [key, clamp(sliders[key], 0, 1)])),
    ballDecay: mix(0.18, 0.045, ballDrive),
    ballThreshold: mix(0.40, 0.14, ballDrive),
    idleMin: mix(2.2, 6.2, lazy),
    idleMax: mix(4.8, 10.5, lazy)
  };
}

export function presetForAnimal(animalId) {
  const p = personalities[animalId] ?? animals.find(a => a.id === animalId)?.personality;
  if (p) return {...p};
  return buildPersonality({talkative: 0.62, playful: 0.68, lazy: 0.38, ballDrive: 0.65}, '鸭鸭性格');
}

export function randomPet(traits, budget = traits?.budget, animal = animals[Math.floor(Math.random() * animals.length)], previousCoat) {
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const outfit = readOutfit(animal, {});
  outfit.coat = {id: animal.id, colors: randomCoat(animal.id, previousCoat?.colors)};
  outfit.lastRoll = {id:animal.id,colors:[...outfit.coat.colors]};
  const base = presetForAnimal(animal.id);
  let allocation;
  if (traits) allocation = traits.randomize(budget);
  else {
    const {points} = pick(personalityPresets(['talkative', 'playful', 'lazy', 'ballDrive', 'curiosity']));
    allocation = Object.fromEntries(Object.entries(points).map(([key, value]) => [key, value / 10]));
  }
  return {animalId: animal.id, outfit, pointBudget: budget, personality: buildPersonality({...base, ...allocation})};
}

function usesDefaultPetName(profile, animal) {
  const name = String(profile?.petName ?? '').trim();
  return !name || (profile.petNameIsDefault ?? name === animal.label);
}

export function loadSavedProfile(storageKey = STORAGE_KEY) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.username || !data.petName) return null;
    const animal = animals.find(a => a.id === data.animalId) || animals[0];
    const uuid = getOrCreatePlayerUuid(data.uuid);
    const petNameIsDefault = usesDefaultPetName(data, animal);
    const loaded = {
      uuid,
      ...(Number.isInteger(data.pointBudget) ? {pointBudget:data.pointBudget} : {}),
      username: String(data.username).slice(0, 16),
      petName: petNameIsDefault ? animal.label : String(data.petName).slice(0, 16),
      petNameIsDefault,
      animalId: animal.id,
      personality: buildPersonality(data.personality || presetForAnimal(animal.id)),
      outfit: readOutfit(animal, data.outfit)
    };
    if (!data.uuid) saveProfile(loaded, storageKey);
    return loaded;
  } catch {
    return null;
  }
}

export function saveProfile(profile, storageKey = STORAGE_KEY) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(profile));
  } catch {}
}

export function buildBreedButtons(grid, onSelect) {
  for (const animal of animals) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'breed-tile';
    button.dataset.id = animal.id;

    const canvas = document.createElement('canvas');
    canvas.width = 168;
    canvas.height = 144;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    const pose = animal.sample(animal.species === '猫' ? 'sit' : 'idle', 0.5, 22 * DEG);
    animal.draw(ctx, 42, animal.species === '青蛙' ? 52 : 57, 0.78, pose);

    const label = document.createElement('span');
    label.className = 'breed-tile-label';
    label.textContent = animal.label;
    button.append(canvas, label);
    button.onclick = () => onSelect(animal);
    grid.append(button);
  }
}

export function createOnboarding(onComplete, storageKey, {
  randomAccessoryColors = false, onAppearanceChange, traitBudget, outlineScale, lockBreed = false,
  coatContainer, useFullPreview = false
} = {}) {
  let profileKey = storageKey;
  const modal = document.getElementById('onboardModal');
  const titleEl = document.getElementById('onboardTitle');
  const closeBtn = document.getElementById('onboardClose');
  const settingsBtn = document.getElementById('onboardSettingsBtn');
  const settingsMenu = document.getElementById('onboardSettingsMenu');
  const onboardSfxToggleBtn = document.getElementById('onboardSfxToggleBtn');
  const randomizePetBtn = document.getElementById('randomizePetBtn');
  const clearOutfitBtn = document.getElementById('clearOutfitBtn');
  const resetTraitBtn = document.getElementById('resetTraitsBtn');
  const userInput = document.getElementById('inputUsername');
  const petInput = document.getElementById('inputPetName');
  const breedGrid = lockBreed ? null : document.getElementById('breedGrid');
  const accessorySlots = document.getElementById('accessorySlots');
  const submitBtn = document.getElementById('submitProfileBtn');
  const previewCanvas = document.getElementById('previewCanvas');
  const pCtx = previewCanvas.getContext('2d');

  const sliderEls = {
    talkative: document.getElementById('sliderTalkative'),
    playful: document.getElementById('sliderPlayful'),
    lazy: document.getElementById('sliderLazy'),
    ballDrive: document.getElementById('sliderBallDrive'),
    curiosity: document.getElementById('sliderCuriosity')
  };
  const valEls = {
    talkative: document.getElementById('valTalkative'),
    playful: document.getElementById('valPlayful'),
    lazy: document.getElementById('valLazy'),
    ballDrive: document.getElementById('valBallDrive'),
    curiosity: document.getElementById('valCuriosity')
  };

  let pointBudget = traitBudget?.budget;
  const traitBalance = traitBudget && document.getElementById('desktopTraitBalance');
  const traitPoints = (value) => Math.round(value * traitBudget.max);
  const readTraits = sliders => traitBudget
    ? buildPersonality(traitBudget.normalize(sliders, pointBudget), sliders.label)
    : {...sliders, curiosity:sliders.curiosity ?? 0.5};
  if (traitBudget) {
    const list = modal.querySelector('.sliders-list');
    list.replaceChildren();
    for (const [key, [name, description]] of Object.entries(traitBudget.fields)) {
      const row = document.createElement('label');
      row.className = 'slider-row';
      row.title = description;
      const meta = document.createElement('span');
      meta.className = 'slider-meta';
      const caption = document.createElement('span');
      caption.textContent = name;
      const value = document.createElement('strong');
      value.setAttribute('aria-hidden', 'true');
      meta.append(caption, value);
      const input = document.createElement('input');
      input.type = 'range';
      input.min = traitBudget.min;
      input.max = traitBudget.max;
      input.setAttribute('aria-label', name);
      input.setAttribute('aria-description', description);
      row.append(meta, input);
      list.append(row);
      sliderEls[key] = input;
      valEls[key] = value;
    }
  }

  const picker = createTypePicker(Object.keys(sliderEls), allocation => {
    const changes = Object.fromEntries(Object.entries(allocation).map(([key, points]) => [key, points / 10]));
    draft.personality = buildPersonality({...draft.personality, ...changes}, '自定义性格');
    syncSlidersUI();
    previewScene.setPersonality(draft.personality);
  });
  const ribbon = modal.querySelector('.trait-card .card-ribbon');
  if (traitBalance) ribbon.insertBefore(picker.badge, traitBalance);
  else {
    ribbon.querySelectorAll('.star').forEach(star => star.remove());
    ribbon.append(picker.badge);
  }

  // Live autonomous mini-playground for the center showcase
  const previewScene = createPlayground();
  let draft = null;
  let previewLayer = null;
  let stageSize = {w: 500, h: 460, scale: 1.35};
  let rafId = 0;
  let lastFrameMs = 0;
  let nextWanderAt = 0;
  let userInteractUntil = 0;
  let prevPreviewVocal = false;
  let prevPreviewBallVx = 0;
  let prevPreviewBallVy = 0;

  function syncOnboardSfxBtn() {
    if (!onboardSfxToggleBtn) return;
    onboardSfxToggleBtn.textContent = sfx.isMuted() ? '🔇 音效：静音' : '🔊 音效：开启';
  }

  function getAnimal() {
    return animals.find(a => a.id === draft.animalId) || animals[0];
  }

  function syncPetName() {
    petInput.placeholder = getAnimal().label;
    if (draft.petNameIsDefault) petInput.value = getAnimal().label;
  }

  petInput.addEventListener('input', () => {
    draft.petNameIsDefault = !petInput.value.trim();
  });

  function setSettingsOpen(open, playSound = false) {
    if (!settingsMenu) return;
    const changed = settingsMenu.hidden === open;
    settingsMenu.hidden = !open;
    settingsBtn.setAttribute('aria-expanded', String(open));
    if (open) syncOnboardSfxBtn();
    if (playSound && changed) {
      if (open) sfx.playPanelOpen();
      else sfx.playPanelClose();
    }
  }

  if (settingsBtn) settingsBtn.onclick = e => {
    e.stopPropagation();
    setSettingsOpen(settingsMenu.hidden, true);
  };

  if (onboardSfxToggleBtn) {
    onboardSfxToggleBtn.onclick = () => {
      const nowMuted = sfx.toggleMute();
      syncOnboardSfxBtn();
      const hudBtn = document.getElementById('sfxToggleBtn');
      if (hudBtn) hudBtn.textContent = nowMuted ? '🔇' : '🔊';
      if (!nowMuted) sfx.playClick();
    };
  }

  document.addEventListener('pointerdown', e => {
    if (settingsMenu && !settingsMenu.hidden && !e.target.closest('.settings-wrap')) {
      setSettingsOpen(false);
    }
  });
  settingsBtn?.closest('.settings-wrap').addEventListener('keydown', e => {
    if (e.key !== 'Escape' || settingsMenu.hidden) return;
    setSettingsOpen(false);
    settingsBtn.focus();
  });

  function updateSliderVisual(input) {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const val = Number(input.value || 0);
    const pct = ((val - min) / Math.max(1, max - min)) * 100;
    input.style.setProperty('--pct', pct.toFixed(1) + '%');
  }

  function refreshPreviewLayer() {
    if (!draft) return;
    const animal = getAnimal();
    previewLayer = createDecoration(animal, draft.outfit);
    onAppearanceChange?.(animal, previewLayer);
  }

  function syncPreviewAnimal({resetPosition = false} = {}) {
    if (!draft) return;
    const animal = getAnimal();
    previewScene.switchAnimal(animal);
    previewScene.setPersonality(draft.personality);
    refreshPreviewLayer();
    if (resetPosition && stageSize.w > 0 && previewScene.actor) {
      previewScene.actor.x = stageSize.w * 0.44;
      previewScene.actor.y = stageSize.h * 0.62;
      previewScene.actor.yaw = 20 * DEG;
      const toy = previewScene.world.toy;
      toy.x = clamp(stageSize.w * 0.68, 44, stageSize.w - 44);
      toy.y = clamp(stageSize.h * 0.66, previewScene.world.topY, previewScene.world.bottomY);
      toy.vx = 0;
      toy.vy = 0;
    }
  }

  function resizeStage() {
    if (modal.hidden) return;
    const {width: w, height: h} = previewCanvas.getBoundingClientRect();
    if (w < 20 || h < 20) return;
    const isMobile = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
    const bufW = Math.max(1, Math.round(w * dpr));
    const bufH = Math.max(1, Math.round(h * dpr));
    if (previewCanvas.width !== bufW || previewCanvas.height !== bufH) {
      previewCanvas.width = bufW;
      previewCanvas.height = bufH;
    }
    const scale = clamp(Math.min(w / 320, h / 300), 0.68, 1.55);
    stageSize = {w, h, scale};
    if (useFullPreview) {
      const bodyScale = scale * getAnimal().bodyScale;
      const topY = Math.min(h / 2, Math.max(22, 80 * bodyScale));
      const bottomY = Math.max(topY, h - Math.max(22, 20 * bodyScale));
      const petMargin = Math.min(w / 2, Math.max(22, 64 * bodyScale));
      const ballMargin = Math.min(w / 2, 28 * Math.min(1.08, scale * 0.86));
      previewScene.resize(w, h, scale, topY, bottomY, {petMargin, ballMargin});
      return;
    }
    const topY = Math.max(48, h * 0.30);
    const bottomY = Math.max(topY + 28, h * 0.86);
    previewScene.resize(w, h, scale, topY, bottomY);
  }

  function scheduleNextWander(nowSec) {
    const lazy = draft?.personality?.lazy ?? 0.5;
    const wait = mix(2.2, 5.2, lazy) + Math.random() * 2.2;
    nextWanderAt = nowSec + wait;
  }

  function pickWanderTarget() {
    const {w, scale} = stageSize;
    const {topY, bottomY} = previewScene.world;
    const marginX = useFullPreview ? previewScene.world.petMargin : Math.max(72, scale * 86);
    const minX = Math.min(w * 0.5, marginX);
    const maxX = Math.max(w * 0.5, w - marginX);
    let tx = minX + Math.random() * Math.max(1, maxX - minX);
    let ty = topY + Math.random() * Math.max(1, bottomY - topY);
    const a = previewScene.actor;
    if (a && Math.hypot(tx - a.x, ty - a.y) < 70) {
      tx = a.x < w * 0.5 ? maxX - 18 : minX + 18;
    }
    return {x: clamp(tx, minX, maxX), y: clamp(ty, topY, bottomY)};
  }

  function drawPreviewFrame() {
    const {w, h} = stageSize;
    pCtx.save();
    pCtx.setTransform(previewCanvas.width / w, 0, 0, previewCanvas.height / h, 0, 0);
    pCtx.clearRect(0, 0, w, h);
    drawPlayground(pCtx, previewScene, false, previewLayer, outlineScale?.());
    pCtx.restore();
  }

  function startPreviewLoop() {
    cancelAnimationFrame(rafId);
    lastFrameMs = performance.now();
    scheduleNextWander(previewScene.world.simTime + 0.8);

    const tick = nowMs => {
      if (modal.hidden || !draft) return;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;

      // Autonomous free roaming when the user isn't interacting and pet isn't playing with the ball
      const actor = previewScene.actor;
      const simTime = previewScene.world.simTime;
      if (
        nowMs > userInteractUntil &&
        previewScene.world.grabId === null &&
        previewScene.world.dragId === null &&
        actor &&
        !actor.grabbed &&
        !actor.autoPlay &&
        simTime >= nextWanderAt
      ) {
        if (actor.mode === 'follow' && actor.speed < 12) {
          const target = pickWanderTarget();
          previewScene.world.pointer = target;
        }
        scheduleNextWander(simTime);
      }

      previewScene.advance(dt);

      // Live preview audio: meow/quack, purr while petting, and tennis ball kicks/bounces
      if (actor) {
        const isCat = previewScene.animal.species === '猫';
        const vocalNow = (actor.meowTime ?? -1) >= 0 || (actor.quackTime ?? -1) >= 0 || actor.clip === previewScene.animal.call;
        if (vocalNow && !prevPreviewVocal) {
          sfx.playCall(previewScene.animal.call, 0.63);
        }
        prevPreviewVocal = vocalNow;
        if (isCat && (actor.petCharge > 0.45 || actor.clip === 'pet')) {
          sfx.playPurr(0.45);
        }
      }
      const toy = previewScene.world.toy;
      const pSpd = Math.hypot(prevPreviewBallVx, prevPreviewBallVy);
      const cSpd = Math.hypot(toy.vx, toy.vy);
      const bounced = (prevPreviewBallVx * toy.vx < -900) || (prevPreviewBallVy * toy.vy < -900);
      if (previewScene.world.dragId === null) {
        if (cSpd > pSpd + 65) {
          sfx.playPawHit(clamp(cSpd / 420, 0.25, 1));
        } else if (bounced && pSpd > 55) {
          sfx.playBounce(clamp(pSpd / 420, 0.2, 0.9));
        }
      }
      prevPreviewBallVx = toy.vx;
      prevPreviewBallVy = toy.vy;

      drawPreviewFrame();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  // Interactive pointer handling on the center preview canvas (tennis ball, petting, calling over, picking up)
  function stageCoords(e) {
    const rect = previewCanvas.getBoundingClientRect();
    return {x: e.clientX - rect.left, y: e.clientY - rect.top};
  }

  previewCanvas.addEventListener('pointermove', e => {
    if (modal.hidden) return;
    const {x, y} = stageCoords(e);
    if (previewScene.world.dragId !== null || previewScene.world.grabId !== null) {
      previewScene.move(x, y, performance.now(), e.pointerId);
      userInteractUntil = performance.now() + 2600;
      return;
    }
    const toy = previewScene.world.toy;
    const onBall = Math.hypot(x - toy.x, y - toy.y) < 42;
    const grabbable = onBall || previewScene.canGrabPet(x, y);
    previewCanvas.classList.toggle('grabbable', grabbable);
    if (previewScene.inPetHover(x, y)) {
      previewScene.move(x, y, performance.now(), e.pointerId);
      userInteractUntil = performance.now() + 1800;
    }
  });

  previewCanvas.addEventListener('pointerdown', e => {
    if (modal.hidden) return;
    const {x, y} = stageCoords(e);
    const now = performance.now();
    userInteractUntil = now + 3200;
    const captured = previewScene.press(x, y, now, e.pointerId);
    if (captured) {
      previewCanvas.setPointerCapture(e.pointerId);
      previewCanvas.classList.add('grabbing');
    }
  });

  const endStagePointer = e => {
    if (previewScene.world.grabId !== null || previewScene.world.dragId !== null) {
      previewScene.release(performance.now(), e.pointerId);
      previewCanvas.classList.remove('grabbing');
      userInteractUntil = performance.now() + 2600;
    }
  };
  previewCanvas.addEventListener('pointerup', endStagePointer);
  previewCanvas.addEventListener('pointercancel', endStagePointer);

  window.addEventListener('resize', () => {
    if (!modal.hidden) resizeStage();
  });
  window.addEventListener('orientationchange', () => {
    if (!modal.hidden) setTimeout(resizeStage, 120);
  });
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      if (!modal.hidden) resizeStage();
    }).observe(previewCanvas);
  }

  function syncSlidersUI() {
    let spent = 0;
    const points = {};
    for (const [key, input] of Object.entries(sliderEls)) {
      const value = draft.personality[key] ?? 0.5;
      points[key] = value * 10;
      const amount = traitBudget ? traitPoints(value) : Math.round(value * 100);
      input.value = amount;
      valEls[key].textContent = amount + (traitBudget ? ' 点' : '%');
      if (traitBudget) input.setAttribute('aria-valuetext', amount + ' 点');
      spent += amount;
      updateSliderVisual(input);
    }
    const budget = traitBudget ? pointBudget - Math.round(points.agility) - Math.round(points.endurance) : undefined;
    picker.sync(points, budget);
    if (traitBalance) {
      traitBalance.textContent = '剩余 ' + (pointBudget - spent) + ' / ' + pointBudget + ' 点';
      resetTraitBtn.textContent = pointBudget > traitBudget.budget ? '重置为' + traitBudget.budget + '点' : '恢复默认';
    }
  }

  function buildBreedGrid() {
    if (!breedGrid) return;
    if (!breedGrid.childElementCount) {
      buildBreedButtons(breedGrid, animal => {
        sfx.playClick();
        draft.animalId = animal.id;
        syncPetName();
        draft.outfit = readOutfit(animal, draft.outfit);
        if (!traitBudget) draft.personality = readTraits(presetForAnimal(animal.id));
        syncSlidersUI();
        buildBreedGrid();
        renderAccessorySlots();
        syncPreviewAnimal();
        sfx.playCall(animal.call, 0.6);
      });
    }
    for (const button of breedGrid.children) {
      const isActive = button.dataset.id === draft.animalId;
      button.classList.toggle('active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    }
  }

  function updateSlotOptionsVisuals(section, slot) {
    const animal = getAnimal();
    const outfit = draft.outfit;
    for (const btn of section.querySelectorAll('[data-choice]')) {
      const choice = btn.dataset.choice;
      const isSelected = outfit[slot] === choice;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
      if (slot === 'ears') {
        const cv = btn.querySelector('canvas');
        const tc = cv.getContext('2d');
        tc.clearRect(0, 0, cv.width, cv.height);
        const layer = createDecoration(animal, {...outfit, ears: choice, neck: null});
        animal.draw(tc, 68, 148, 1.92, animal.sample('sit', 0), false, layer);
      } else {
        outfit.colors[choice].forEach((hex, i) => btn.style.setProperty('--c' + i, hex));
      }
    }
  }

  function renderSlotState(section, slot) {
    const outfit = draft.outfit;
    const selected = outfit[slot];
    updateSlotOptionsVisuals(section, slot);

    const removeBtn = section.querySelector('.remove-piece');
    removeBtn.hidden = !selected;
    removeBtn.onclick = () => {
      sfx.playPanelClose();
      delete outfit[slot];
      renderSlotState(section, slot);
      refreshPreviewLayer();
    };

    const swatches = section.querySelector('.swatches');
    swatches.replaceChildren();
    if (!selected) return;

    const id = itemId(slot, selected);
    const colors = randomAccessoryColors ? document.createElement('div') : swatches;
    if (randomAccessoryColors) {
      colors.className = 'swatch-values';
      swatches.append(colors);
    }
    items[id].fields.forEach((fieldName, idx) => {
      const wrap = document.createElement('label');
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.value = outfit.colors[id][idx];
      inp.setAttribute('aria-label', `${items[id].label} · ${fieldName}`);
      inp.oninput = () => {
        outfit.colors[id][idx] = inp.value;
        updateSlotOptionsVisuals(section, slot);
        refreshPreviewLayer();
      };
      wrap.append(inp, document.createTextNode(fieldName));
      colors.append(wrap);
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'swatch-reset';
    resetBtn.textContent = '还原';
    resetBtn.title = `还原${items[id].label}配色`;
    resetBtn.onclick = () => {
      sfx.playClick();
      outfit.colors[id] = [...items[id].colors];
      renderSlotState(section, slot);
      refreshPreviewLayer();
      if (randomAccessoryColors) section.querySelector('.swatch-reset').focus();
    };
    if (randomAccessoryColors) {
      resetBtn.classList.add('swatch-icon');
      resetBtn.setAttribute('aria-label', resetBtn.title);
      resetBtn.replaceChildren(swatchIcon('restore'));
      const randomBtn = document.createElement('button');
      randomBtn.type = 'button';
      randomBtn.className = 'swatch-icon swatch-random';
      randomBtn.title = '随机配色 · ' + items[id].label;
      randomBtn.setAttribute('aria-label', randomBtn.title);
      randomBtn.append(swatchIcon('dice-5'));
      randomBtn.onclick = () => {
        sfx.playClick();
        outfit.colors[id] = pickPalette(id, outfit.colors[id]);
        renderSlotState(section, slot);
        refreshPreviewLayer();
        section.querySelector('.swatch-random').focus();
      };
      colors.append(randomBtn);
    }
    swatches.append(resetBtn);
  }

  function swatchIcon(name) {
    const image = document.createElement('img');
    image.src = typeof TERRY_OFFLINE_ICONS !== 'undefined' ? TERRY_OFFLINE_ICONS[name] : 'icons/' + name + '.svg';
    image.alt = '';
    return image;
  }

  function renderAccessorySlots() {
    const animal = getAnimal();
    accessorySlots.replaceChildren();
    (coatContainer ?? accessorySlots).replaceChildren(coatControls(animal, draft.outfit, () => {
      const ears = accessorySlots.querySelector('[data-slot="ears"]');
      if (ears) updateSlotOptionsVisuals(ears, 'ears');
      refreshPreviewLayer();
    }, randomAccessoryColors ? swatchIcon : null));

    if (animal.id==='chick') {
      const suit=document.createElement('button');
      suit.type='button';
      suit.className='chick-kit';
      suit.textContent='一键穿搭 · iKun 球场小鸡';
      suit.title='中分假发 + 篮球背带';
      suit.onclick=()=>{
        Object.assign(draft.outfit,{head:'parting',neck:'jersey'});
        for (const id of ['parting','jersey']) draft.outfit.colors[id]=[...items[id].colors];
        renderAccessorySlots();
        refreshPreviewLayer();
      };
      accessorySlots.append(suit);
    }
    for (const slot of animal.slots) {
      const {label, options} = slotFor(animal, slot);
      const section = document.createElement('div');
      section.className = 'acc-slot-section';
      section.dataset.slot = slot;

      const head = document.createElement('div');
      head.className = 'acc-slot-head';
      const title = document.createElement('h3');
      title.textContent = label;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'remove-piece';
      removeBtn.textContent = '摘下';
      head.append(title, removeBtn);

      const optionsRow = document.createElement('div');
      optionsRow.className = 'accessory-options';
      if (options.length === 4) optionsRow.classList.add('four-options');
      for (const choice of options) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'acc-option-btn';
        btn.dataset.choice = choice;
        btn.innerHTML = slot === 'ears'
          ? '<canvas width="136" height="84" aria-hidden="true"></canvas>'
          : icon(choice);
        const lbl = document.createElement('span');
        lbl.className = 'acc-option-label';
        lbl.textContent = labelFor(slot, choice);
        btn.append(lbl);
        btn.onclick = () => {
          if (draft.outfit[slot] === choice) {
            sfx.playPanelClose();
            delete draft.outfit[slot];
          } else {
            sfx.playClick();
            draft.outfit[slot] = choice;
          }
          renderSlotState(section, slot);
          refreshPreviewLayer();
        };
        optionsRow.append(btn);
      }

      const swatches = document.createElement('div');
      swatches.className = 'swatches';

      section.append(head, optionsRow, swatches);
      accessorySlots.append(section);
      renderSlotState(section, slot);
    }
  }

  for (const [key, input] of Object.entries(sliderEls)) {
    input.oninput = () => {
      let value = Number(input.value) / 100;
      if (traitBudget) {
        const spentElsewhere = Object.keys(sliderEls).reduce((sum, other) =>
          other === key ? sum : sum + traitPoints(draft.personality[other]), 0);
        value = Math.min(Number(input.value), pointBudget - spentElsewhere) / traitBudget.max;
      }
      draft.personality = buildPersonality({...draft.personality, [key]: value}, '自定义性格');
      syncSlidersUI();
      previewScene.setPersonality(draft.personality);
    };
  }

  resetTraitBtn.onclick = () => {
    sfx.playClick();
    pointBudget = traitBudget?.budget;
    draft.personality = readTraits(presetForAnimal(draft.animalId));
    syncSlidersUI();
    previewScene.setPersonality(draft.personality);
    setSettingsOpen(false);
  };

  clearOutfitBtn.onclick = () => {
    sfx.playPanelClose();
    const animal = getAnimal();
    for (const slot of animal.slots) delete draft.outfit[slot];
    renderAccessorySlots();
    refreshPreviewLayer();
    setSettingsOpen(false);
  };

  // Keep recognisable materials together, even when rolling a full outfit.
  const pairs = (...rows) => rows.map(row=>row.split(' ').map(hex=>'#'+hex));
  const leaves = pairs('697336 a5b464','437954 91c779','547d62 bbd99a','6a8739 d5df71');
  const leather = pairs('43323a d79b65','342c35 9e8cab','6b4231 f4bc78','324053 cca56c');
  const metal = pairs('ffc14e fff1ab','a8baca e9f8ff','e09564 ffe0b9');
  const ribbons = pairs('c9555a ffe6b6','50789d f7e6c7','508b7a fff2d5','946c98 f9ddcd',
    'db8657 fff4dc','b5637d ffd8d4','474967 e7b666','57979d f2cb86');
  const RANDOM_PALETTES = {
    greenBud:leaves, sprout:leaves, parting:leather, moustache:leather, patch:leather,
    cowboyHat:leather, topHat:leather, halo:metal,
    egg:pairs('fffdf1 ffb92f','fff6e9 ee9238','fff5d2 f5a142'),
    citrus:pairs('ff9c39 449963','fcc64c 839c50','f07b33 608749'),
    carrot:pairs('50a272 ff9136','709e4d f3aa55','42895b e97536'),
    blush:pairs('fa878a ffe3d4','ec8b7e fff4de','e57e91 ffe3ec'),
    sunglasses:pairs('232024 ffffff','463949 eed2c5','283d55 a7dbe6'),
    visor:pairs('373854 86e9ef','344952 8de3ca','4d355a f4bade'),
    jersey:pairs('f7f6ee 292831 f39032','ffefdc 9a3937 ea8830','e7f3fe 354670 ffa348'),
    bow: [
      ['#56afe3', '#93dcfa'], // 晴空蓝
      ['#f27d9b', '#ffd1df'], // 樱花粉
      ['#e85d5d', '#ffd685'], // 复古红金
      ['#9f86e8', '#dfd4ff'], // 薰衣草紫
      ['#55bfa0', '#cbf2e4'], // 薄荷绿
      ['#f5b041', '#ffe5a8'], // 蜂蜜橘黄
      ['#4b6b99', '#fff4dc'], // 海军蓝米白
      ['#f08c72', '#ffe0d4']  // 珊瑚蜜桃
    ],
    bell: [
      ['#ea6568', '#ffbf36'], // 经典红 + 金铃铛
      ['#5ea9e6', '#ffd24d'], // 天蓝 + 金铃铛
      ['#55bfa0', '#f7dc79'], // 薄荷 + 浅金铃铛
      ['#f288a6', '#ffd466'], // 樱粉 + 金铃铛
      ['#a688e3', '#e2e8f0'], // 淡紫 + 银铃铛
      ['#f2a849', '#ffe07d'], // 暖橘 + 金铃铛
      ['#476899', '#dce4ee'], // 藏青 + 银铃铛
      ['#4e9a6f', '#f4c542']  // 森林绿 + 金铃铛
    ],
    clover: [
      ['#58bc77', '#ffe172', '#268069'], // 经典幸运草
      ['#72cc68', '#fff2a6', '#3a8752'], // 嫩芽春绿
      ['#46ad6c', '#ffd659', '#246e54'], // 翡翠四叶草
      ['#68c48a', '#fff6cc', '#3f8a63'], // 柔和草绿
      ['#7bb856', '#ffe47a', '#4f7a38']  // 暖阳橄榄绿
    ],
    flower: [
      ['#ff94a9', '#ffd466'], // 樱花粉花
      ['#fffdf4', '#ffd24c'], // 小雏菊白
      ['#ff8e72', '#ffe07d'], // 珊瑚橘花
      ['#ffd65a', '#b86b35'], // 向日葵黄
      ['#c8a2f8', '#ffe37a'], // 薰衣草紫花
      ['#8cc4fc', '#ffde6b'], // 勿忘我蓝花
      ['#f26378', '#ffd966'], // 蔷薇红花
      ['#ffb87c', '#fff0a6'], // 杏色暖花
      ['#f5a9db', '#ffdb6e']  // 淡紫粉花
    ],
    cap: [
      ['#ee6546', '#ee6546', '#309c98'], // 复古红帽身 + 青帽檐
      ['#456990', '#f4c95d', '#2f4b6e'], // 藏青 + 暖黄拼色
      ['#5fa876', '#5fa876', '#8c5e3c'], // 森系纯绿 + 棕帽檐
      ['#63ace5', '#b8e1ff', '#f07b67'], // 天蓝 + 浅蓝拼色 + 珊瑚檐
      ['#f29e74', '#ffe0a3', '#5078a8'], // 蜜桃 + 奶油黄拼色 + 牛仔檐
      ['#a287de', '#d8c7ff', '#6b53a6'], // 香芋紫 + 浅紫拼色 + 深紫檐
      ['#f2c14e', '#f2c14e', '#3c7a57'], // 柠檬黄帽身 + 森林绿檐
      ['#f2859d', '#ffc8d6', '#e05a7a'], // 草莓双粉拼色
      ['#52b8a0', '#b7f0df', '#347d72'], // 薄荷双绿拼色
      ['#ee6546', '#fff8e9', '#309c98']  // 经典复古红白青
    ],
    straw: [
      ['#f6bd72', '#ad6642', '#fffdf1', '#ffbf28'], // 焦糖带 + 白雏菊
      ['#f2cc8f', '#d95b66', '#ff9db2', '#ffd466'], // 莓红带 + 粉花
      ['#ecc07d', '#456b96', '#fffdf4', '#ffd24c'], // 藏青带 + 白雏菊
      ['#f5d59c', '#578c68', '#ffd966', '#d97b34'], // 森林带 + 黄花
      ['#e8b674', '#e37b96', '#92c5fa', '#ffde6b'], // 粉带 + 勿忘我
      ['#f0c684', '#7a5843', '#ff9478', '#ffe07d']  // 咖啡带 + 珊瑚花
    ],
    glasses: [
      ['#49352d', '#edb85e'], ['#333139', '#b3becc'], ['#864b3d', '#ffc478'],
      ['#43515e', '#abd4db'], ['#af7436', '#ffe190'], ['#70465e', '#f4b3ad']
    ],
    crown: [['#ffcc05'], ['#ffdb74'], ['#e3efff'], ['#ffd4af']],
    headphones: [
      ['#ff9fb5', '#d35877', '#fff6e8'], // 草莓奶昔
      ['#7ec4f5', '#4285b8', '#ffe478'], // 晴空星光
      ['#78d4b4', '#3c967a', '#fffaf0'], // 薄荷汽水
      ['#bda4f7', '#7b5ec2', '#ffe585'], // 梦幻星紫
      ['#ffd066', '#d98c2b', '#fffdf5'], // 柠檬蜜糖
      ['#ff9980', '#cc5c47', '#fff5de'], // 珊瑚暖橘
      ['#fff6e8', '#b8855c', '#ffbf36']  // 奶油焦糖
    ]
  };

  function pickPalette(id, current = []) {
    const choices = (RANDOM_PALETTES[id] ?? ribbons)
      .filter(palette => palette.some((color, i) => color !== current[i]));
    const palette = choices[Math.floor(Math.random() * choices.length)] ?? current;
    return [...palette];
  }

  randomizePetBtn.title = (lockBreed ? '随机花色、配饰和性格' : '重新随机品种、花色、配饰和性格') +
    (traitBudget ? '与能力配点' : '');
  randomizePetBtn.onclick = () => {
    Object.assign(draft, randomPet(traitBudget, pointBudget, lockBreed ? getAnimal() : undefined, draft.outfit.coat));
    syncPetName();
    const animal = getAnimal();
    const nextOutfit = draft.outfit;
    // Let fabric accessories echo the same trim instead of rolling competing accents.
    const fabric = pickPalette('scarf');
    const randomizedIds = new Set();
    for (const slot of animal.slots) {
      const opts = slotFor(animal, slot).options;
      if (Math.random() < (opts.length === 1 ? 0.24 : 0.78)) {
        nextOutfit[slot] = opts[Math.floor(Math.random() * opts.length)];
      }
      for (const choice of opts) {
        const id = itemId(slot, choice);
        if (randomizedIds.has(id)) continue;
        randomizedIds.add(id);
        nextOutfit.colors[id] = !RANDOM_PALETTES[id] || id==='bow' ? [...fabric] : pickPalette(id);
      }
    }
    syncSlidersUI();
    buildBreedGrid();
    renderAccessorySlots();
    syncPreviewAnimal();
    sfx.playClick();
    sfx.playCall(animal.call, 0.6);
    setSettingsOpen(false);
  };

  function close(playSound = false) {
    setSettingsOpen(false);
    modal.hidden = true;
    cancelAnimationFrame(rafId);
    if (playSound) sfx.playPanelClose();
  }

  if (closeBtn) closeBtn.onclick = () => close(true);

  function currentProfile() {
    const username = (userInput.value || '').trim().slice(0, 16) || '铲屎官';
    const petName = (petInput.value || '').trim().slice(0, 16) || getAnimal().label;
    return {
      uuid: getOrCreatePlayerUuid(draft.uuid),
      username,
      petName,
      petNameIsDefault: draft.petNameIsDefault,
      animalId: draft.animalId,
      ...(traitBudget ? {pointBudget} : {}),
      personality: buildPersonality(draft.personality, draft.personality.label),
      outfit: readOutfit(getAnimal(), draft.outfit)
    };
  }

  submitBtn.onclick = () => {
    sfx.playConfirm();
    const finalProfile = currentProfile();
    saveProfile(finalProfile, profileKey);
    close(false);
    onComplete(finalProfile);
  };

  function open(existingProfile, {firstTime = false, saveTo = storageKey} = {}) {
    profileKey = saveTo;
    pointBudget = traitBudget?.savedBudget(existingProfile);
    const baseAnimal = animals.find(a => a.id === existingProfile?.animalId) || animals[0];
    draft = {
      uuid: getOrCreatePlayerUuid(existingProfile?.uuid),
      username: existingProfile?.username || '',
      petNameIsDefault: usesDefaultPetName(existingProfile, baseAnimal),
      animalId: baseAnimal.id,
      personality: readTraits(existingProfile?.personality ?? presetForAnimal(baseAnimal.id)),
      outfit: readOutfit(baseAnimal, existingProfile?.outfit || {neck: 'bell'})
    };
    titleEl.textContent = firstTime ? '正在创建宠物...' : '正在装扮宠物...';
    submitBtn.textContent = firstTime ? '进入游乐场' : '保存并返回';
    if (closeBtn) closeBtn.hidden = firstTime;
    userInput.value = draft.username;
    petInput.value = existingProfile?.petName || '';
    syncPetName();
    setSettingsOpen(false);
    syncSlidersUI();
    buildBreedGrid();
    renderAccessorySlots();
    modal.hidden = false;
    resizeStage();
    syncPreviewAnimal({resetPosition: true});
    // Start with a gentle wander shortly after opening so the pet comes alive right away
    previewScene.world.pointer = pickWanderTarget();
    startPreviewLoop();
  }

  return {open, close, currentProfile};
}
