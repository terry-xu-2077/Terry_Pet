import {clamp} from '../engine/math.js';
import {sfx} from '../lan/sfx.js';

export function createPetMenu({configure, scan, onUnmute, quit}) {
  const menu = document.getElementById('petMenu');
  const mute = document.getElementById('menuMute');

  function position(x, y, bounds) {
    menu.style.width = Math.min(214, bounds.right - bounds.left - 16) + 'px';
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const left = x + width <= bounds.right - 8 ? x : x - width;
    const top = y + height <= bounds.bottom - 8 ? y : y - height;
    menu.style.left = clamp(left, bounds.left + 8, Math.max(bounds.left + 8, bounds.right - width - 8)) + 'px';
    menu.style.top = clamp(top, bounds.top + 8, Math.max(bounds.top + 8, bounds.bottom - height - 8)) + 'px';
  }

  function close() { menu.hidden = true; }
  function syncMute() { mute.setAttribute('aria-checked', String(sfx.isMuted())); }

  document.getElementById('menuSettings').onclick = () => { close(); configure(); };
  document.getElementById('menuQuit').onclick = () => { close(); quit(); };
  const circles = document.getElementById('menuScan');
  const syncCircles = () => circles.setAttribute('aria-checked', String(localStorage.getItem('terrypet.circleToy') === '1'));
  circles.onclick = () => {
    const next = localStorage.getItem('terrypet.circleToy') !== '1';
    localStorage.setItem('terrypet.circleToy', next ? '1' : '0');
    syncCircles();
    scan(next);
  };
  syncCircles();
  mute.onclick = () => {
    const muted = sfx.toggleMute();
    syncMute();
    if (!muted) onUnmute();
  };
  document.addEventListener('storage', syncMute);
  document.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target)) close();
  });
  document.addEventListener('contextmenu', event => event.preventDefault());
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });

  return {
    open(x, y, bounds) {
      syncMute();
      syncCircles();
      menu.hidden = false;
      position(x, y, bounds);
    },
    close,
    get visible() { return !menu.hidden; },
    screenBounds(origin, dpr) {
      if (menu.hidden) return null;
      const rect = menu.getBoundingClientRect();
      return {left: Math.floor(origin.x + rect.left * dpr), top: Math.floor(origin.y + rect.top * dpr),
        right: Math.ceil(origin.x + rect.right * dpr), bottom: Math.ceil(origin.y + rect.bottom * dpr)};
    }
  };
}
