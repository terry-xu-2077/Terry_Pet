import {presetFit} from '../accessories/fit-presets.js';
import {labelFor, slotFor} from '../accessories/catalog.js';

export const FIELDS = [
  ['x', '左右 X', -40, 40, 0.2, 0, v => v.toFixed(1)],
  ['y', '上下 Y', -40, 40, 0.2, 0, v => v.toFixed(1)],
  ['z', '前后 Z', -40, 40, 0.2, 0, v => v.toFixed(1)],
  ['pitch', '俯仰 Pitch', -45, 45, 1, 0, v => v + '°'],
  ['yaw', '偏航 Yaw', -45, 45, 1, 0, v => v + '°'],
  ['roll', '侧倾 Roll', -45, 45, 1, 0, v => v + '°'],
  ['scale', '缩放 Scale', 0.6, 3, 0.02, 1, v => v.toFixed(2) + '×'],
  ['scaleX', 'X比例 ScaleX', 0.4, 3, 0.02, 1, v => v.toFixed(2) + '×'],
  ['scaleY', 'Y比例 ScaleY', 0.4, 3, 0.02, 1, v => v.toFixed(2) + '×'],
  ['scaleZ', 'Z比例 ScaleZ', 0.4, 3, 0.02, 1, v => v.toFixed(2) + '×']
];

function roundFit(f) {
  return {
    x: Number((f.x || 0).toFixed(2)),
    y: Number((f.y || 0).toFixed(2)),
    z: Number((f.z || 0).toFixed(2)),
    pitch: Math.round(f.pitch || 0),
    yaw: Math.round(f.yaw || 0),
    roll: Math.round(f.roll || 0),
    scale: Number((f.scale ?? 1).toFixed(2)),
    scaleX: Number((f.scaleX ?? 1).toFixed(2)),
    scaleY: Number((f.scaleY ?? 1).toFixed(2)),
    scaleZ: Number((f.scaleZ ?? 1).toFixed(2))
  };
}

export async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* Fall back for file:// pages */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  (document.querySelector('dialog[open]') ?? document.body).append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

export function createFitTuner({current, getOutfit, getFits, getAngle, setAngle, getClip, setClip, onUpdate}) {
  const details = document.createElement('details');
  details.className = 'fit-tuner';
  details.innerHTML =
    '<summary>饰品位置与角度微调</summary>' +
    '<div class="fit-body">' +
      '<div class="fit-row">' +
        '<label>调校饰品<select class="fit-target"></select></label>' +
        '<label>预览动作<select class="fit-clip"></select></label>' +
      '</div>' +
      '<label class="fit-slider fit-angle"><span>预览角度 <output>0°</output></span>' +
        '<input type="range" min="-180" max="180" step="1" value="0">' +
      '</label>' +
      '<div class="fit-sliders"></div>' +
      '<p class="fit-empty" hidden>请先在下方佩戴饰品后再微调位置与角度。</p>' +
      '<div class="fit-actions">' +
        '<button type="button" class="fit-reset">还原当前</button>' +
        '<button type="button" class="fit-copy">一键复制参数</button>' +
      '</div>' +
      '<textarea class="fit-out" readonly rows="4" aria-label="饰品适配参数"></textarea>' +
    '</div>';

  const targetSel = details.querySelector('.fit-target');
  const clipSel = details.querySelector('.fit-clip');
  const angleInput = details.querySelector('.fit-angle input');
  const angleOut = details.querySelector('.fit-angle output');
  const slidersBox = details.querySelector('.fit-sliders');
  const emptyHint = details.querySelector('.fit-empty');
  const resetBtn = details.querySelector('.fit-reset');
  const copyBtn = details.querySelector('.fit-copy');
  const outArea = details.querySelector('.fit-out');

  const controls = new Map();
  for (const [key, label, min, max, step, def, fmt] of FIELDS) {
    const wrap = document.createElement('label');
    wrap.className = 'fit-slider';
    wrap.innerHTML = `<span>${label} <output>${fmt(def)}</output></span>` +
      `<input type="range" min="${min}" max="${max}" step="${step}" value="${def}">`;
    const input = wrap.querySelector('input');
    const output = wrap.querySelector('output');
    input.oninput = () => {
      const k = targetSel.value;
      if (!k) return;
      const fits = getFits();
      const f = fits[k] ?? (fits[k] = {});
      const value = Number(input.value);
      const baseline = presetFit(current().id, k)?.[key] ?? def;
      if (value === baseline) delete f[key];
      else f[key] = value;
      output.textContent = fmt(value);
      if (!Object.keys(f).length) delete fits[k];
      refreshOutput();
      onUpdate(false);
    };
    input.onchange = () => onUpdate(true);
    slidersBox.append(wrap);
    controls.set(key, {input, output, fmt, def});
  }

  let selectedKey = '';

  function buildPayload() {
    const pet = current(), outfit = getOutfit(), fits = getFits();
    const worn = pet.slots.filter(s => outfit[s]).map(s => {
      const choice = outfit[s], k = s + ':' + choice;
      return {
        slot: s,
        choice,
        label: labelFor(s, choice),
        fit: roundFit({...presetFit(pet.id, k), ...fits[k]})
      };
    });
    const active = worn.find(w => (w.slot + ':' + w.choice) === targetSel.value);
    const modified = worn.filter(w => fits[w.slot + ':' + w.choice]);
    return JSON.stringify({
      pet: {id: pet.id, label: pet.label, species: pet.species},
      preview: {clip: getClip() || (pet.species === '猫' ? 'sit' : 'idle'), yawDeg: Math.round(getAngle() * 180 / Math.PI)},
      items: modified.length ? modified : (active ? [active] : [])
    }, null, 2);
  }

  function refreshOutput() {
    outArea.value = buildPayload();
  }

  function syncSliders() {
    const k = targetSel.value;
    const f = {...presetFit(current().id, k), ...getFits()[k]};
    for (const [key, {input, output, fmt, def}] of controls) {
      const val = f[key] ?? def;
      input.value = String(val);
      output.textContent = fmt(val);
    }
    refreshOutput();
  }

  function sync() {
    const pet = current(), outfit = getOutfit();
    const deg = Math.round(((getAngle() * 180 / Math.PI + 540) % 360) - 180);
    angleInput.value = String(deg);
    angleOut.textContent = deg + '°';

    // Populate pose options for the current pet
    const prevClip = getClip();
    const clipNames = Object.keys(pet.clips);
    clipSel.replaceChildren();
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = '默认预览';
    clipSel.append(defOpt);
    for (const name of clipNames) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = pet.clips[name].label || name;
      clipSel.append(opt);
    }
    clipSel.value = clipNames.includes(prevClip) ? prevClip : '';

    // Populate currently worn accessory targets
    const worn = pet.slots.filter(s => outfit[s]).map(s => ({
      key: s + ':' + outfit[s],
      text: slotFor(pet, s).label + ' · ' + labelFor(s, outfit[s])
    }));
    targetSel.replaceChildren();
    for (const item of worn) {
      const opt = document.createElement('option');
      opt.value = item.key;
      opt.textContent = item.text;
      targetSel.append(opt);
    }
    const hasWorn = worn.length > 0;
    emptyHint.hidden = hasWorn;
    slidersBox.hidden = !hasWorn;
    resetBtn.disabled = !hasWorn;
    copyBtn.disabled = !hasWorn;
    outArea.hidden = !hasWorn;
    targetSel.disabled = !hasWorn;
    if (hasWorn) {
      if (worn.some(w => w.key === selectedKey)) targetSel.value = selectedKey;
      else selectedKey = targetSel.value = worn[0].key;
      syncSliders();
    } else {
      outArea.value = '';
    }
  }

  targetSel.onchange = () => {
    selectedKey = targetSel.value;
    syncSliders();
  };
  clipSel.onchange = () => {
    setClip(clipSel.value);
    refreshOutput();
  };
  angleInput.oninput = () => {
    const deg = Number(angleInput.value);
    angleOut.textContent = deg + '°';
    setAngle(deg * Math.PI / 180);
    refreshOutput();
  };
  resetBtn.onclick = () => {
    const k = targetSel.value;
    if (!k) return;
    delete getFits()[k];
    syncSliders();
    onUpdate(true);
  };
  copyBtn.onclick = async () => {
    const text = buildPayload();
    outArea.value = text;
    const ok = await copyText(text);
    const prev = copyBtn.textContent;
    copyBtn.textContent = ok ? '已复制 ✓' : '请手动复制下方参数';
    setTimeout(() => { copyBtn.textContent = prev; }, 1600);
  };

  return {node: details, sync};
}
