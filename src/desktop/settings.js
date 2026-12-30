import {createJournal, historyForPet} from '../behavior/antics/journal.js';
import {buildBreedButtons, createOnboarding, createUuid, randomPet, saveProfile} from '../lan/onboarding.js';
import {animals} from '../animals/catalog.js';
import {createDecoration} from '../accessories/render.js';
import {DEG} from '../engine/math.js';
import {desktopTraits} from './traits.js';
import {profileKey, readDesktopProfile, readRoster, writeRoster} from './profile.js';

const {invoke} = window.__TAURI__.core;
const {listen} = window.__TAURI__.event;
const modal = document.getElementById('onboardModal');
const header = modal.querySelector('.catalog-topbar');
const preview = modal.querySelector('.stage-col');
const accessories = modal.querySelector('.decor-card');
const traits = modal.querySelector('.trait-card');
const nameField = modal.querySelector('.cat-name-bar');
const ownerField = header.querySelector('.owner-chip');
const title = header.querySelector('#onboardTitle');
const rosterControls = document.getElementById('desktopRoster').content.cloneNode(true);
const actions = rosterControls.querySelector('.desktop-studio-actions');
const settingsWrap = header.querySelector('.settings-wrap');
const settingsMenu = document.getElementById('onboardSettingsMenu');
const appearanceTools = document.createElement('div');
appearanceTools.className = 'desktop-preview-appearance';
const coatContainer = document.createElement('div');
coatContainer.className = 'desktop-preview-coat';
appearanceTools.append(coatContainer);

function moveAction(id, target, label, className = 'studio-action') {
  const button = document.getElementById(id);
  button.textContent = label;
  button.className = className;
  target.append(button);
}

function arrangeCard(card, id, label) {
  const ribbon = card.querySelector('.card-ribbon');
  const heading = document.createElement('h2');
  heading.textContent = card.getAttribute('aria-label');
  ribbon.replaceChildren(heading);
  if (id) moveAction(id, ribbon, label);
}

moveAction('randomizePetBtn', appearanceTools, '随机搭配');
moveAction('submitProfileBtn', actions, '保存并返回', 'teal-save-btn');
modal.querySelector('.pet-select-card').remove();
accessories.setAttribute('aria-label', '配饰');
arrangeCard(accessories, 'clearOutfitBtn', '卸下全部配饰');
traits.setAttribute('aria-label', '性格与能力');
arrangeCard(traits, 'resetTraitsBtn', '恢复默认');
settingsMenu.replaceChildren(document.getElementById('desktopGlobalSettings').content.cloneNode(true));
actions.append(settingsWrap);
const traitBalance = document.createElement('output');
traitBalance.id = 'desktopTraitBalance';
traitBalance.setAttribute('aria-live', 'polite');
traits.querySelector('.card-ribbon').insertBefore(traitBalance, document.getElementById('resetTraitsBtn'));
header.replaceChildren(rosterControls, ownerField, title);
preview.classList.add('studio-card');
const previewTools = document.getElementById('desktopPreviewTools').content.firstElementChild.cloneNode(true);
previewTools.prepend(nameField);
preview.prepend(previewTools);
preview.append(appearanceTools);
modal.querySelector('.catalog-footer').remove();
modal.classList.add('desktop-studio');

const shelf = document.getElementById('desktopPetShelf');
const globalSliders = [
  ['size', 'desktopPetSize'],
  ['anticPercent', 'anticPercent'],
  ['outlinePercent', 'outlinePercent']
].map(([key, id]) => ({
  key, input: document.getElementById(id), output: document.getElementById(id + 'Value')
}));
const add = document.getElementById('addDesktopPet');
const createDialog = document.getElementById('createDesktopPetDialog');
const breedGrid = document.getElementById('desktopBreedGrid');
const remove = document.getElementById('removeDesktopPet');
const removeDialog = document.getElementById('removePetDialog');
const petName = document.getElementById('inputPetName');
const drafts = new Map();
const removed = new Set();
const portraits = new Map();
let roster, selected;

const profileFor = id => drafts.get(id) ?? readDesktopProfile(id);
const animalFor = profile => animals.find(animal => animal.id === profile.animalId) ?? animals[0];

const studio = createOnboarding(async () => {
  for (const [id, profile] of drafts) {
    if (id !== selected) saveProfile(profile, profileKey(id));
  }
  drafts.clear();
  writeRoster(roster);
  for (const id of removed) localStorage.removeItem(profileKey(id));
  removed.clear();
  try {
    await window.terryPetStorage?.flush();
    await invoke('close_settings');
  } catch (error) {
    window.alert('无法保存桌宠配置。\n' + error);
    await open();
  }
}, undefined, {
  randomAccessoryColors: true,
  traitBudget: desktopTraits,
  lockBreed: true,
  coatContainer,
  useFullPreview: true,
  outlineScale: () => roster.outlinePercent / 100,
  onAppearanceChange(animal, decoration) {
    drawPortrait(portraits.get(selected), animal, decoration);
    updatePortraitName(portraits.get(selected), petName.value.trim() || animal.label);
  }
});

function drawPortrait(portrait, animal, decoration) {
  const ctx = portrait.canvas.getContext('2d');
  ctx.clearRect(0, 0, 96, 96);
  animal.draw(ctx, 48, animal.species === '青蛙' ? 69 : 79, animal.species === '猫' ? 0.94 : 1.03,
    animal.sample('sit', 0.24, 20 * DEG), false, decoration, 0, roster.outlinePercent / 100);
}

function updatePortraitName({name, button, enabled}, label) {
  name.textContent = label;
  button.title = label;
  button.setAttribute('aria-label', label + '，编辑配置');
  enabled.setAttribute('aria-label', '启用' + label);
}

const scroll = document.getElementById('desktopPetScroll');
function syncScroll() {
  const end = Math.max(0, shelf.scrollWidth - shelf.clientWidth);
  scroll.hidden = !end;
  scroll.max = end;
  scroll.value = shelf.scrollLeft;
}
scroll.oninput = () => { shelf.scrollLeft = Number(scroll.value); };
shelf.onscroll = () => { scroll.value = shelf.scrollLeft; };
shelf.addEventListener('wheel', event => {
  if (scroll.hidden || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  event.preventDefault();
  shelf.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : 1);
}, {passive:false});
new ResizeObserver(syncScroll).observe(shelf);

function renderShelf() {
  for (const {id} of roster.pets) {
    if (portraits.has(id)) continue;
    const item = document.createElement('div');
    item.className = 'desktop-pet-tile';
    const ring = document.createElement('div');
    ring.className = 'desktop-pet-ring';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'desktop-pet-avatar';
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    canvas.setAttribute('aria-hidden', 'true');
    button.append(canvas);
    button.onclick = () => {
      if (selected === id) return;
      drafts.set(selected, studio.currentProfile());
      showSelection(id);
    };

    const enabled = document.createElement('input');
    enabled.type = 'checkbox';
    enabled.className = 'desktop-pet-enable';
    enabled.onchange = () => {
      roster.enabled = enabled.checked ? [...roster.enabled, id] : roster.enabled.filter(active => active !== id);
      syncShelf();
    };
    const name = document.createElement('span');
    name.className = 'desktop-pet-name';
    name.setAttribute('aria-hidden', 'true');
    ring.append(button, enabled);
    item.append(ring, name);
    const portrait = {item, name, button, enabled, canvas};
    portraits.set(id, portrait);
    const profile = profileFor(id);
    const animal = animalFor(profile);
    updatePortraitName(portrait, profile.petName || animal.label);
    drawPortrait(portrait, animal, createDecoration(animal, profile.outfit));
    shelf.append(item);
  }
  syncScroll();
  remove.disabled = roster.pets.length <= 1;
  remove.title = remove.disabled ? '至少保留一只宠物' : '移除当前宠物';
}

function syncShelf() {
  const activeIds = new Set(roster.enabled);
  for (const [id, {button, enabled}] of portraits) {
    button.setAttribute('aria-pressed', String(id === selected));
    enabled.checked = activeIds.has(id);
    enabled.disabled = enabled.checked && roster.enabled.length === 1;
    enabled.title = enabled.disabled ? '至少保留一只启用的桌宠' : '启用桌宠';
  }
}

function showSelection(id) {
  selected = id;
  syncShelf();
  studio.open(profileFor(id), {saveTo: profileKey(id)});
  portraits.get(id).item.scrollIntoView({block:'nearest',inline:'nearest'});
  syncScroll();
}

async function open() {
  const slot = await invoke('settings_target');
  if (!modal.hidden) {
    const id = roster.enabled[slot];
    if (id && selected !== id) {
      drafts.set(selected, studio.currentProfile());
      showSelection(id);
    }
    return;
  }
  roster = readRoster();
  shelf.replaceChildren();
  portraits.clear();
  for (const {key, input, output} of globalSliders) {
    input.value = roster[key];
    output.value = roster[key] + '%';
  }
  renderShelf();
  showSelection(roster.enabled[slot] || roster.pets[0].id);
}

petName.addEventListener('input', () => {
  const portrait = portraits.get(selected);
  updatePortraitName(portrait, studio.currentProfile().petName);
});
add.onclick = () => {
  if (!breedGrid.childElementCount) buildBreedButtons(breedGrid, createDesktopPet);
  createDialog.showModal();
};

function createDesktopPet(animal) {
  if (!createDialog.open) return;
  createDialog.close();
  drafts.set(selected, studio.currentProfile());
  const id = createUuid();
  const profile=randomPet(desktopTraits,desktopTraits.budget,animal);
  // Start a chosen breed in its recognizable colours. The roll is still recoverable.
  delete profile.outfit.coat;
  drafts.set(id, {...profile, username: '铲屎官', petName: ''});
  roster.pets.push({id});
  roster.enabled.push(id);
  renderShelf();
  showSelection(id);
  portraits.get(id).button.focus();
}
document.getElementById('showHistory').onclick = () => {
  const history = createJournal({storage:localStorage}).snapshot();
  const rows = historyForPet(history, selected);
  const name = petName.value.trim() || animalFor(profileFor(selected)).label;
  document.getElementById('historySummary').textContent = rows.length ?
    name + ' 已经历 ' + rows.length + ' 种趣事，共 ' + rows.reduce((sum,row) => sum + row.count,0) + ' 次' :
    name + ' 还没有趣事记录。和球或同伴玩耍时，偶尔会有意外惊喜。';
  const list = document.getElementById('historyRows');
  list.replaceChildren();
  for (const row of rows) {
    const item = document.createElement('li');
    const count = document.createElement('strong');
    const detail = document.createElement('small');
    count.textContent = row.count + ' 次';
    const names = row.partners.map(p => roster.pets.some(pet => pet.id === p.id) ?
      profileFor(p.id).petName || p.species : p.species);
    detail.textContent = '最近一次 · ' + new Date(row.lastAt).toLocaleString('zh-CN',{dateStyle:'short', timeStyle:'short'}) +
      (names.length ? ' · 和' + names.join('、') + '一起' : '');
    item.append(row.name,count,detail);
    list.append(item);
  }
  document.getElementById('historyDialog').showModal();
};
remove.onclick = () => {
  const name = petName.value.trim() || animalFor(profileFor(selected)).label;
  document.getElementById('removePetMessage').textContent = '要移除「' + name + '」吗？保存并返回后，这只宠物的配置将被删除。';
  removeDialog.returnValue = '';
  removeDialog.showModal();
};
removeDialog.addEventListener('close', () => {
  if (removeDialog.returnValue !== 'remove' || roster.pets.length <= 1) return;
  const index = roster.pets.findIndex(pet => pet.id === selected);
  roster.pets.splice(index, 1);
  roster.enabled = roster.enabled.filter(id => id !== selected);
  portraits.get(selected).item.remove();
  portraits.delete(selected);
  removed.add(selected);
  drafts.delete(selected);
  const next = roster.pets[Math.min(index, roster.pets.length - 1)].id;
  if (!roster.enabled.length) roster.enabled.push(next);
  renderShelf();
  showSelection(next);
  portraits.get(next).button.focus();
});
for (const {key, input, output} of globalSliders) {
  input.oninput = () => {
    roster[key] = Number(input.value);
    output.value = roster[key] + '%';
  };
}
document.getElementById('outlinePercent').onchange = () => {
  for (const [id, portrait] of portraits) {
    const profile = id === selected ? studio.currentProfile() : profileFor(id);
    const animal = animalFor(profile);
    drawPortrait(portrait, animal, createDecoration(animal, profile.outfit));
  }
};

listen('desk-settings-open', open).then(async () => {
  if (await invoke('settings_visible')) await open();
}).catch(console.error);
