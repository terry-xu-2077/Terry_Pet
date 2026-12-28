import {el} from './dom.js';

function portrait(canvas, pet, layer) {
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, canvas.width, canvas.height);
  const k = canvas.height / 80;
  pet.draw(c, canvas.width / 2, (pet.species === '青蛙' ? 57 : 69) * k, 0.87 * k, pet.sample('sit', 0.12, -0.17), false, layer);
}

export function createPicker(animals, onChange, layerFor) {
  const trigger = el('petSwitch'), picker = el('petPicker'), list = el('animalList');
  function toggle(open) {
    trigger.setAttribute('aria-expanded', open);
    picker.hidden = !open;
    if (open) list.querySelector('[aria-pressed=true]').focus({preventScroll: true});
  }
  function show(pet) {
    el('petName').textContent = pet.label;
    trigger.setAttribute('aria-label', '切换宠物，当前' + pet.label);
    portrait(trigger.querySelector('canvas'), pet, layerFor(pet));
    for (const b of list.children) b.setAttribute('aria-pressed', b.dataset.animal === pet.id);
  }

  for (const pet of animals) {
    const button = document.createElement('button');
    button.dataset.animal = pet.id;
    const canvas = document.createElement('canvas');
    canvas.width = 168; canvas.height = 128;
    portrait(canvas, pet, layerFor(pet));
    button.append(canvas, pet.label);
    button.onclick = () => {
      show(pet);
      onChange(pet);
      toggle(false);
      trigger.focus({preventScroll: true});
    };
    list.append(button);
  }
  show(animals[0]);
  trigger.onclick = () => toggle(picker.hidden);
  document.addEventListener('pointerdown', e => {
    if (!picker.hidden && !e.target.closest('#petPicker,#petSwitch')) toggle(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !picker.hidden) {
      toggle(false);
      trigger.focus();
    }
  });
  return pet => {
    show(pet);
    const button = list.querySelector('[aria-pressed=true]');
    portrait(button.querySelector('canvas'), pet, layerFor(pet));
  };
}
