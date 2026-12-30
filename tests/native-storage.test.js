import assert from 'node:assert/strict';
import test from 'node:test';
import {openNativeStorage} from '../src/desktop/native-storage.js';

test('Desktop config imports legacy values and synchronizes committed batches across windows', async () => {
  const roster = 'TerryPet.desktop.roster.v1', profile = 'TerryPet.desktop.profile.v1';
  const old = new Map([[roster, 'oldRoster'], [profile, 'oldProfile'], ['unrelated', 'ignore']]);
  const legacy = () => ({length:old.size, key:i=>[...old.keys()][i], getItem:key=>old.get(key)});
  const listeners = [];
  let entries, revision = 0, writes = 0;
  async function invoke(command, args) {
    if (command === 'open_desktop_config') {
      entries ??= {...args.legacy};
      return {revision, entries:{...entries}};
    }
    writes++;
    for (const [key, value] of Object.entries(args.changes)) {
      if (value === null) delete entries[key];
      else entries[key] = value;
    }
    const payload = {revision:++revision, changes:args.changes};
    listeners.forEach(listener => listener({payload}));
    return payload;
  }
  const open = notify => openNativeStorage({
    legacy, invoke, notify,
    listen:(_, callback) => listeners.push(callback)
  });
  const pet = await open(() => {});
  const settings = await open(() => {});
  assert.equal(pet.getItem(roster), 'oldRoster');
  assert.equal(pet.getItem('unrelated'), null);
  const observed = [];
  const peer = await open(({key}) => observed.push([key, peer.getItem(roster), peer.getItem(profile)]));
  settings.removeItem(profile);
  settings.setItem(roster, 'newRoster');
  assert.equal(settings.getItem(roster), 'newRoster');
  await settings.flush();
  assert.equal(writes, 1);
  assert.deepEqual(observed, [[profile,'newRoster',null], [roster,'newRoster',null]]);
  assert.equal(pet.getItem(profile), null);
  assert.equal(old.get(profile), 'oldProfile');
  assert.equal((await open(() => {})).getItem(profile), null);
});

test('Desktop writes remain pending when the file write fails and can be retried', async () => {
  const key = 'TerryPet.desktop.profile.v1';
  let fail = true;
  const storage = await openNativeStorage({
    legacy: () => ({length:0}),
    listen: () => {},
    notify: () => {},
    invoke(command, args) {
      if (command === 'open_desktop_config') return {revision:0, entries:{}};
      if (fail) throw Error('write failed');
      return {revision:1, changes:args.changes};
    }
  });
  storage.setItem(key, 'draft');
  await assert.rejects(storage.flush(), /write failed/);
  assert.equal(storage.getItem(key), 'draft');
  fail = false;
  await storage.flush();
  assert.equal(storage.getItem(key), 'draft');
});

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('Settings and runtime keys coalesce in separate windows without dragging each other', async () => {
  const care = 'TerryPet.care.v1:p1', state = 'TerryPet.desktop.state.v1:p2', roster = 'TerryPet.desktop.roster.v1';
  const batches = [];
  let revision = 0, entries = {};
  const storage = await openNativeStorage({
    legacy: () => ({length:0}),
    listen: () => {},
    notify: () => {},
    async invoke(command, args) {
      if (command === 'open_desktop_config') return {revision, entries:{...entries}};
      batches.push(Object.keys(args.changes));
      Object.assign(entries, Object.fromEntries(Object.entries(args.changes).filter(([,v]) => v !== null)));
      return {revision:++revision, changes:args.changes};
    }
  }, {settingsMs:20, runtimeMs:180});

  storage.setItem(care, 'c1');
  storage.setItem(state, 's1');
  await sleep(60);
  assert.equal(batches.length, 0, 'runtime keys should not write before their window');

  storage.setItem(roster, 'r1');
  await sleep(80);
  assert.deepEqual(batches, [[roster]], 'settings window flushes alone and leaves runtime keys pending');

  // Repeated runtime writes inside the same window collapse into a single batch.
  for (let i = 2; i <= 6; i++) storage.setItem(care, 'c' + i);
  await storage.flush();
  assert.equal(batches.length, 2);
  assert.deepEqual(batches[1].sort(), [care, state].sort());
  await storage.flush();
  assert.equal(batches.length, 2, 'nothing dirty means zero additional writes');
  assert.equal(storage.getItem(care), 'c6');
});

test('Runtime coalescing is a throttle, so continuous pet saves cannot postpone persistence forever', async () => {
  let writes = 0, revision = 0;
  const storage = await openNativeStorage({
    legacy: () => ({length:0}),
    listen: () => {},
    notify: () => {},
    async invoke(command, args) {
      if (command === 'open_desktop_config') return {revision:0, entries:{}};
      writes++;
      return {revision:++revision, changes:args.changes};
    }
  }, {settingsMs:20, runtimeMs:70});

  for (let i = 1; i <= 18; i++) {
    storage.setItem('TerryPet.care.v1:p' + (i % 3), 'v' + i);
    await sleep(20);
  }
  await sleep(20);
  assert.ok(writes >= 2, `expected at least 2 batches during continuous writes, got ${writes}`);
  await storage.flush();
});
