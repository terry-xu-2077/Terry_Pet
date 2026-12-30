import {furniture} from '../behavior/antics/furniture.js';
import {drawFurniture} from './furniture-draw.js';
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

export function createPetMenu({configure, scan, onUnmute, quit, getBehavior, setBehavior, openZone, quietMode, getPropBoxVisible, setPropBoxVisible}) {
  const menu = document.getElementById('petMenu');
  const mute = document.getElementById('menuMute');
  const stay = document.getElementById('menuStay');
  const follow = document.getElementById('menuFollow');
  const quiet = document.getElementById('menuQuiet');
  if (quiet) {
    quiet.hidden = !quietMode;
    quiet.onclick = () => {
      quietMode.toggle();
      syncZone();
    };
  }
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
    if (quietMode) quiet.setAttribute('aria-checked',String(quietMode.enabled()));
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

// Open-source Tabler Icons (MIT, 24x24, stroke-width 2) matching src/desktop/icons/*.svg.
const TABLER = {
  soup: '<svg class="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11h16a1 1 0 0 1 1 1v.5c0 1.5 -2.517 5.573 -4 6.5v1a1 1 0 0 1 -1 1h-8a1 1 0 0 1 -1 -1v-1c-1.687 -1.054 -4 -5 -4 -6.5v-.5a1 1 0 0 1 1 -1z"/><path d="M12 4a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2"/><path d="M16 4a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2"/><path d="M8 4a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2"/></svg>',
  eyeOff: '<svg class="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.585 10.587a2 2 0 0 0 2.829 2.828"/><path d="M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87"/><path d="M3 3l18 18"/></svg>',
  power: '<svg class="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 6a7.75 7.75 0 1 0 10 0"/><path d="M12 4v8"/></svg>',
  gridAdd: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M14 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M4 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z"/><path d="M14 17h6m-3 -3v6"/></svg>',
  packageImport: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21l-8 -4.5v-9l8 -4.5l8 4.5v4.5"/><path d="M12 12l8 -4.5"/><path d="M12 12v9"/><path d="M12 12l-8 -4.5"/><path d="M22 18h-7"/><path d="M18 15l-3 3l3 3"/></svg>'
};

const DESKTOP_BALL_OPTIONS = [
  {id: 'yarn'},
  {id: 'soccer'},
  {id: 'tennis'},
  {id: 'baseball'},
  {id: 'bouncy'}
];

export function createBoxMenu({furnishings, dropFood, startFoodDrag, toggleBall, spawnAllBalls, stowAllBalls, getActiveBallTypes, boxVisible, toggleBox, configure, quit}) {
  const menu = document.getElementById('boxMenu');
  if (!menu) {
    return {open() {}, close() {}, sync() {}, get visible() { return false; }, screenBounds() { return null; }};
  }

  function close() { menu.hidden = true; }

  const foodBtn = document.createElement('button');
  foodBtn.type = 'button';
  foodBtn.className = 'prop-food-btn';
  foodBtn.innerHTML = `${TABLER.soup}投放美食`;
  foodBtn.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !startFoodDrag) return;
    event.preventDefault();
    startFoodDrag(event);
  });
  foodBtn.onclick = event => {
    if (startFoodDrag && event.detail) return;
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
  allBtn.onclick = () => {
    const active = getActiveBallTypes?.() ?? new Set();
    if (active.size >= DESKTOP_BALL_OPTIONS.length) {
      stowAllBalls?.();
    } else {
      spawnAllBalls?.(DESKTOP_BALL_OPTIONS.map((o, i) => ({ballType: o.id, colorIdx: i % 5, visible: true})));
    }
    sync();
  };
  ballHeader.append(ballTitle, allBtn);

  const ballGrid = document.createElement('div');
  ballGrid.className = 'prop-ball-grid';
  const chips = new Map();
  for (const {id} of DESKTOP_BALL_OPTIONS) {
    const spec = BALL_TYPES[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'prop-ball-chip';
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = `<span class="ball-dot" data-ball="${id}" aria-hidden="true"></span>${spec.label}`;
    btn.onclick = () => {
      toggleBall?.(id);
      sync();
    };
    ballGrid.appendChild(btn);
    chips.set(id, btn);
  }

  const shelf=document.createElement('div');
  shelf.className='furniture-shelf';
  const heading=document.createElement('div');
  heading.className='prop-drawer-header';
  heading.innerHTML='<span class="prop-drawer-title">宠物用品 · 再点收回</span>';
  if (furnishings) for (const [id,spec] of Object.entries(furniture)) {
    const button=document.createElement('button');
    button.type='button';
    button.dataset.furniture=id;
    button.title=spec.label+' · '+spec.name;
    const icon=document.createElement('canvas');
    icon.width=96; icon.height=68;
    icon.setAttribute('aria-hidden','true');
    const scale= Math.min(42/spec.rx,30/spec.ry);
    for (const front of [false,true]) drawFurniture(icon.getContext('2d'),id,48,34-spec.cy*scale,scale,NaN,front);
    button.append(icon,spec.label);
    button.onclick=()=>{furnishings.toggle(id); sync();};
    shelf.append(button);
  }
  function sync() {
    hideBtn.innerHTML = boxVisible?.() === false ? `${TABLER.packageImport}显示箱子` : `${TABLER.eyeOff}隐藏箱子`;
    for (const b of shelf.children) b.setAttribute('aria-pressed',String(furnishings.items.some(f=>f.id===b.dataset.furniture)));
    const active = getActiveBallTypes?.() ?? new Set();
    for (const [id, btn] of chips) {
      btn.setAttribute('aria-pressed', String(active.has(id)));
    }
    const allOut = active.size >= DESKTOP_BALL_OPTIONS.length;
    allBtn.innerHTML = allOut
      ? `${TABLER.packageImport}全部收回`
      : `${TABLER.gridAdd}全部取出`;
  }

  const div2 = document.createElement('div');
  div2.className = 'menu-divider';
  const hideBtn = document.createElement('button');
  hideBtn.type = 'button';
  hideBtn.onclick = () => { toggleBox?.(); sync(); };

  const items = [foodBtn, div1, ...(furnishings?[heading,shelf]:[]), ballHeader, ballGrid, div2, hideBtn];
  if (configure) {
    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.replaceChildren(...Array.from(document.getElementById('menuSettings').childNodes, n => n.cloneNode(true)));
    settingsBtn.onclick = configure;
    items.push(settingsBtn);
  }
  if (quit) {
    const div3 = document.createElement('div');
    div3.className = 'menu-divider';
    const quitBtn = document.createElement('button');
    quitBtn.type = 'button';
    quitBtn.className = 'menu-quit';
    quitBtn.innerHTML = TABLER.power;
    quitBtn.append(document.getElementById('menuQuit').textContent.trim());
    quitBtn.onclick = quit;
    items.push(div3, quitBtn);
  }

  menu.replaceChildren(...items);

  document.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });

  return {
    open(anchorX, anchorY, bounds) {
      sync();
      menu.hidden = false;
      menu.style.maxHeight=Math.max(100,bounds.bottom-bounds.top-16)+'px';
      menu.style.width = Math.min(220, bounds.right - bounds.left - 16) + 'px';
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
    sync,
    get visible() { return !menu.hidden; },
    screenBounds(origin, dpr) {
      return menuScreenBounds(menu, origin, dpr);
    }
  };
}
