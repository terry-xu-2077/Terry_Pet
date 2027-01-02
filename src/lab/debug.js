import {el} from '../app/dom.js';
import {createPicker} from '../app/picker.js';
import {createStudio, DIRS} from '../app/studio.js';
import {createFitPanel} from './fit.js';
import {animals} from '../animals/catalog.js';

const siamese = animals.find(pet => pet.id === 'siamese');

const workspace = el('debugger');

function createDebugger() {
  const canvas = el('field'), ctx = canvas.getContext('2d');
  let animal = siamese, viewport, drag, last;
  const preview = createStudio(animal, draw, 'sit', {showTyping:true});
  const {studio, setStudioYaw} = preview;
  const fit = createFitPanel(animals, draw);
  const selectPet = createPicker(animals, pet => {
    animal = pet;
    el('toBehavior').href = 'behavior.html#'+encodeURIComponent(pet.species);
    preview.switchAnimal(pet);
    fit.select(pet);
  }, () => null);
  selectPet(animal);
  fit.select(animal);

  function draw() {
    if (!viewport) return;
    ctx.clearRect(0, 0, viewport.width, viewport.height);
    preview.draw(ctx, viewport, el('bones').checked, fit.layer);
    const name = preview.currentClip().label;
    if (el('currentClip').textContent !== name) el('currentClip').textContent = name;
  }
  function resize() {
    const {width, height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = Math.min(2, devicePixelRatio);
    canvas.width = Math.round(width*dpr);
    canvas.height = Math.round(height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const scale = Math.min(width/420, height/320, 2.1) * el('size').value/100;
    viewport = {width,height,scale,centered:true};
    draw();
  }
  new ResizeObserver(resize).observe(canvas);
  el('size').oninput = resize;
  el('bones').onchange = draw;
  canvas.onpointerdown = e => {
    if (e.button !== 0 || drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, x:e.clientX, yaw:studio.yawDeg};
  };
  canvas.onpointermove = e => {
    if (drag?.id === e.pointerId) setStudioYaw(drag.yaw + (e.clientX-drag.x)*0.65);
  };
  canvas.onlostpointercapture = () => { drag = null; };
  workspace.onkeydown = e => {
    if (!el('petPicker').hidden || e.target.matches('input,select,textarea')) return;
    const action = {Space:'stPlay',ArrowLeft:'stPrev',ArrowRight:'stNext'}[e.code];
    if (action) {
      e.preventDefault();
      el(action).click();
    }
  };

  function tick(now) {
    if (studio.playing) {
      preview.advance(Math.max(0,Math.min((now-last)/1000, 0.04)));
      draw();
    }
    last = now;
    requestAnimationFrame(tick);
  }
  // Keep the frame comparison tool on the same renderer as the live preview.
  window.TerryPet = {animals, DIRS, studio, setStudioYaw, get animal(){return animal;},
    CLIPS:siamese.clips, renderCat:siamese.draw};
  resize();
  last = performance.now();
  requestAnimationFrame(tick);
}

createDebugger();
