import {coats, coatPresets, randomCoat, randomPresetCoat, randomNaturalCoat, shuffleColors} from '../animals/coat-colors.js';

export function coatControls(pet, outfit, onChange, icon) {
  const {fields, colors} = coats[pet.id];
  const section = document.createElement('section');
  section.className = 'coat-controls';
  const title = document.createElement('h3');
  title.textContent = ['螃蟹','蜗牛','乌龟','守宫','变色龙','青蛙','玉米蛇','小恐龙'].includes(pet.species) ? '肤色' : ['鸭','玄凤鹦鹉','小鸡'].includes(pet.species) ? '羽色' : '毛色';
  const row = document.createElement('div');
  row.className = 'swatches';
  const inputs = fields.map((field, i) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'color';
    input.value = (outfit.coat?.colors ?? colors)[i];
    input.setAttribute('aria-label', title.textContent + ' · ' + field);
    function edit(committed) {
      const colors=inputs.map(node=>node.value);
      outfit.customCoat={id:pet.id,colors};
      apply(colors,committed);
    }
    input.oninput = () => edit(false);
    input.onchange = () => edit(true);
    label.append(input, field);
    row.append(label);
    return input;
  });

  const presets = coatPresets(pet.id);
  const picker = document.createElement('select');
  picker.setAttribute('aria-label','切换花色');
  const custom=new Option('自定义配色','custom');
  picker.add(custom);
  picker.add(new Option('随机生成','generate'));
  picker.add(new Option('鲜艳配色','vivid'));
  picker.add(new Option('撞色','contrast'));
  picker.add(new Option('互补色','complement'));
  picker.add(new Option('协调生成','soft'));
  picker.add(new Option('随机预设','preset'));
  picker.add(new Option('自然随机','natural'));
  const shuffle = new Option('打乱配色','shuffle');
  picker.add(shuffle);
  const last = new Option('上次随机','last');
  picker.add(last);
  presets.forEach(({name},i) => picker.add(new Option(name,String(i))));
  function sync(values) {
    last.disabled = !outfit.lastRoll;
    custom.disabled = !outfit.customCoat;
    shuffle.disabled = new Set(values).size<2;
    const same = colors => colors?.every((hex,i) => hex===values[i]);
    const index = presets.findIndex(p => same(p.colors));
    picker.value = index>=0 ? String(index) : same(outfit.lastRoll?.colors) ? 'last' : 'custom';
  }
  const byScheme=scheme=>(id,colors)=>randomCoat(id,colors,Math.random,scheme);
  const generators={
    generate:randomCoat, preset:randomPresetCoat, natural:randomNaturalCoat,
    soft:byScheme('soft'), vivid:byScheme('vivid'),
    contrast:byScheme('contrast'), complement:byScheme('complement')
  };
  function roll(mode='generate') {
    const current=inputs.map(input=>input.value);
    const colors = mode==='shuffle' ? shuffleColors(current) :
      generators[mode](pet.id,current);
    outfit.lastRoll = {id:pet.id,colors:[...colors]};
    apply(colors);
  }
  picker.onchange = () => {
    if (picker.value==='shuffle' || Object.hasOwn(generators,picker.value)) return roll(picker.value);
    if (picker.value==='custom') return apply(outfit.customCoat.colors);
    apply(picker.value==='last' ? outfit.lastRoll.colors : presets[Number(picker.value)].colors);
  };
  sync(inputs.map(input=>input.value));

  function apply(values, committed = true) {
    values = [...values];
    sync(values);
    if (values.every((hex, i) => hex === colors[i])) delete outfit.coat;
    else outfit.coat = {id: pet.id, colors: values};
    inputs.forEach((input, i) => { input.value = values[i]; });
    onChange(committed);
  }

  function button(text, name, action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = text + title.textContent + (name === 'dice-5' ? ' · 随机饱和度与配色，含撞色和互补色' : '');
    btn.setAttribute('aria-label', text + title.textContent);
    btn.className = icon ? 'swatch-icon' : 'remove-piece';
    btn.append(icon ? icon(name) : text);
    btn.onclick = action;
    row.append(btn);
  }
  button('随机', 'dice-5', () => roll());
  button('还原', 'restore', () => apply(colors));
  section.append(title, picker, row);
  return section;
}
