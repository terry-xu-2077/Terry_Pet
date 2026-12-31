import {presetFit, updateSavedFits} from '../accessories/fit-presets.js';
import {el} from '../app/dom.js';
import {FIELDS, copyText} from '../app/fit-tuner.js';
import {labelFor, readOutfit, slotFor} from '../accessories/catalog.js';
import {createDecoration} from '../accessories/render.js';

const storageKey = 'TerryPet.lab.fit.v1';

// Same keys and local transforms as createDecoration. Do not serialize preview state.
export function setFit(changes, id, key, field, value, baseline) {
  const items = changes[id] ??= {};
  const fit = items[key] ??= {};
  if (value === baseline) delete fit[field];
  else fit[field] = value;
  if (!Object.keys(fit).length) delete items[key];
  if (!Object.keys(items).length) delete changes[id];
}

function restore(animals) {
  const changes = {};
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (!saved) return changes;
    for (const pet of animals) for (const slot of pet.slots) {
      for (const choice of slotFor(pet,slot).options) {
        const key = slot+':'+choice, fit = saved[pet.id]?.[key];
        if (!fit) continue;
        for (const [field,,min,max,,def] of FIELDS) {
          const v = fit[field];
          if (Number.isFinite(v) && v>=min && v<=max) setFit(changes,pet.id,key,field,v,presetFit(pet.id,key)?.[field] ?? def);
        }
      }
    }
  } catch { /* Local files may have storage disabled. */ }
  return changes;
}

export function createFitPanel(animals, draw) {
  let changes = restore(animals);
  const outfits = new Map(), active = new Map();
  let pet, outfit, key, layer, feedback;
  const rows = [];
  const copy = el('fitCopy'), output = el('fitJSON');
  const applyActions = el('fitApplyActions'), applyStatus = el('fitApplyStatus');
  const applyCurrent = el('fitApplyCurrent'), applyCategory = el('fitApplyCategory');
  const applyAll = el('fitApplyAll');
  let canApply = false, applying = false;
  if (location.protocol === 'http:' && location.hostname === '127.0.0.1') {
    fetch('/api/accessory-fits').then(response => {
      canApply = response.ok && response.headers.get('X-TerryPet-Debug') === '1';
      applyActions.hidden = !canApply;
      applyAll.hidden = !canApply;
      syncApplyButtons();
    }).catch(() => {});
  }

  function syncApplyButtons() {
    const hasCurrent = Boolean(changes[pet?.id]?.[key]);
    applyCurrent.disabled = applyCategory.disabled = applying || !hasCurrent;
    applyAll.disabled = applying || !Object.keys(changes).length;
  }

  function update() {
    layer = createDecoration(pet,outfit,changes[pet.id]);
    const edits = Object.values(changes).flatMap(items=>Object.values(items));
    const count = edits.reduce((sum,f)=>sum+Object.keys(f).length,0);
    el('fitCount').textContent = edits.length+' 件 · '+count+' 项改动';
    output.value = JSON.stringify(changes,null,2);
    el('fitReset').disabled = !changes[pet.id]?.[key];
    copy.disabled = el('fitClear').disabled = !count;
    syncApplyButtons();
    copy.textContent = '复制全部改动';
    clearTimeout(feedback);
    try {
      if (count) sessionStorage.setItem(storageKey,output.value);
      else sessionStorage.removeItem(storageKey);
    } catch { /* Retain edits in memory if storage is disabled. */ }
    draw();
  }

  function sync() {
    const slot = active.get(pet.id);
    key = slot && slot+':'+outfit[slot];
    for (const node of el('fitSlots').children) {
      node.classList.toggle('selected',node.dataset.slot===slot);
    }
    el('fitTarget').textContent = key ? '微调 · '+labelFor(slot,outfit[slot]) : '选择饰品开始调试';
    for (const {field,slider,number,def,row} of rows) {
      const baseline = presetFit(pet.id,key)?.[field] ?? def;
      const value = changes[pet.id]?.[key]?.[field] ?? baseline;
      slider.value = number.value = value;
      slider.disabled = number.disabled = !key;
      row.classList.toggle('changed',value!==baseline);
    }
    update();
  }

  function select(entry) {
    pet = entry;
    if (!outfits.has(pet.id)) {
      const worn = readOutfit(pet);
      for (const item of Object.keys(changes[pet.id] ?? {})) {
        const [slot,choice] = item.split(':');
        worn[slot] = choice;
        active.set(pet.id,slot);
      }
      outfits.set(pet.id,worn);
    }
    outfit = outfits.get(pet.id);
    el('fitSlots').replaceChildren(...pet.slots.map(slot=>{
      const {label,options} = slotFor(pet,slot);
      const wrap = document.createElement('label');
      wrap.dataset.slot = slot;
      const sel = document.createElement('select');
      sel.append(new Option('未佩戴',''),...options.map(id=>new Option(labelFor(slot,id),id)));
      sel.value = outfit[slot] ?? '';
      sel.onfocus = () => {
        if (sel.value && active.get(pet.id)!==slot) {
          active.set(pet.id,slot);
          sync();
        }
      };
      sel.onchange = () => {
        outfit[slot] = sel.value;
        active.set(pet.id,sel.value ? slot : pet.slots.find(s=>outfit[s]));
        sync();
      };
      wrap.append(label,sel);
      return wrap;
    }));
    sync();
  }

  const title = document.createElement('h4');
  title.id = 'fitTarget';
  el('fitFields').append(title);
  for (const [field,label,min,max,step,def] of FIELDS) {
    const row = document.createElement('div');
    const slider = document.createElement('input'), number = document.createElement('input');
    slider.type = 'range';
    number.type = 'number';
    for (const input of [slider,number]) {
      Object.assign(input,{min,max,step});
      input.setAttribute('aria-label',label+(input===number?'数值':''));
      input.dataset.field = field;
    }
    const commit = () => {
      if (!key) return;
      const value = slider.valueAsNumber;
      const baseline = presetFit(pet.id,key)?.[field] ?? def;
      setFit(changes,pet.id,key,field,value,baseline);
      number.value = value;
      row.classList.toggle('changed',value!==baseline);
      update();
    };
    slider.oninput = commit;
    number.onchange = () => {
      if (number.value !== '') slider.value = number.value;
      commit();
    };
    row.append(label.split(' ')[0]+(field.startsWith('scale')?' ×':step===1?' °':''),slider,number);
    rows.push({field,slider,number,def,row});
    el('fitFields').append(row);
  }
  el('fitReset').onclick = () => {
    delete changes[pet.id][key];
    if (!Object.keys(changes[pet.id]).length) delete changes[pet.id];
    sync();
  };
  el('fitClear').onclick = () => {
    if (!confirm('还原所有宠物的饰品调整？')) return;
    changes = {};
    sync();
  };
  copy.onclick = async () => {
    const text = output.value;
    const ok = await copyText(text);
    if (output.value !== text) return;
    if (!ok) {
      output.parentElement.open = true;
      output.select();
    }
    copy.textContent = ok ? '已复制全部改动 ✓' : '已选中 JSON，请手动复制';
    clearTimeout(feedback);
    feedback = setTimeout(()=>{ copy.textContent = '复制全部改动'; },1800);
  };
  applyCurrent.onclick = () => {
    const current = changes[pet.id]?.[key];
    if (current) save({[pet.id]: {[key]: current}});
  };
  applyCategory.onclick = () => {
    const current = changes[pet.id]?.[key];
    if (!current) return;
    const slot = active.get(pet.id);
    const choices = slotFor(pet, slot).options.filter(choice =>
      pet.id !== 'dino' || slot !== 'neck' || ((choice === 'jersey') === (outfit[slot] === 'jersey'))
    );
    save({[pet.id]: Object.fromEntries(choices.map(choice => [slot+':'+choice, current]))});
  };
  applyAll.onclick = () => save(changes);

  async function save(fits) {
    if (!canApply || applying || !Object.keys(fits).length) return;
    const body = JSON.stringify(fits);
    const submitted = JSON.parse(body);
    applying = true;
    syncApplyButtons();
    applyStatus.value = '正在保存并重新构建…';
    try {
      const response = await fetch('/api/accessory-fits', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      for (const [id, items] of Object.entries(submitted)) {
        for (const [item, fit] of Object.entries(items)) {
          for (const [field, value] of Object.entries(fit)) {
            if (changes[id]?.[item]?.[field] === value) setFit(changes,id,item,field,value,value);
          }
        }
      }
      updateSavedFits(result.fits);
      sync();
      const count = Object.values(submitted).reduce((total, items) => total + Object.keys(items).length, 0);
      applyStatus.value = '已应用 '+count+' 件配饰。';
    } catch (error) {
      applyStatus.value = '应用失败。' + error.message;
    } finally {
      applying = false;
      syncApplyButtons();
    }
  }
  return {select,get layer(){return layer;}};
}
