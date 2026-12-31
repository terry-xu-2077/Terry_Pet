import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCenteredFit, applyFit, frame, oval, planeY} from '../src/accessories/geometry.js';
import {legacyPresetFit} from '../src/accessories/fit-presets.js';
import {addOval, addTransformedOval} from '../src/engine/render/surface.js';
import {CAM_AXES, dot3, len3, sub3, turnAxes, V3} from '../src/engine/math.js';

function near(actual, expected, eps = 1e-9) {
  for (const key of ['x', 'y', 'z']) assert.ok(Math.abs(actual[key] - expected[key]) < eps);
}

test('Migrated dinosaur fits preserve the old geometry across headings', () => {
  for (const key of ['neck:bow', 'neck:bell', 'head:straw', 'face:glasses']) {
    const legacy = legacyPresetFit('dino', key);
    for (const yaw of [0, 1.2, 2.5]) {
      const mount = frame(V3(4, 12, -7), turnAxes(CAM_AXES, yaw, 0, 0));
      const original = applyFit(mount, legacy);
      const migrated = applyCenteredFit(mount, {...legacy, legacy}, [3, 14, 9]);
      near(migrated.at(2, -5, 6), original.at(2, -5, 6));
      near(migrated.at(-3, 12, 7), original.at(-3, 12, 7));
    }
  }
});

test('Changing rotation and scale leaves the calibrated accessory center fixed', () => {
  const mount = frame(V3(4, 12, -7), turnAxes(CAM_AXES, 1.2, 0, 0), 1.28);
  const legacy = {y: -1, z: 4.2, yaw: -7, pitch: 9, scale: 1.16};
  const center = [3, 14, 9];
  const before = applyFit(mount, legacy);
  const after = applyCenteredFit(mount, {...legacy, legacy, pitch: 24, roll: -8, scale: 1.2}, center);
  near(after.at(...center), before.at(...center));
  const moved = applyCenteredFit(mount, {...legacy, legacy, x: 3, pitch: 24, scale: 1.2}, center);
  const difference = mount.at(3, 0, 0);
  near(moved.at(...center), V3(
    before.at(...center).x + difference.x - mount.origin.x,
    before.at(...center).y + difference.y - mount.origin.y,
    before.at(...center).z + difference.z - mount.origin.z
  ));
});

test('Per-axis scaleX, scaleY, scaleZ scale independently around the calibrated center', () => {
  const mount = frame(V3(4, 12, -7), turnAxes(CAM_AXES, 0.8, 0.15, -0.1));
  const center = [2, 10, 5];
  const legacy = {y: 2, scale: 1.1};
  const before = applyFit(mount, legacy);
  const fitted = applyCenteredFit(mount, {
    ...legacy, legacy,
    scale: 1.2, scaleX: 1.5, scaleY: 0.75, scaleZ: 2.0
  }, center);

  // Center stays fixed.
  near(fitted.at(...center), before.at(...center));
  assert.equal(fitted.uniform, false);

  // Each axis scales by scale * scale{X,Y,Z} independently.
  const dx = len3(sub3(fitted.at(center[0] + 10, center[1], center[2]), fitted.at(...center)));
  const dy = len3(sub3(fitted.at(center[0], center[1] + 10, center[2]), fitted.at(...center)));
  const dz = len3(sub3(fitted.at(center[0], center[1], center[2] + 10), fitted.at(...center)));
  assert.ok(Math.abs(dx - 10 * 1.2 * 1.5) < 1e-9);
  assert.ok(Math.abs(dy - 10 * 1.2 * 0.75) < 1e-9);
  assert.ok(Math.abs(dz - 10 * 1.2 * 2.0) < 1e-9);

  // Child offset frame inherits the anisotropic transform cleanly, and planeY matches local y >= height.
  const child = fitted.offset(0, 6, 0, 0.35, -0.2, 0.15);
  const plane = planeY(child, -2.2);
  const onPlane = child.at(7, -2.2, -4);
  const abovePlane = child.at(-3, -1.2, 5);
  const belowPlane = child.at(2, -3.2, 1);
  assert.ok(Math.abs(dot3(plane, onPlane) - plane.min) < 1e-9);
  assert.ok(dot3(plane, abovePlane) > plane.min);
  assert.ok(dot3(plane, belowPlane) < plane.min);
});

test('addTransformedOval matches addOval for orthogonal axes and emits valid quadrics when stretched', () => {
  const axes = turnAxes(CAM_AXES, 0.7, -0.25, 0.3);
  const center = V3(12, -5, 8);
  const makeSurf = () => ({gpu: true, prims: new Float32Array(24), count: 0, xMin: 1e9, xMax: -1e9, yMin: 1e9, yMax: -1e9});
  const s1 = makeSurf(), s2 = makeSurf();
  addOval(s1, center, axes, 14, 9, 11, 130);
  addTransformedOval(s2, center, axes, 14, 9, 11, 130);
  assert.equal(s1.count, 1);
  assert.equal(s2.count, 1);
  for (let i = 0; i < 12; i++) {
    if (i === 3) continue; // Bounding radius may be tighter for addTransformedOval.
    assert.ok(Math.abs(s1.prims[i] - s2.prims[i]) < 1e-6, `mismatch at ${i}: ${s1.prims[i]} vs ${s2.prims[i]}`);
  }

  // Non-uniform frame via oval() renders finite positive quadric parameters.
  const s3 = makeSurf();
  const stretched = applyFit(frame(center, axes), {scaleX: 1.6, scaleY: 0.6, scaleZ: 1.25});
  oval(s3, 130, stretched.offset(0, 0, 0, 0.2, 0.3, -0.1), 0, 0, 0, 10, 8, 9);
  assert.equal(s3.count, 1);
  for (let i = 0; i < 12; i++) assert.ok(Number.isFinite(s3.prims[i]));
  assert.ok(s3.prims[3] > 0);
  assert.ok(s3.prims[4] > 0 && s3.prims[5] > 0 && s3.prims[9] > 0);
});
