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

export function createPetMenu({configure, scan, onUnmute, quit, getBehavior, setBehavior, openZone, getPropBoxVisible, setPropBoxVisible}) {
  const menu = document.getElementById('petMenu');
  const mute = document.getElementById('menuMute');
  const stay = document.getElementById('menuStay');
  const follow = document.getElementById('menuFollow');
  const zoneBtn = document.getElementById('menuZone');
  const propBoxBtn = document.getElementById('menuPropBox');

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
    if (propBoxBtn) {
      propBoxBtn.hidden = !setPropBoxVisible;
      propBoxBtn.setAttribute('aria-checked', String(getPropBoxVisible?.() !== false));
    }
  }

  document.getElementById('menuSettings').onclick = () => { close(); configure(); };
  document.getElementById('menuQuit').onclick = () => { close(); quit(); };
  if (zoneBtn) zoneBtn.onclick = () => { close(); openZone?.(); };
  if (propBoxBtn) {
    propBoxBtn.onclick = () => {
      const next = getPropBoxVisible?.() === false;
      setPropBoxVisible?.(next);
      syncZone();
    };
  }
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

export function createBallMenu({getBall, setBall, removeBall}) {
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
      const prev = getBall?.() ?? {ballType: 'yarn', colorIdx: 0, visible: true};
      const colorIdx = id === 'bouncy'
        ? (prev.ballType === 'bouncy' ? (prev.colorIdx + 1) % 5 : prev.colorIdx)
        : prev.colorIdx;
      setBall?.({ballType: id, colorIdx, visible: true});
      sync();
      close();
    };
    menu.appendChild(button);
    buttons.set(id, button);
  }
  if (removeBall) {
    const divider = document.createElement('div');
    divider.className = 'menu-divider';
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'menu-quit';
    removeBtn.innerHTML = `<svg class="menu-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6h11"/><path d="M8 6V4.4h4V6"/><path d="M6.2 6l.7 9.6a1 1 0 0 0 1 .9h4.2a1 1 0 0 0 1-.9L13.8 6"/></svg>移除玩具球`;
    removeBtn.onclick = () => {
      close();
      removeBall();
    };
    menu.append(divider, removeBtn);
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

export function createBoxMenu({dropFood, startFoodDrag, spawnBall, spawnAllBalls, getBall, hideBox}) {
  const menu = document.getElementById('boxMenu');
  if (!menu) {
    return {open() {}, close() {}, get visible() { return false; }, screenBounds() { return null; }};
  }

  function close() { menu.hidden = true; }

  const foodBtn = document.createElement('button');
  foodBtn.type = 'button';
  foodBtn.className = 'prop-food-btn';
  foodBtn.innerHTML = `<svg class="menu-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 11.5h13l-1.4 4.5H4.9z"/><path d="M6.5 9.5c.4-1.6 1.8-2.5 3.5-2.5s3.1.9 3.5 2.5"/></svg>投放美食`;
  foodBtn.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !startFoodDrag) return;
    event.preventDefault();
    startFoodDrag(event);
  });
  foodBtn.onclick = () => {
    if (startFoodDrag) return;
    close();
    dropFood?.();
  };

  const div1 = document.createElement('div');
  div1.className = 'menu-divider';

  const ballHeader = document.createElement('div');
  ballHeader.className = 'prop-drawer-header';
  const ballTitle = document.createElement('span');
  ballTitle.className = 'prop-drawer-title';
  ballTitle.textContent = '取出玩具球';
  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'prop-all-btn';
  allBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="13.5" cy="6.5" r="2.5"/><circle cx="6.5" cy="13.5" r="2.5"/><circle cx="13.5" cy="13.5" r="2.5"/></svg>全部取出`;
  allBtn.onclick = () => {
    close();
    spawnAllBalls?.(DESKTOP_BALL_OPTIONS.map((o, i) => ({ballType: o.id, colorIdx: i % 5, visible: true})));
  };
  ballHeader.append(ballTitle, allBtn);

  const ballGrid = document.createElement('div');
  ballGrid.className = 'prop-ball-grid';
  for (const {id, swatch} of DESKTOP_BALL_OPTIONS) {
    const spec = BALL_TYPES[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'prop-ball-chip';
    btn.innerHTML = `<span class="ball-dot" style="background:${swatch}" aria-hidden="true"></span>${spec.label}`;
    btn.onclick = () => {
      const prev = getBall?.() ?? {ballType: 'yarn', colorIdx: 0};
      const colorIdx = id === 'bouncy' ? (prev.colorIdx + 1) % 5 : prev.colorIdx;
      close();
      spawnBall?.({ballType: id, colorIdx, visible: true});
    };
    ballGrid.appendChild(btn);
  }

  const div2 = document.createElement('div');
  div2.className = 'menu-divider';
  const hideBtn = document.createElement('button');
  hideBtn.type = 'button';
  hideBtn.className = 'menu-quit';
  hideBtn.innerHTML = `<svg class="menu-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10s2.8-4.5 7-4.5S17 10 17 10s-2.8 4.5-7 4.5S3 10 3 10z"/><path d="M4 16 16 4"/></svg>隐藏箱子`;
  hideBtn.onclick = () => {
    close();
    hideBox?.();
  };

  menu.replaceChildren(foodBtn, div1, ballHeader, ballGrid, div2, hideBtn);

  document.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });

  return {
    open(anchorX, anchorY, bounds) {
      menu.hidden = false;
      menu.style.width = Math.min(204, bounds.right - bounds.left - 16) + 'px';
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      const left = clamp(anchorX - width * 0.5, bounds.left + 8, Math.max(bounds.left + 8, bounds.right - width - 8));
      const above = anchorY - height - 48;
      const top = above >= bounds.top + 8
        ? above
        : clamp(anchorY + 48, bounds.top + 8, Math.max(bounds.top + 8, bounds.bottom - height - 8));
      menu.style.left = left + 'px';
      menu.style.top = top + 'px';
    },
    close,
    get visible() { return !menu.hidden; },
    screenBounds(origin, dpr) {
      return menuScreenBounds(menu, origin, dpr);
    }
  };
}
