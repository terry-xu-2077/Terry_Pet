import {coats, randomCoat} from '../animals/coat-colors.js';

export function coatControls(pet, outfit, onChange, icon) {
  const {fields, colors} = coats[pet.id];
  const section = document.createElement('section');
  section.className = 'coat-controls';
  const title = document.createElement('h3');
  title.textContent = pet.species === '青蛙' ? '肤色' : (pet.species === '猫' || pet.species === '仓鼠') ? '毛色' : '羽色';
  const row = document.createElement('div');
  row.className = 'swatches';
  const inputs = fields.map((field, i) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'color';
    input.value = (outfit.coat?.colors ?? colors)[i];
    input.setAttribute('aria-label', title.textContent + ' · ' + field);
    input.oninput = () => apply(inputs.map(node => node.value), false);
    input.onchange = () => apply(inputs.map(node => node.value));
    label.append(input, field);
    row.append(label);
    return input;
  });

  function apply(values, committed = true) {
    if (values.every((hex, i) => hex === colors[i])) delete outfit.coat;
    else outfit.coat = {id: pet.id, colors: values};
    inputs.forEach((input, i) => { input.value = values[i]; });
    onChange(committed);
  }

  function button(text, name, action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = text + title.textContent + (name === 'dice-5' ? ' · 仅自然配色' : '');
    btn.setAttribute('aria-label', text + title.textContent);
    btn.className = icon ? 'swatch-icon' : 'remove-piece';
    btn.append(icon ? icon(name) : text);
    btn.onclick = action;
    row.append(btn);
  }
  button('随机', 'dice-5', () => apply(randomCoat(pet.id, outfit.coat?.colors ?? colors)));
  button('还原', 'restore', () => apply(colors));
  section.append(title, row);
  return section;
}
