import {desktopYarnBounds} from './yarn-play.js';
import {clamp, wrapAngle} from '../engine/math.js';

const MIN_RADIUS = 9;
const maxRadius = duck => duck ? 19 : 22;

export function screenToyCracks(health, maximum) {
  if (health * 2 > maximum) return 0;
  return 1 + Math.floor((0.5 - health / maximum) * 6);
}

export function createScreenToy(invoke, onStatus, random = Math.random) {
  let prop, ignored, queued = false, scanning = false;
  let nextScan = 11;
  let scanGeneration = 0;
  let lastUpdate;
  let lastVisual;
  let pendingFrame;
  let painting = false;
  let shown = false;
  let dragOffset = null;
  let dragTrail = [];
  const interestThreshold = 0.35;
  let interestValue = 0;
  let interested = false;
  let enabled = globalThis.localStorage?.getItem('terrypet.circleToy') === '1';

  function setEnabled(value, scanNow = true) {
    enabled = Boolean(value);
    if (enabled) queued = scanNow;
    else {
      queued = false;
      clear();
    }
  }

  async function flush() {
    painting = true;
    try {
      while (pendingFrame !== undefined) {
        const visual = pendingFrame;
        pendingFrame = undefined;
        if (!await invoke('paint_screen_prop', {visual}) && visual) {
          prop = null;
          shown = false;
        }
      }
    } catch (error) {
      console.error(error);
      prop = null;
      shown = false;
    } finally {
      painting = false;
    }
  }

  function updateWindow(visual) {
    pendingFrame = visual;
    if (!painting) void flush();
  }

  function clear() {
    if (scanning) scanGeneration++;
    prop = null;
    dragOffset = null;
    dragTrail = [];
    interestValue = 0;
    interested = false;
    if (shown) updateWindow(null);
    shown = false;
    lastVisual = undefined;
  }

  function clampToScreen(x, y) {
    const scale = prop.screen?.scale ?? 1;
    const {leftX, width, topY, bottomY, ballMargin} = desktopYarnBounds(prop.screen, scale);
    const margin = Math.min(width / 2, Math.max(prop.radius, ballMargin));
    const minX = leftX + margin, maxX = leftX + width - margin;
    const minY = Math.max(topY, (prop.screen.workTop ?? prop.screen.top) + prop.radius);
    const maxY = Math.max(minY, Math.min(bottomY, (prop.screen.workBottom ?? prop.screen.bottom) - prop.radius));
    return {x: clamp(x, minX, maxX), y: clamp(y, minY, maxY)};
  }

  function hitArea() {
    if (!prop || !shown || prop.phase === 'broken') return null;
    const r = Math.max(18, prop.radius * 1.2);
    return {x: prop.x, y: prop.y - (prop.height || 0), rx: r, ry: r};
  }

  function handlePointer({phase, x, y, now = performance.now(), time = lastUpdate ?? 0}) {
    if (!prop || prop.phase === 'broken') return false;
    if (phase === 'start') {
      if (!shown) return false;
      dragOffset = {x: prop.x - x, y: prop.y - y};
      dragTrail = [{x: prop.x, y: prop.y, t: now}];
      prop.phase = 'held';
      prop.vx = 0;
      prop.vy = 0;
      prop.liftSpeed = 0;
      prop.height = Math.max(prop.height || 0, 8);
      prop.struck = false;
      prop.expires = Math.max(prop.expires, time + 18);
      paint(time);
      return true;
    }
    if (prop.phase !== 'held') return false;
    const target = clampToScreen(x + (dragOffset?.x ?? 0), y + (dragOffset?.y ?? 0));
    if (phase === 'move') {
      const dx = target.x - prop.x;
      prop.angle += dx / Math.max(10, prop.radius);
      prop.x = target.x;
      prop.y = target.y;
      dragTrail.push({x: prop.x, y: prop.y, t: now});
      while (dragTrail.length > 2 && now - dragTrail[0].t > 120) dragTrail.shift();
      paint(time);
      return true;
    }
    // Release or cancel: launch with velocity from recent pointer trail.
    prop.x = target.x;
    prop.y = target.y;
    let vx = 0, vy = 0;
    if (phase === 'release' && dragTrail.length >= 2) {
      const first = dragTrail[0];
      const last = dragTrail[dragTrail.length - 1];
      const span = Math.max(0.016, (last.t - first.t) / 1000);
      const scale = prop.screen?.scale ?? 1;
      vx = (last.x - first.x) / span;
      vy = (last.y - first.y) / span;
      const spd = Math.hypot(vx, vy);
      const maxSpd = 920 * scale;
      if (spd > maxSpd) {
        vx *= maxSpd / spd;
        vy *= maxSpd / spd;
      }
    }
    dragOffset = null;
    dragTrail = [];
    prop.phase = 'rolling';
    prop.elapsed = 0.45;
    prop.vx = vx;
    prop.vy = vy;
    prop.liftSpeed = Math.min(160 * (prop.screen?.scale ?? 1), Math.hypot(vx, vy) * 0.24);
    if (Math.hypot(vx, vy) > 40) {
      interestValue = Math.max(interestValue, 0.85);
      interested = true;
    }
    paint(time);
    return true;
  }

  function request() {
    queued = true;
  }

  function scan(actor, time, duck, scale, screen) {
    const generation = scanGeneration;
    const manual = queued;
    queued = false;
    scanning = true;
    nextScan = time + 15;
    void Promise.resolve(invoke('find_screen_circle', {request: {
      x: actor.x, y: actor.y, scale, maxRadius: maxRadius(duck) * scale,
      preferred: manual, ignored: manual ? null : ignored ?? null
    }})).then(circle => {
      if (generation !== scanGeneration) return;
      if (!circle) {
        if (manual) onStatus('附近没找到能拍动的圆形');
        return;
      }
      const size = clamp((circle.radius / scale - MIN_RADIUS) / (maxRadius(duck) - MIN_RADIUS));
      const health = 3 + Math.round(size * 4);
      prop = {...circle, screen, health, maxHealth: health, expires: time + 10 + 50 * random(),
        phase: 'approach', elapsed: 0, vx: 0, vy: 0, height: 0, angle: 0};
      interestValue = 0;
      interested = false;
      ignored = [circle.x, circle.y, circle.radius + 15 * scale];
    }).catch(error => {
      console.error(error);
      if (manual) onStatus('暂时无法读取桌面');
    }).finally(() => {
      scanning = false;
    });
  }

  function advance(dt, actor, {allow, automatic, allowScan, active, time, scale, duck, screen, reach:ballReach}) {
    if (!active || !enabled) {
      clear();
      return {};
    }
    if (!prop && !scanning && allow && (queued || automatic && time >= nextScan)) {
      if (queued || !allowScan || allowScan()) scan(actor, time, duck, scale, screen);
      else nextScan = time + 15;
    }
    if (!prop) return {};
    if (prop.phase === 'held') {
      if (time - (lastUpdate ?? -1) >= 1 / 30 - 1e-5) paint(time);
      return {};
    }
    if (prop.phase !== 'broken' && time >= prop.expires) {
      if (!shown) {
        clear();
        return {};
      }
      prop.phase = 'broken';
      prop.elapsed = 0;
      prop.struck = false;
    }
    if (!allow && (prop.phase === 'approach' || prop.phase === 'swat')) {
      if (!shown) clear();
      else {
        prop.phase = 'rolling';
        prop.elapsed = 0.44;
        prop.struck = false;
      }
      return {};
    }
    prop.elapsed += dt;
    const aim = () => {
      const dx = prop.x - actor.x, dy = prop.y - actor.y;
      const distance = Math.hypot(dx, dy);
      const reach = ballReach ? ballReach * scale : 31 * scale + prop.radius * 0.45;
      const ready = distance <= reach + 8 * scale && actor.speed < 11 * scale &&
        Math.abs(wrapAngle(Math.atan2(dx, dy) - actor.yaw)) < 0.38;
      const step = Math.min(230 * scale, Math.max(0, distance - reach + 9 * scale)) / Math.max(distance, 1);
      return {distance, ready, target: distance > reach + 6 * scale ?
        {x: actor.x + dx * step, y: actor.y + dy * step} : null};
    };
    if (prop.phase === 'approach') {
      const guide = aim();
      if (prop.elapsed > 9 || guide.distance >= 600 * scale) {
        clear();
        return {};
      }
      if (guide.ready) {
        prop.phase = 'swat';
        prop.elapsed = 0;
      } else {
        return {active: true, face: prop, target: guide.target};
      }
    }
    if (prop.phase === 'swat' && prop.elapsed >= 0.32) {
      const heading = actor.yaw;
      const drive = clamp(1 - prop.radius / (scale * 25), 0.24, 0.8);
      const speed = (150 + 210 * drive) * scale;
      prop.vx = Math.sin(heading) * speed;
      prop.vy = Math.cos(heading) * speed;
      prop.liftSpeed = (48 + 52 * drive) * scale;
      prop.health = Math.max(0, prop.health - 1);
      prop.phase = prop.health ? 'rolling' : 'broken';
      prop.elapsed = 0;
      prop.struck = true;
      prop.contact = {x:prop.x, y:prop.y};
    }

    if (prop.phase === 'rolling') {
      prop.x += prop.vx * dt;
      prop.y += prop.vy * dt;
      const display = prop.screen;
      if (screen.left === display.left && screen.top === display.top &&
          screen.right === display.right && screen.bottom === display.bottom) prop.screen = screen;
      const {leftX, width, topY, bottomY, ballMargin} = desktopYarnBounds(prop.screen, scale);
      const margin = Math.min(width / 2, Math.max(prop.radius, ballMargin));
      const minX = leftX + margin, maxX = leftX + width - margin;
      const minY = Math.max(topY, (prop.screen.workTop ?? prop.screen.top) + prop.radius);
      const maxY = Math.max(minY, Math.min(bottomY, (prop.screen.workBottom ?? prop.screen.bottom) - prop.radius));
      if (prop.x < minX || prop.x > maxX) prop.vx *= -0.6;
      if (prop.y < minY || prop.y > maxY) prop.vy *= -0.6;
      prop.x = clamp(prop.x, minX, maxX);
      prop.y = clamp(prop.y, minY, maxY);
      prop.angle += dt * Math.hypot(prop.vx, prop.vy) / prop.radius * (prop.vx < 0 ? -1 : 1);
      prop.vx *= Math.exp(-2.15 * dt);
      prop.vy *= Math.exp(-2.15 * dt);
      if (Math.hypot(prop.vx, prop.vy) < 3 * scale) prop.vx = prop.vy = 0;
      if (prop.height || prop.liftSpeed > 0) {
        prop.height = Math.max(0, prop.height + prop.liftSpeed * dt);
        prop.liftSpeed -= 320 * scale * dt;
      }
      const speed = Math.hypot(prop.vx, prop.vy) / scale;
      // A moving prop builds interest; once friction slows it below a roll, interest fades.
      const rate = speed > 40 ? 0.55 + Math.min(1, speed / 260) : -0.5;
      interestValue = clamp(interestValue + rate * dt, 0, 1);
      interested = interested ? interestValue > interestThreshold * 0.6 : interestValue >= interestThreshold;
      if (allow && prop.elapsed >= 0.62 && interested && speed < 165 &&
          prop.height < 2 * scale) {
        const guide = aim();
        if (guide.ready) {
          prop.phase = 'swat';
          prop.elapsed = 0;
          prop.vx = prop.vy = 0;
        } else if (guide.distance < 280 * scale) {
          if (time - (lastUpdate ?? -1) >= 1 / 30 - 1e-5) paint(time);
          return {active: true, face: prop, target:guide.target};
        }
      }
    }

    const {phase, elapsed} = prop;
    if (phase === 'broken' && elapsed >= 0.48) {
      clear();
      return {};
    }
    if (time - (lastUpdate ?? -1) >= 1 / 30 - 1e-5) paint(time);
    return phase === 'swat' ? {active: true, face:prop, job:{phase, elapsed}, strike: null} :
      prop.struck && elapsed < 0.44 ? {active: true, strike: elapsed, contact:prop.contact} : {};
  }

  function paint(time) {
    lastUpdate = time;
    const broken = prop.phase === 'broken';
    const visual = {x: prop.x, y: prop.y, radius: prop.radius,
      angle: prop.angle, lift: prop.height, health: prop.health, max_health: prop.maxHealth,
      break_progress: broken ? clamp(prop.elapsed / 0.48) : null,
      opacity: prop.phase === 'swat' && prop.health === prop.maxHealth ? clamp((prop.elapsed - 0.12) / 0.18) : 1,
      texture_size: shown ? null : prop.texture_size,
      texture: shown ? null : prop.texture};
    const changed = !lastVisual ||
      ['x','y','angle','lift','health','break_progress','opacity'].some(key => lastVisual[key] !== visual[key]);
    if (visual.opacity > 0 && changed) {
      shown = true;
      lastVisual = visual;
      updateWindow(visual);
    }
  }

  return {
    advance, request, setEnabled, clear, hitArea, handlePointer,
    get held() { return prop?.phase === 'held'; },
    get interest() { return prop?.phase === 'rolling' && interested ? interestValue : 0; }
  };
}
