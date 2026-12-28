import {clamp} from '../engine/math.js';
import {BALL_TYPES} from '../lan/balls.js';
import {sfx} from '../lan/sfx.js';

function positionMenu(menu, x, y, bounds, maxWidth = 214) {
  menu.style.width = Math.min(maxWidth, bounds.right - bounds.left - 16) + 'px';
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  const left = x + width <= bounds.right - 8 ? x : x - width;
  const top = y + height <= bounds.bottom - 8 ? y : y - height;
  menu.style.left = clamp(left, bounds.left + 8, Math.max(bounds.left + 8, bounds.right - width - 8)) + 'px';
  menu.style.top = clamp(top, bounds.top + 8, Math.max(bounds.top + 8, bounds.bottom - height - 8)) + 'px';
}

function menuScreenBounds(menu, origin, dpr) {
  if (menu.hidden) return null;
  const rect = menu.getBoundingClientRect();
  return {left: Math.floor(origin.x + rect.left * dpr), top: Math.floor(origin.y + rect.top * dpr),
    right: Math.ceil(origin.x + rect.right * dpr), bottom: Math.ceil(origin.y + rect.bottom * dpr)};
}

export function createPetMenu({configure, feed, scan, onUnmute, quit, getBehavior, setBehavior, openZone}) {
  const menu = document.getElementById('petMenu');
  const feedBtn = document.getElementById('menuFeed');
  const mute = document.getElementById('menuMute');
  const stay = document.getElementById('menuStay');
  const follow = document.getElementById('menuFollow');
  const zoneBtn = document.getElementById('menuZone');

  function position(x, y, bounds) {
    positionMenu(menu, x, y, bounds, 214);
  }

  function close() { menu.hidden = true; }
  function syncMute() { mute.setAttribute('aria-checked', String(sfx.isMuted())); }
  function syncBehavior() {
    const mode = getBehavior?.() ?? {};
    stay?.setAttribute('aria-checked', String(Boolean(mode.stayInPlace)));
    follow?.setAttribute('aria-checked', String(mode.followMouse !== false));
  }
  function syncZone() {
    if (zoneBtn) zoneBtn.hidden = !openZone;
  }

  if (feedBtn) feedBtn.onclick = () => { close(); feed?.(); };
  document.getElementById('menuSettings').onclick = () => { close(); configure(); };
  document.getElementById('menuQuit').onclick = () => { close(); quit(); };
  if (zoneBtn) zoneBtn.onclick = () => { close(); openZone?.(); };
  if (stay) {
    stay.onclick = () => {
      const mode = getBehavior?.() ?? {stayInPlace: false, followMouse: true};
      const nextStay = !mode.stayInPlace;
      setBehavior?.({stayInPlace: nextStay, followMouse: nextStay ? false : mode.followMouse});
      syncBehavior();
    };
  }
  if (follow) {
    follow.onclick = () => {
      const mode = getBehavior?.() ?? {stayInPlace: false, followMouse: true};
      const nextFollow = mode.followMouse === false;
      setBehavior?.({stayInPlace: nextFollow ? false : mode.stayInPlace, followMouse: nextFollow});
      syncBehavior();
    };
  }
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
      syncBehavior();
      syncZone();
      menu.hidden = false;
      position(x, y, bounds);
    },
    close,
    get visible() { return !menu.hidden; },
    screenBounds(origin, dpr) {
      return menuScreenBounds(menu, origin, dpr);
    }
  };
}

const DESKTOP_BALL_OPTIONS = [
  {id: 'yarn', swatch: '#f49ca6'},
  {id: 'soccer', swatch: '#eef3f8'},
  {id: 'tennis', swatch: '#d2e84b'},
  {id: 'baseball', swatch: '#fcf8f0'},
  {id: 'bouncy', swatch: '#5ec4f2'}
];

export function createBallMenu({getBall, setBall}) {
  const menu = document.getElementById('ballMenu');
  const buttons = new Map();

  function close() { menu.hidden = true; }
  function sync() {
    const current = getBall?.()?.ballType ?? 'yarn';
    for (const [id, button] of buttons) {
      button.setAttribute('aria-checked', String(id === current));
    }
  }

  for (const {id, swatch} of DESKTOP_BALL_OPTIONS) {
    const spec = BALL_TYPES[id];
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'menuitemradio');
    button.setAttribute('aria-checked', 'false');
    button.innerHTML = `<span class="ball-dot" style="background:${swatch}" aria-hidden="true"></span>${spec.label}<span class="menu-check" aria-hidden="true">✓</span>`;
    button.onclick = () => {
      const prev = getBall?.() ?? {ballType: 'yarn', colorIdx: 0};
      const colorIdx = id === 'bouncy'
        ? (prev.ballType === 'bouncy' ? (prev.colorIdx + 1) % 5 : prev.colorIdx)
        : prev.colorIdx;
      setBall?.({ballType: id, colorIdx});
      sync();
      close();
    };
    menu.appendChild(button);
    buttons.set(id, button);
  }

  document.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });

  return {
    open(x, y, bounds) {
      sync();
      menu.hidden = false;
      positionMenu(menu, x, y, bounds, 168);
    },
    close,
    get visible() { return !menu.hidden; },
    screenBounds(origin, dpr) {
      return menuScreenBounds(menu, origin, dpr);
    }
  };
}
