import assert from 'node:assert/strict';
import test from 'node:test';
import {createCareStore, careKey} from '../src/behavior/care.js';

test('Care store skips unchanged writes and only advances updatedAt on real changes', () => {
  const bag = new Map();
  let writes = 0;
  const storage = {
    getItem: k => bag.get(k) ?? null,
    setItem: (k, v) => { bag.set(k, v); writes++; }
  };
  let clock = 1_700_000_000_000;
  const care = createCareStore('pet-a', {storage, now: () => clock});

  care.feed(0.2);
  assert.equal(writes, 1);
  const first = JSON.parse(bag.get(careKey('pet-a')));

  // Idle wall-clock time passing alone does not dirty care state or refresh updatedAt.
  clock += 20_000;
  care.save();
  care.save();
  assert.equal(writes, 1);
  assert.equal(JSON.parse(bag.get(careKey('pet-a'))).updatedAt, first.updatedAt);

  // A real mutation persists with a fresh timestamp.
  care.feed(0.05);
  assert.equal(writes, 2);
  assert.equal(JSON.parse(bag.get(careKey('pet-a'))).updatedAt, clock);
});

test('Burst care records coalesce immediate writes into at most one per second without losing memory state', () => {
  const bag = new Map();
  let writes = 0;
  const storage = {
    getItem: k => bag.get(k) ?? null,
    setItem: (k, v) => { bag.set(k, v); writes++; }
  };
  let clock = 1_700_000_000_000;
  const care = createCareStore('pet-b', {storage, now: () => clock});

  care.record({intent: 'chase', result: 'contact'});
  assert.equal(writes, 1);
  const prefAfterFirst = care.preference('chase');

  for (let i = 0; i < 15; i++) care.record({intent: 'chase', result: 'contact'});
  assert.equal(writes, 1, 'burst records must not each trigger a storage write');
  assert.ok(care.preference('chase') > prefAfterFirst, 'in-memory preference still accumulates');

  // Periodic save flushes the coalesced burst to storage.
  care.advance(16);
  assert.equal(writes, 2);
  const saved = JSON.parse(bag.get(careKey('pet-b')));
  assert.ok(saved.preferences.chase > prefAfterFirst);
});
