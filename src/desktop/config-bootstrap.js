import {openNativeStorage} from './native-storage.js';

const {core, event} = window.__TAURI__;
window.terryPetStorageReady = openNativeStorage({
  invoke:core.invoke,
  listen:event.listen,
  legacy:() => window.localStorage,
  notify:change => window.dispatchEvent(new StorageEvent('storage', change))
}).then(storage => {
  window.terryPetStorage = storage;
  // Run after other pagehide handlers (which enqueue final pet positions).
  window.addEventListener('pagehide', () => {
    queueMicrotask(() => storage.flush().catch(() => {}));
  });
  if (storage.openError) console.error(storage.openError);
});
