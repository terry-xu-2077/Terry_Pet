import {animals} from '../animals/catalog.js';
import {personalities} from '../animals/cat/personality.js';
import {items, slots, itemId, labelFor, readOutfit} from '../accessories/catalog.js';
import {createDecoration} from '../accessories/render.js';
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
    ballDecay: mix(0.18, 0.045, ballDrive),
    ballThreshold: mix(0.40, 0.14, ballDrive),
    idleMin: mix(2.2, 6.2, lazy),
    idleMax: mix(4.8, 10.5, lazy)
  };
}

export function presetForAnimal(animalId) {
  const p = personalities[animalId];
  if (p) return {...p};
  return buildPersonality({talkative: 0.62, playful: 0.68, lazy: 0.38, ballDrive: 0.65}, '鸭鸭性格');
}

export function loadSavedProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.username || !data.petName) return null;
    const animal = animals.find(a => a.id === data.animalId) || animals[0];
    const uuid = getOrCreatePlayerUuid(data.uuid);
    const loaded = {
      uuid,
      username: String(data.username).slice(0, 16),
      petName: String(data.petName).slice(0, 16),
      animalId: animal.id,
      personality: buildPersonality(data.personality || presetForAnimal(animal.id)),
      outfit: readOutfit(animal, data.outfit)
    };
    if (!data.uuid) saveProfile(loaded);
    return loaded;
  } catch {
    return null;
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {}
}

export function createOnboarding(onComplete) {
  const modal = document.getElementById('onboardModal');
  const titleEl = document.getElementById('onboardTitle');
  const closeBtn = document.getElementById('onboardClose');
  const tabAccBtn = document.getElementById('tabAccBtn');
  const tabTraitBtn = document.getElementById('tabTraitBtn');
  const panelAcc = document.getElementById('panelAccessories');
  const panelTraits = document.getElementById('panelTraits');
  const ribbonTitle = document.getElementById('cardRibbonTitle');
  const breedTraitLabel = document.getElementById('breedTraitLabel');
  const userInput = document.getElementById('inputUsername');
  const petInput = document.getElementById('inputPetName');
  const breedGrid = document.getElementById('breedGrid');
  const slotTabs = document.getElementById('slotTabs');
  const accessoryHost = document.getElementById('accessoryPicker');
  const colorHost = document.getElementById('accessoryColors');
  const resetTraitBtn = document.getElementById('resetTraitsBtn');
  const submitBtn = document.getElementById('submitProfileBtn');
  const previewCanvas = document.getElementById('previewCanvas');
  const pCtx = previewCanvas.getContext('2d');

  const sliderEls = {
    talkative: document.getElementById('sliderTalkative'),
    playful: document.getElementById('sliderPlayful'),
    lazy: document.getElementById('sliderLazy'),
    ballDrive: document.getElementById('sliderBallDrive')
  };
  const valEls = {
    talkative: document.getElementById('valTalkative'),
    playful: document.getElementById('valPlayful'),
    lazy: document.getElementById('valLazy'),
    ballDrive: document.getElementById('valBallDrive')
  };

  let draft = null;
  let activeCardTab = 'acc'; // 'acc' | 'traits'
  let activeSlot = 'neck';
  let previewYaw = 28 * DEG;
  let rafId = 0;

  function getAnimal() {
    return animals.find(a => a.id === draft.animalId) || animals[0];
  }

  function setCardTab(tab) {
    activeCardTab = tab;
    tabAccBtn.classList.toggle('active', tab === 'acc');
    tabTraitBtn.classList.toggle('active', tab === 'traits');
    panelAcc.hidden = tab !== 'acc';
    panelTraits.hidden = tab !== 'traits';
    ribbonTitle.textContent = tab === 'acc' ? '配饰装扮' : '性格设置';
  }
  tabAccBtn.onclick = () => setCardTab('acc');
  tabTraitBtn.onclick = () => setCardTab('traits');

  function renderPreview() {
    if (modal.hidden || !draft) return;
    const animal = getAnimal();
    const w = previewCanvas.width, h = previewCanvas.height;
    pCtx.clearRect(0, 0, w, h);
    pCtx.save();
    pCtx.scale(2, 2);
    const layer = createDecoration(animal, draft.outfit);
    const clip = animal.species === '猫' ? 'sit' : 'idle';
    const pose = animal.sample(clip, 0.5, previewYaw);
    animal.draw(pCtx, w / 4, h / 4 + 44, 1.48, pose, false, layer);
    pCtx.restore();
  }

  function startPreviewSpin() {
    cancelAnimationFrame(rafId);
    const tick = now => {
      if (modal.hidden) return;
      previewYaw = 24 * DEG + Math.sin(now * 0.0011) * 24 * DEG;
      renderPreview();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function syncSlidersUI() {
    for (const key of Object.keys(sliderEls)) {
      const pct = Math.round((draft.personality[key] ?? 0.5) * 100);
      sliderEls[key].value = String(pct);
      valEls[key].textContent = pct + '%';
    }
    breedTraitLabel.textContent = `${getAnimal().label} · ${draft.personality.label || '自定义性格'}`;
  }

  // Build left circular portrait rail once, then just toggle active class
  function buildBreedRail() {
    if (breedGrid.children.length === animals.length) {
      for (const btn of breedGrid.children) {
        btn.classList.toggle('active', btn.dataset.id === draft.animalId);
      }
      return;
    }
    breedGrid.replaceChildren();
    for (const a of animals) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'breed-avatar' + (a.id === draft.animalId ? ' active' : '');
      btn.dataset.id = a.id;
      btn.title = a.label;
      const cv = document.createElement('canvas');
      cv.width = 132; cv.height = 132;
      const tc = cv.getContext('2d');
      tc.scale(2, 2);
      const p = a.sample(a.species === '猫' ? 'sit' : 'idle', 0.5, 22 * DEG);
      a.draw(tc, 33, 52, 0.68, p, false, null);
      btn.append(cv);
      btn.onclick = () => {
        draft.animalId = a.id;
        draft.outfit = readOutfit(a, draft.outfit);
        if (!a.slots.includes(activeSlot)) activeSlot = a.slots[0];
        draft.personality = presetForAnimal(a.id);
        syncSlidersUI();
        buildBreedRail();
        renderAccessories();
        renderPreview();
      };
      breedGrid.append(btn);
    }
  }

  function renderColors() {
    colorHost.replaceChildren();
    const animal = getAnimal();
    const equippedIds = [];
    for (const slot of animal.slots) {
      const choice = draft.outfit[slot];
      if (!choice) continue;
      const id = itemId(slot, choice);
      if (!equippedIds.includes(id)) equippedIds.push(id);
    }
    if (!equippedIds.length) {
      const hint = document.createElement('span');
      hint.className = 'muted-hint';
      hint.textContent = '选择配饰后可自定义颜色';
      colorHost.append(hint);
      return;
    }
    for (const id of equippedIds) {
      const spec = items[id];
      const group = document.createElement('div');
      group.className = 'color-group';
      const lbl = document.createElement('span');
      lbl.className = 'color-group-title';
      lbl.textContent = spec.label;
      group.append(lbl);
      spec.fields.forEach((fieldName, idx) => {
        const wrap = document.createElement('label');
        wrap.className = 'color-swatch';
        const inp = document.createElement('input');
        inp.type = 'color';
        inp.value = draft.outfit.colors[id][idx];
        inp.oninput = () => {
          draft.outfit.colors[id][idx] = inp.value;
          renderPreview();
          renderAccessories();
        };
        wrap.append(inp, document.createTextNode(fieldName));
        group.append(wrap);
      });
      colorHost.append(group);
    }
  }

  function renderAccessories() {
    const animal = getAnimal();
    if (!animal.slots.includes(activeSlot)) activeSlot = animal.slots[0];

    slotTabs.replaceChildren();
    for (const slot of animal.slots) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-tab' + (slot === activeSlot ? ' active' : '');
      btn.textContent = slots[slot].label;
      btn.onclick = () => {
        activeSlot = slot;
        renderAccessories();
      };
      slotTabs.append(btn);
    }

    accessoryHost.replaceChildren();

    // "None" tile
    const noneTile = document.createElement('button');
    noneTile.type = 'button';
    noneTile.className = 'acc-tile' + (!draft.outfit[activeSlot] ? ' active' : '');
    noneTile.innerHTML = '<div class="acc-none-icon">∅</div><span class="acc-tile-label">无配饰</span>';
    noneTile.onclick = () => {
      delete draft.outfit[activeSlot];
      renderAccessories();
      renderPreview();
    };
    accessoryHost.append(noneTile);

    // Visual preview tiles for each choice in this slot
    for (const choice of slots[activeSlot].options) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'acc-tile' + (draft.outfit[activeSlot] === choice ? ' active' : '');
      const cv = document.createElement('canvas');
      cv.width = 136; cv.height = 116;
      const tc = cv.getContext('2d');
      tc.scale(2, 2);
      const tempOutfit = {...draft.outfit, [activeSlot]: choice};
      const layer = createDecoration(animal, tempOutfit);
      const pose = animal.sample(animal.species === '猫' ? 'sit' : 'idle', 0.5, 24 * DEG);
      animal.draw(tc, 34, 52, 0.56, pose, false, layer);

      const lbl = document.createElement('span');
      lbl.className = 'acc-tile-label';
      lbl.textContent = labelFor(activeSlot, choice);
      tile.append(cv, lbl);
      tile.onclick = () => {
        draft.outfit[activeSlot] = choice;
        renderAccessories();
        renderPreview();
      };
      accessoryHost.append(tile);
    }
    renderColors();
  }

  for (const [key, input] of Object.entries(sliderEls)) {
    input.oninput = () => {
      const v = Number(input.value) / 100;
      valEls[key].textContent = input.value + '%';
      draft.personality = buildPersonality({...draft.personality, [key]: v}, '自定义性格');
      breedTraitLabel.textContent = `${getAnimal().label} · 自定义性格`;
    };
  }

  resetTraitBtn.onclick = () => {
    draft.personality = presetForAnimal(draft.animalId);
    syncSlidersUI();
  };

  function close() {
    modal.hidden = true;
    cancelAnimationFrame(rafId);
  }

  closeBtn.onclick = close;

  submitBtn.onclick = () => {
    const username = (userInput.value || '').trim().slice(0, 16) || '铲屎官';
    const petName = (petInput.value || '').trim().slice(0, 16) || getAnimal().label;
    const finalProfile = {
      uuid: getOrCreatePlayerUuid(draft.uuid),
      username,
      petName,
      animalId: draft.animalId,
      personality: buildPersonality(draft.personality, draft.personality.label),
      outfit: readOutfit(getAnimal(), draft.outfit)
    };
    saveProfile(finalProfile);
    close();
    onComplete(finalProfile);
  };

  function open(existingProfile, {firstTime = false} = {}) {
    const baseAnimal = animals.find(a => a.id === existingProfile?.animalId) || animals[0];
    draft = {
      uuid: getOrCreatePlayerUuid(existingProfile?.uuid),
      username: existingProfile?.username || '',
      petName: existingProfile?.petName || '',
      animalId: baseAnimal.id,
      personality: existingProfile?.personality ? {...existingProfile.personality} : presetForAnimal(baseAnimal.id),
      outfit: readOutfit(baseAnimal, existingProfile?.outfit || {neck: 'bell'})
    };
    titleEl.textContent = firstTime ? '宠物图鉴 · 创建宠物' : '宠物图鉴';
    submitBtn.textContent = firstTime ? '进入游乐场' : '保存';
    closeBtn.hidden = firstTime;
    userInput.value = draft.username;
    petInput.value = draft.petName;
    activeSlot = baseAnimal.slots[0];
    setCardTab('acc');
    syncSlidersUI();
    buildBreedRail();
    renderAccessories();
    modal.hidden = false;
    startPreviewSpin();
  }

  return {open, close};
}
