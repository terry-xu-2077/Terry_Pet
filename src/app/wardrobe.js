import {coatControls} from './coat-controls.js';
import {createFitTuner} from './fit-tuner.js';
import {el} from './dom.js';
import {icon} from './accessory-icons.js';
import {items, slotFor, itemId, labelFor, readOutfit} from '../accessories/catalog.js';
import {createDecoration} from '../accessories/render.js';

const key = pet => 'TerryPet.outfit.v1.' + pet.id;
function load(pet) {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key(pet))); } catch { /* Offline storage can be unavailable. */ }
  return readOutfit(pet, saved);
}

export function createWardrobe(animals, current, refresh) {
  const trigger = el('dressBtn'), panel = el('wardrobe'), list = el('dressSlots');
  const outfits = new Map(animals.map(pet => [pet, load(pet)]));
  const fitsByPet = new Map(animals.map(pet => [pet, {}]));
  const layers = new Map(animals.map(pet => [pet, createDecoration(pet, outfits.get(pet), fitsByPet.get(pet))]));
  const layerFor = pet => layers.get(pet);
  let angle = 0;
  let previewClip = '';

  function preview() {
    const pet = current(), canvas = el('outfitPreview');
    const c = canvas.getContext('2d');
    c.clearRect(0, 0, canvas.width, canvas.height);
    const clip = previewClip && pet.clips[previewClip] ? previewClip : (pet.species === '猫' ? 'sit' : 'idle');
    const phase = (clip === 'walk' || clip === 'run') ? 0.35 : 0;
    const pose = pet.sample(clip, phase, angle);
    pet.draw(c, 200, 220, 2.68, pose, false, layerFor(pet));
    el('undress').disabled = !pet.slots.some(slot => outfits.get(pet)[slot]);
  }

  const tuner = createFitTuner({
    current,
    getOutfit: () => outfits.get(current()),
    getFits: () => fitsByPet.get(current()),
    getAngle: () => angle,
    setAngle: a => { angle = a; preview(); },
    getClip: () => previewClip,
    setClip: c => { previewClip = c; preview(); },
    onUpdate: committed => sync(committed)
  });
  list.before(tuner.node);

  function sync(committed = true) {
    const pet = current(), outfit = outfits.get(pet);
    layers.set(pet, createDecoration(pet, outfit, fitsByPet.get(pet)));
    if (committed) {
      try { localStorage.setItem(key(pet), JSON.stringify(outfit)); } catch { /* Keep this session editable. */ }
    }
    preview();
    tuner.sync();
    refresh(committed);
  }

  function drawOptions(section, slot) {
    const pet = current(), outfit = outfits.get(pet);
    for (const button of section.querySelectorAll('[data-choice]')) {
      const choice = button.dataset.choice;
      button.setAttribute('aria-pressed', outfit[slot] === choice);
      if (slot === 'ears') {
        const canvas = button.querySelector('canvas'), c = canvas.getContext('2d');
        c.clearRect(0, 0, canvas.width, canvas.height);
        const layer = createDecoration(pet, {...outfit, ears: choice, neck: null});
        pet.draw(c, 68, 148, 1.92, pet.sample('sit', 0), false, layer);
      } else {
        outfit.colors[choice].forEach((hex, i) => button.style.setProperty('--c' + i, hex));
      }
    }
  }

  function renderSlot(section, slot) {
    const outfit = outfits.get(current()), selected = outfit[slot];
    drawOptions(section, slot);
    const palette = section.querySelector('.swatches');
    palette.replaceChildren();
    const remove = section.querySelector('.remove-piece');
    remove.hidden = !selected;
    remove.onclick = () => {
      delete outfit[slot];
      renderSlot(section, slot);
      sync();
    };
    if (!selected) return;
    const id = itemId(slot, selected);
    items[id].fields.forEach((title, i) => {
      const label = document.createElement('label'), input = document.createElement('input');
      input.type = 'color';
      input.value = outfit.colors[id][i];
      input.setAttribute('aria-label', items[id].label + ' · ' + title);
      input.oninput = () => {
        outfit.colors[id][i] = input.value;
        drawOptions(section, slot);
        sync(false);
      };
      input.onchange = () => {
        outfit.colors[id][i] = input.value;
        drawOptions(section, slot);
        sync();
      };
      label.append(input, title);
      palette.append(label);
    });
    const reset = document.createElement('button');
    reset.textContent = '还原';
    reset.title = '还原' + items[id].label + '配色';
    reset.onclick = () => {
      outfit.colors[id] = [...items[id].colors];
      renderSlot(section, slot);
      sync();
    };
    palette.append(reset);
  }

  function fillPanel() {
    const pet = current(), outfit = outfits.get(pet);
    list.replaceChildren(coatControls(pet, outfit, committed => {
      const ears = list.querySelector('[data-slot="ears"]');
      if (ears) drawOptions(ears, 'ears');
      sync(committed);
    }));
    for (const slot of pet.slots) {
      const {label, options} = slotFor(pet, slot);
      const section = document.createElement('section');
      section.dataset.slot = slot;
      section.innerHTML = '<h3>' + label + '<button class="remove-piece">摘下</button></h3>' +
        '<div class="accessory-options"></div><div class="swatches"></div>';
      const optionsRow = section.querySelector('.accessory-options');
      if (options.length === 4) optionsRow.classList.add('four-options');
      for (const choice of options) {
        const button = document.createElement('button');
        button.dataset.choice = choice;
        button.innerHTML = slot === 'ears' ? '<canvas width="136" height="84" aria-hidden="true"></canvas>' : icon(choice);
        button.append(labelFor(slot, choice));
        button.onclick = () => {
          if (outfit[slot] === choice) delete outfit[slot];
          else outfit[slot] = choice;
          renderSlot(section, slot);
          sync();
        };
        optionsRow.append(button);
      }
      list.append(section);
      renderSlot(section, slot);
    }
  }

  function toggle(open) {
    panel.hidden = !open;
    trigger.setAttribute('aria-expanded', open);
    if (!open) return;
    angle = 0;
    previewClip = '';
    fillPanel();
    preview();
    tuner.sync();
    panel.scrollTop = 0;
  }

  el('turnLeft').onclick = () => { angle -= Math.PI / 4; preview(); tuner.sync(); };
  el('turnRight').onclick = () => { angle += Math.PI / 4; preview(); tuner.sync(); };
  el('undress').onclick = () => {
    const pet = current(), outfit = outfits.get(pet);
    for (const slot of pet.slots) delete outfit[slot];
    fillPanel();
    sync();
  };
  trigger.onclick = () => toggle(panel.hidden);
  el('dressClose').onclick = () => { toggle(false); trigger.focus(); };
  document.addEventListener('pointerdown', e => {
    if (!panel.hidden && el('studio')?.hidden && !e.target.closest('#wardrobe,#dressBtn')) toggle(false);
  });
  document.addEventListener('keydown', e => {
    if (!panel.hidden && e.key === 'Escape') el('dressClose').click();
  });
  return {layerFor};
}
