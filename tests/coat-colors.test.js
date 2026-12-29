import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopTypingPose} from '../src/desktop/typing.js';
import {addBall, addMesh, getSurface, MODEL_X0, MODEL_Y0} from '../src/engine/render/surface.js';
import {shadeSurfaceAndOutline} from '../src/engine/render/lighting.js';
import {MAX_PRIMS} from '../src/engine/render/gpu.js';
import {add3, xfAxesXYZ, invAxes, sub3, len3} from '../src/engine/math.js';
import {COL_EYE, matteEye} from '../src/engine/render/matte-eye.js';
import {frameProgress} from '../src/engine/runtime.js';
import {animals} from '../src/animals/catalog.js';
import {coats, randomCoat, readCoat, packedColor} from '../src/animals/coat-colors.js';
import {readOutfit} from '../src/accessories/catalog.js';
import {createDecoration} from '../src/accessories/render.js';

test('Natural palettes remain species-specific, even after a free-form manual edit', () => {
  for (const pet of animals) {
    const {id} = pet;
    const {fields, colors} = coats[id];
    assert.equal(fields.length, colors.length);
    const manual = colors.map(() => '#00ff00');
    assert.deepEqual(readCoat(id, manual), manual);
    assert.deepEqual(readCoat(id, ['invalid', 4, null]), colors);
    const variants = new Set();
    for (let i = 0; i < 100; i++) {
      const result = randomCoat(id, manual, () => i / 100);
      assert.deepEqual(readCoat(id, result), result);
      variants.add(result.join());
      if (pet.species !== '猫') continue;
      for (const [index, hex] of result.entries()) {
        if (fields[index].endsWith('眼')) continue;
        const [r, g, b] = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16));
        assert.ok(g <= r + 15 && b <= r + 30 && r - g <= 105, id + ' ' + hex);
      }
    }
    assert.ok(variants.size > 20, id);
  }
});

test('Custom coats survive storage without accessories and stay local to one pet', () => {
  for (const animal of animals) {
    const id = animal.id;
    const colors = coats[id].colors.map(() => '#ff0000');
    const outfit = readOutfit(animal, {coat: {id, colors}});
    const layer = createDecoration(animal, outfit);
    assert.equal(layer.skin.gpuSpec.palette[0], packedColor('#ff0000'));
    assert.equal(createDecoration(animal, readOutfit(animal, {})), null);
    assert.equal(readOutfit(animals.find(pet => pet.id !== id), outfit).coat, undefined);
    const second = readOutfit(animal, JSON.parse(JSON.stringify(outfit)));
    second.coat.colors[0] = '#0000ff';
    assert.equal(createDecoration(animal, second).skin.gpuSpec.palette[0], packedColor('#0000ff'));
    assert.equal(outfit.coat.colors[0], '#ff0000');
    assert.equal(layer.skin.gpuSpec.palette[0], packedColor('#ff0000'));
  }
});

test('Hamsters share the cat eye sheen through head turns and lose it when blinking shut', () => {
  const hamsters = animals.filter(p=>p.species === '仓鼠');
  assert.ok(hamsters.length >= 3);
  for (const animal of hamsters) {
    const skin = animal.createSkin();
    for (const yaw of [-0.8, 0, 0.7]) for (const blink of [0, 0.6, 1]) {
      const pose = animal.sample('idle', 0.1, yaw);
      pose.face.blink = blink;
      const rig = animal.solve(pose);
      const shade = skin.material.prepare(rig);
      for (const key of ['leftEye','rightEye']) {
        const sample = (u,v) => {
          const offset = xfAxesXYZ(rig.axes[key], 3.15*u, 3.25*(1-0.88*blink)*v, 2.05*Math.sqrt(1-u*u-v*v));
          const p = add3(rig.joints[key], offset);
          return shade(5, p.x, p.y, p.z, 0, 0);
        };
        const highlight = sample(-0.35,0.45);
        const shadow = sample(0.35,-0.45);
        if (blink === 1) {
          assert.equal(highlight, COL_EYE);
          assert.equal(shadow, COL_EYE);
        } else {
          assert.equal(highlight, matteEye(-0.35,0.45));
          assert.equal(shadow, matteEye(0.35,-0.45));
          assert.ok((highlight & 255) > (shadow & 255));
        }
      }
    }
  }
});

test('Round frames retain their tint across species and fit alongside existing accessories', () => {
  let saved = {face:'glasses', colors:{glasses:['#123456', '#abcdef']}};
  for (const pet of animals) {
    saved = readOutfit(pet, {...saved, neck:'bow', ears:'both', head:'headphones'});
    assert.equal(saved.face, 'glasses');
    assert.equal(saved.neck, 'bow');
    assert.equal(saved.ears || saved.head, pet.species === '猫' ? 'both' : 'headphones');
    const layer = createDecoration(pet, saved);
    assert.deepEqual(layer.palette.slice(-2), ['#123456', '#abcdef'].map(packedColor));
    const skin = pet.createSkin();
    const rec = {gpu:true, prims:new Float32Array(512 * 12)};
    for (const name of Object.keys(pet.clips)) {
      const rig = pet.solve(pet.sample(name, 0.7, Math.PI / 2));
      rec.count = 0;
      skin.build(rec, rig);
      layer(rec, rig, skin.material);
      assert.ok(rec.count <= MAX_PRIMS);
      assert.ok(rec.prims.subarray(0, rec.count * 12).every(Number.isFinite));
    }
  }
});

test('Frog hats keep the same attachment in head coordinates through tilt and croak',()=>{
  for(const pet of animals.filter(p=>p.species==='青蛙')) {
    const skin=pet.createSkin();
    for (const head of ['cap','straw','topHat','cowboyHat','crown','headphones']) {
      const layer=createDecoration(pet,readOutfit(pet,{head}));
      function localPositions(clip,q,yaw) {
        const rig=pet.solve(pet.sample(clip,q,yaw));
        const rec={gpu:true,count:0,prims:new Float32Array(MAX_PRIMS*12)};
        skin.build(rec,rig);
        const start=rec.count;
        layer(rec,rig,skin.material);
        const points=[];
        for (let i=start*12;i<rec.count*12;i+=12) {
          const [x,y,z]=rec.prims.subarray(i,i+3);
          points.push(invAxes(rig.axes.head,sub3({x,y,z},rig.joints.head)));
        }
        return points;
      }
      const rest=localPositions('idle',0,0);
      assert.ok(rest.length>0);
      for(const [clip,q] of [['tilt',0.5],['croak',0.31]]) {
        const next=localPositions(clip,q,0.8);
        assert.equal(next.length,rest.length);
        assert.ok(next.every((point,i)=>len3(sub3(point,rest[i]))<0.001),pet.id+' '+head+' '+clip);
      }
    }
  }
});

test('Crown rim and lining automatically darken the single chosen color', () => {
  const pet = animals.find(a => a.id === 'frog');
  for (const color of ['#ffcc05', '#80c0ec', '#aaaaaa']) {
    const outfit = readOutfit(pet, {head:'crown', colors:{crown:[color]}});
    const {palette:[outer, inner]} = createDecoration(pet, outfit);
    assert.deepEqual(outfit.colors.crown, [color]);
    assert.equal(outer, packedColor(color));
    const rgb = value => [0,8,16].map(shift => (value >>> shift) & 255);
    assert.ok(rgb(inner).every((v,i) => v < rgb(outer)[i]));
    if (color === '#aaaaaa') assert.equal(new Set(rgb(inner)).size, 1);
  }
});

test('All pets can wear the crown without losing neckwear, glasses or ear flowers', () => {
  for (const pet of animals) {
    const outfit = readOutfit(pet, {neck:'bow', head:'crown', ears:'both', face:'glasses'});
    assert.equal(outfit.head, 'crown');
    assert.deepEqual(outfit.colors.crown, ['#ffcc05']);
    assert.deepEqual(readOutfit(pet, {colors:{crown:['#f4e466']}}).colors.crown, outfit.colors.crown);
    const legacy = readOutfit(pet, {head:'crown', colors:{crown:['#f7da75','#ed9133','#ee5465']}});
    assert.deepEqual(legacy.colors.crown, ['#f7da75']);
    if (pet.species === '猫') {
      assert.equal(outfit.ears, 'both');
      assert.equal(readOutfit(pet, {head:'straw'}).head, undefined);
    }
    const layer = createDecoration(pet, outfit), skin = pet.createSkin();
    const rec = {gpu:true, prims:new Float32Array(512 * 12)};
    for (const name of Object.keys(pet.clips)) {
      const rig = pet.solve(pet.sample(name, 0.5, 0.5));
      rec.count = 0;
      skin.build(rec, rig);
      layer(rec, rig, skin.material);
      assert.ok(rec.count <= MAX_PRIMS, pet.id + '/' + name + ': ' + rec.count);
      assert.ok(rec.prims.subarray(0, rec.count * 12).every(Number.isFinite));
    }
  }
});

test('Glasses have coplanar circular rims and fixed spacing on all heads at all angles', () => {
  let span;
  const rec = {gpu:true, prims:new Float32Array(MAX_PRIMS * 12)};
  for (const pet of animals) {
    const layer = createDecoration(pet, readOutfit(pet, {face:'glasses'}));
    for (const yaw of [0, Math.PI / 3, Math.PI / 2, Math.PI]) {
      const rig = pet.solve(pet.sample('idle', 0, yaw));
      rec.count = 0;
      layer(rec, rig, pet.createSkin().material);
      const hinges = [], rims = [];
      const axes = rig.glassesAxes ?? rig.axes.head;
      for (let i = 0; i < rec.count * 12; i += 12) {
        const p = rec.prims;
        const point = {x:p[i], y:p[i+1], z:p[i+2]};
        const local = invAxes(axes, sub3(point, rig.joints.head));
        if ((p[i + 10] & 15) === 1) hinges.push(local);
        // Each hinge ends one lens assembly, starting with its 32 rim segments.
        else if (hinges.length < 2 && rims.length < (hinges.length + 1) * 32) rims.push(local);
      }
      assert.equal(hinges.length, 2);
      assert.equal(rims.length, 64);
      const cy = (rims[0].y + rims[16].y) / 2;
      for (const p of rims) {
        assert.ok(Math.abs(p.z - hinges[0].z) < 0.001);
        const radius = Math.hypot(Math.abs(p.x) - 12, p.y - cy);
        assert.ok(Math.abs(radius - 10.1 * Math.cos(Math.PI / 32)) < 0.001);
      }
      const gap = len3(sub3(...hinges));
      span ??= gap;
      assert.ok(Math.abs(gap - span) < 0.001, pet.id);
    }
  }
});

function accessorySurface(outlineRadius) {
  const owner = {createElement:() => ({getContext:() => ({
    createImageData:(w,h) => ({data:new Uint8ClampedArray(w * h * 4)})
  })})};
  return getSurface(2, owner, outlineRadius);
}

test('Disabling outlines removes strokes across overlapping body parts', () => {
  for (const id of ['siamese', 'duckling']) {
    const pet = animals.find(a => a.id === id);
    const skin = pet.createSkin();
    const rig = pet.solve(pet.sample('walk', 0.26, Math.PI / 3));
    const outlined = accessorySurface();
    const plain = accessorySurface(0);
    for (const surface of [outlined, plain]) {
      skin.build(surface, rig);
      shadeSurfaceAndOutline(surface, rig, skin.material);
    }
    assert.ok(outlined.creaseAlpha.some(alpha => alpha > 0), id);
    assert.ok(!plain.creaseAlpha.some(Boolean), id);
    assert.ok(!plain.outAlpha.some(Boolean), id);
    assert.ok(plain.parts.some((part, i) => part && (plain.pix32[i] >>> 24) === 255), id);
  }
});

test('Frog glasses leave a visible gap above the smile', () => {
  const pet = animals.find(a => a.id === 'frog');
  const skin = pet.createSkin(), surface = accessorySurface();
  const layer = createDecoration(pet, readOutfit(pet, {face:'glasses'}));
  const {parts, depth, w, samples} = surface;
  for (const yaw of [-45, 0, 45]) {
    parts.fill(0);
    const rig = pet.solve(pet.sample('idle', 0, yaw * Math.PI / 180));
    skin.build(surface, rig);
    layer(surface, rig, skin.material);
    const pixel = skin.material.prepare(rig, 1);
    let lips = 0;
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] !== 2) continue;
      const x = (i % w + 0.5) / samples - MODEL_X0;
      const y = (Math.floor(i / w) + 0.5) / samples - MODEL_Y0;
      if ((pixel(2, x, y, depth[i], 0, 0) & 255) > 70) continue;
      lips++;
    }
    assert.ok(lips > 30);
  }
});

test('Frog hats leave the eyes visible during head motion', () => {
  const pet = animals.find(a => a.id === 'frog');
  const skin = pet.createSkin(), surface = accessorySurface();
  for (const head of ['cap', 'straw', 'topHat', 'cowboyHat', 'crown']) {
    const layer = createDecoration(pet, readOutfit(pet, {head}));
    for (const [clip, q] of [['idle', 0], ['tilt', 0.46], ['swim', 0.75], ['croak', 0.31], ['drink', 0.5]]) {
      for (const yaw of [-90, -45, 0, 45, 90]) {
        const rig = pet.solve(pet.sample(clip, q, yaw * Math.PI / 180));
        const {parts} = surface;
        parts.fill(0);
        skin.build(surface, rig);
        const eyes = [];
        for (let i = 0; i < parts.length; i++) if (parts[i] === 4) eyes.push(i);
        layer(surface, rig, skin.material);
        const visible = eyes.filter(i => parts[i] === 4).length;
        assert.ok(eyes.length && visible >= eyes.length * 0.75, [head, clip, yaw].join('/'));
      }
    }
  }
});

test('Indexed triangles fill shared edges and depth-test against ellipsoids', () => {
  const surface = accessorySurface();
  const {parts, depth, w, samples} = surface;
  const pixel = (x, y) => (MODEL_Y0 * samples + y) * w + MODEL_X0 * samples + x;
  const positions = new Float32Array([-4, -4, -4, 4, -4, 4, -4, 4, -4, 4, 4, 4]);
  const indices = new Uint16Array([0, 1, 2, 2, 3, 1]);
  addBall(surface, {x:0, y:0, z:0}, 1, 1);
  addMesh(surface, positions, indices, 128);
  addBall(surface, {x:0, y:0, z:-1}, 1, 2);
  assert.equal(parts[pixel(0, 0)], 1);
  const x = 2 * samples;
  assert.equal(parts[pixel(x, -x - 1)], 128);
  assert.equal(parts[pixel(-x, x - 1)], 128);
  assert.ok(Math.abs(depth[pixel(x, 0)] - (2 + 0.5 / samples)) < 1e-6);
});

test('Frog keeps two raised brows and a smooth collar across the shoulder in profile', () => {
  const pet = animals.find(a => a.id === 'frog');
  const rig = pet.solve(pet.sample('idle', 0, -Math.PI / 2));
  const {leftEye, rightEye, leftBrow, rightBrow} = rig.joints;
  const spacing = len3(sub3(leftEye, rightEye));
  assert.ok(Math.abs(spacing - 29.9) < 0.01);
  assert.ok(len3(sub3(leftBrow, rightBrow)) < spacing);
  const skin = pet.createSkin();
  const rec = {gpu:true, count:0, prims:new Float32Array(MAX_PRIMS * 12)};
  skin.build(rec, rig);
  const start = rec.count;
  createDecoration(pet, readOutfit(pet, {neck:'clover'}))(rec, rig, skin.material);
  const path = [];
  for (let i = start * 12; i < rec.count * 12; i += 12) {
    const p = rec.prims;
    if (p[i + 10] !== 130) continue;
    const point = {x:p[i], y:p[i+1], z:p[i+2]};
    const local = invAxes(rig.collar.axes, sub3(point, rig.collar.origin));
    if (local.x > 0 && Math.abs(local.z) < 11) path.push(point);
  }
  assert.ok(path.length >= 6);
  const angle = (a, b) => Math.atan2(b.y-a.y, b.x-a.x);
  for (let i = 2; i < path.length; i++) {
    const turn = angle(path[i-1], path[i]) - angle(path[i-2], path[i-1]);
    assert.ok(Math.abs(turn) < 0.15, 'Abrupt bend in collar');
  }
});

test('Frog keeps legacy colors and the collar stays clear of both forelimbs', () => {
  const frog = animals.find(a => a.id === 'frog');
  const original = ['#123456', '#789abc', '#def012'];
  assert.deepEqual(readCoat('frog', original), [...original, coats.frog.colors[3]]);
  const skin = frog.createSkin();
  const layer = createDecoration(frog, readOutfit(frog, {neck:'clover'}));
  const rec = {gpu:true, prims:new Float32Array(MAX_PRIMS * 12)};
  const v = rec.prims;
  function check(pose, label) {
    const rig = frog.solve(pose);
    rec.count = 0;
    skin.build(rec, rig);
    const start = rec.count * 12;
    layer(rec, rig, skin.material);
    let gap = Infinity;
    for (let i = 0; i < start; i += 12) {
      if (v[i + 10] !== 7) continue; // Forearm and toe bounds.
      for (let j = start; j < rec.count * 12; j += 12) {
        if (v[j + 10] !== 130) continue; // Clover's third color is the strap alone.
        const d = Math.hypot(v[i]-v[j], v[i+1]-v[j+1], v[i+2]-v[j+2]);
        gap = Math.min(gap, d - v[i+3] - v[j+3]);
      }
    }
    assert.ok(gap > 0 && gap < 5, label + ' collar clearance ' + gap);
  }
  for (const [name, clip] of Object.entries(frog.clips)) {
    for (let i = 0; i < clip.frames; i++) check(frog.sample(name, frameProgress(clip, i)), name);
  }
  for (let i = 0; i < 180; i++) check(desktopTypingPose(frog, 0, i / 18, i / 30), 'typing');
});

test('Top hat, cowboy hat, sunglasses, and continuous crown base fit within primitive limits across all pets', () => {
  const rec = {gpu: true, prims: new Float32Array(MAX_PRIMS * 12)};
  for (const pet of animals) {
    const skin = pet.createSkin();
    for (const outfitSpec of [
      {head: 'topHat', face: 'sunglasses', neck: 'bow'},
      {head: 'cowboyHat', face: 'sunglasses'},
      {head: 'crown', face: 'sunglasses'}
    ]) {
      const outfit = readOutfit(pet, outfitSpec);
      assert.equal(outfit.head, outfitSpec.head, pet.id);
      assert.equal(outfit.face, 'sunglasses', pet.id);
      const layer = createDecoration(pet, outfit);
      assert.equal(layer.glasses, true);
      for (const yaw of [0, Math.PI / 4, Math.PI / 2, Math.PI]) {
        const rig = pet.solve(pet.sample('idle', 0.25, yaw));
        rec.count = 0;
        rec.meshes = [];
        skin.build(rec, rig);
        layer(rec, rig, skin.material);
        assert.ok(rec.count <= MAX_PRIMS, `${pet.id}/${outfitSpec.head}: ${rec.count}`);
        assert.ok(rec.prims.subarray(0, rec.count * 12).every(Number.isFinite));
        assert.equal(rec.meshes.length, outfitSpec.head === 'cowboyHat' ? 1 : 0);
        for (const {positions, indices} of rec.meshes) {
          assert.ok(positions.every(Number.isFinite));
          assert.ok(indices.length > 0 && indices.every(i => i * 3 + 2 < positions.length));
        }
      }
    }
  }
});
