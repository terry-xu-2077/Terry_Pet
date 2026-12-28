import {closestPreset, personalityPresets} from '../behavior/presets.js';

export function createTypePicker(fields, apply) {
  const badge = document.createElement('label');
  badge.className = 'type-picker';
  const caption = document.createElement('span');
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'MBTI 性格预设');
  const custom = new Option('', '');
  custom.hidden = true;
  select.add(custom);
  let presets = personalityPresets(fields);
  for (const {type, name} of presets) select.add(new Option(type + ' · ' + name, type));
  select.onchange = () => {
    const preset = presets.find(entry => entry.type === select.value);
    if (preset) apply(preset.points);
  };
  badge.append(caption, select);

  let lastBudget;
  function sync(points, budget) {
    if (budget !== lastBudget) {
      presets = personalityPresets(fields, budget);
      lastBudget = budget;
    }
    const {match, exact} = closestPreset(presets, points);
    // At the minimum of one point per trait several types can collapse to the same profile.
    const same = exact ? presets.filter(p => Object.keys(p.points).every(key => p.points[key] === match.points[key])) : [];
    const tied = same.length > 1;
    select.disabled = same.length === presets.length;
    const label = tied ? same.length + ' 型同分' : match.type;
    caption.textContent = select.disabled ? '性格点不足' : 'MBTI ' + (exact && !tied ? '· ' : '≈ ') + label;
    custom.textContent = '接近 ' + label;
    // A custom allocation can still be replaced by its nearest preset.
    select.value = exact && !tied ? match.type : '';
    badge.title = tied ? same.map(p => p.type).join('、') + ' 配点相同，调低敏捷或耐力可增加性格点数' :
      match.name + ' · 选择类型可重新分配性格，手动调整会更新匹配结果';
  }
  return {badge, sync};
}
