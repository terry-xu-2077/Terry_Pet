const appKey = key => key.startsWith('TerryPet.') || key.startsWith('terrypet.');
// Runtime snapshots tolerate losing a few seconds after a hard kill, so many
// pets' unsynchronized timers collapse into one low-frequency batch. Settings
// stay near-immediate so closing the settings window feels synchronous.
const RUNTIME_PREFIXES = ['TerryPet.care.v1:', 'TerryPet.desktop.state.v1:', 'TerryPet.relationships.v1:'];
export const SETTINGS_COALESCE_MS = 500;
export const RUNTIME_COALESCE_MS = 10000;
const isRuntimeKey = key => RUNTIME_PREFIXES.some(prefix => key.startsWith(prefix));

function legacyEntries(storage) {
  const entries = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key && appKey(key)) entries[key] = storage.getItem(key);
  }
  return entries;
}

// Desktop callers use Storage's synchronous reads. The native store broadcasts
// committed batches so all windows see the same saved roster and profiles.
export async function openNativeStorage({invoke, listen, legacy, notify}, timings = {}) {
  const settingsMs = timings.settingsMs ?? SETTINGS_COALESCE_MS;
  const runtimeMs = timings.runtimeMs ?? RUNTIME_COALESCE_MS;
  let seed = null;
  try { seed = legacyEntries(legacy()); } catch { /* An existing JSON file can still be opened. */ }
  const early = [];
  let accept = patch => early.push(patch);
  let snapshot, openError;
  try {
    await listen('desk-config-changed', event => accept(event.payload));
    snapshot = await invoke('open_desktop_config', {legacy:seed});
  } catch (error) {
    openError = error;
    snapshot = {revision:0, entries:seed ?? {}};
  }

  const values = new Map(Object.entries(snapshot.entries));
  const revisions = new Map();
  const fastPending = new Map();
  const slowPending = new Map();
  const timers = {fast:null, slow:null};
  // Serialize batches; a rejected write only rejects its own caller and never
  // jams later flushes.
  let tail = Promise.resolve();

  const getItem = key => fastPending.has(key) ? fastPending.get(key)
    : slowPending.has(key) ? slowPending.get(key)
      : values.get(key) ?? null;
  function announce(before) {
    for (const [key, oldValue] of before) {
      const newValue = getItem(key);
      if (oldValue !== newValue) notify({key, oldValue, newValue});
    }
  }

  accept = ({revision, changes}) => {
    const before = new Map();
    for (const [key, value] of Object.entries(changes)) {
      if (revision <= (revisions.get(key) ?? snapshot.revision)) continue;
      revisions.set(key, revision);
      before.set(key, getItem(key));
      if (value === null) values.delete(key);
      else values.set(key, value);
    }
    announce(before);
  };
  for (const patch of early) accept(patch);

  function clearTimer(tier) {
    if (timers[tier] !== null) {
      clearTimeout(timers[tier]);
      timers[tier] = null;
    }
  }

  function run(queues, tiersToCancel) {
    for (const tier of tiersToCancel) clearTimer(tier);
    const task = tail.then(async () => {
      if (openError) throw openError;
      for (const queue of queues) {
        while (queue.size) {
          const batch = new Map(queue);
          const patch = await invoke('write_desktop_config', {changes:Object.fromEntries(batch)});
          accept(patch);
          const before = new Map();
          for (const [key, value] of batch) {
            if (queue.get(key) !== value) continue;
            before.set(key, value);
            queue.delete(key);
          }
          announce(before);
        }
      }
    });
    tail = task.catch(() => {});
    return task;
  }

  // Fixed window from the first dirty write (throttle, not debounce): busy pets
  // never postpone persistence indefinitely, and at most one write lands per window.
  function schedule(tier, queue, delayMs) {
    if (timers[tier] !== null) return;
    timers[tier] = setTimeout(() => {
      timers[tier] = null;
      run([queue], []).catch(console.error);
    }, delayMs);
    timers[tier]?.unref?.();
  }

  function change(key, value) {
    if (getItem(key) === value) return;
    if (isRuntimeKey(key)) {
      slowPending.set(key, value);
      schedule('slow', slowPending, runtimeMs);
    } else {
      fastPending.set(key, value);
      schedule('fast', fastPending, settingsMs);
    }
  }

  function flush() {
    return run([fastPending, slowPending], ['fast', 'slow']);
  }

  return {
    getItem,
    setItem: (key, value) => change(String(key), String(value)),
    removeItem: key => change(String(key), null),
    flush,
    openError
  };
}
