import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

execFileSync(process.execPath, ['scripts/build-desktop.mjs'], {stdio: 'inherit'});
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
const page = await browser.newPage({viewport: {width: 1920, height: 900}, deviceScaleFactor: 1.5});
const errors = [];
await page.route('http://terrypet.test/**', route => {
  const pathname = new URL(route.request().url()).pathname;
  return route.fulfill({path: fileURLToPath(new URL('../work/desktop' + pathname, import.meta.url))});
});
try {
  page.on('pageerror', e => errors.push(e));
  page.on('console', message => { if (message.type() === 'error') errors.push(new Error(message.text())); });
  await page.addInitScript(() => {
    const display = {left: -1920, right: 960, top: -100, bottom: 1250, workLeft: -1920, workRight: 960,
      workTop: -100, workBottom: 1200, scale: 1.5};
    const state = window.qa = {visible: false, paused: false, x: -1000, y: 400, frames: 0, scans: 0, opens: [], quit: false, saved: false, typing: false};
    window.qaRoster = count => {
      const enabled = Array.from({length: count}, (_, slot) => slot ? 'test-'+slot : 'main');
      const key = 'TerryPet.desktop.roster.v1';
      localStorage.setItem(key, JSON.stringify({pets: enabled.map(id => ({id})), enabled, size: 100}));
      dispatchEvent(new StorageEvent('storage', {key}));
    };
    window.qaRoster(5);
    const legacy = new URL(location.href).searchParams.get('renderer') === 'legacy';
    window.__TAURI__ = {event: {listen: async () => {}},
      webviewWindow: {getCurrentWebviewWindow: () => ({label: 'pet'})},
      core: {async invoke(command, args) {
      if (command === 'render_mode') return legacy ? 'legacy' : 'single';
      if (command === 'sync_pets') return;
      if (command === 'quit_desktop') { state.quit = true; return; }
      if (command === 'settings_visible') return true;
      if (command === 'settings_target') return 0;
      if (command === 'close_settings') { state.saved = true; return; }
      if (command === 'show_pet') { state.visible = true; return; }
      if (command === 'open_settings') { state.opens.push(args.slot); return; }
      if (command === 'find_screen_circle') {
        state.scans++;
        if (state.scans !== 1) return null;
        return {x: args.request.x + 45, y: args.request.y + 20, radius: 16,
          texture_size: 16, texture: btoa(String.fromCharCode(180, 110, 70).repeat(256))};
      }
      if (!legacy) assertOverlay(args);
      state.last = args;
      state.frames++;
      const point = legacy ? args.petPoint : args.pets[0]?.point;
      const input = state.typing && point ? {
        bounds: {left: point.x - 100, right: point.x + 100, top: point.y - 25, bottom: point.y + 25},
        caret: {x: point.x, y: point.y}
      } : null;
      return {ready: true, visible: state.visible, paused: state.paused, cursor_x: state.x, cursor_y: state.y,
        displays: [display], typing_rate: state.typing ? 4 : 0, typing_active: state.typing,
        text_input: args.sampleForeground ? input : null, music_playing: false,
        overlay: display, dismiss_menu: false, grabbable: false, configurable: false, peers: [], yarn_events: []};
    }}};
    function assertOverlay(args) {
      if (!Array.isArray(args.pets)) throw new Error('Expected one shared overlay frame');
    }
  });
  await page.goto('http://terrypet.test/index.html');
  await page.waitForFunction(() => window.qa.last?.pets?.length === 5 && document.querySelectorAll('.desktop-sprite').length === 6);
  assert.equal(await page.locator('#pet').evaluate(el => el.width), 300);
  assert.ok(await page.locator('.desktop-sprite').evaluateAll(nodes => nodes.every(el =>
    el.getContext('2d').getImageData(0, 0, el.width, el.height).data.some((alpha, i) => i % 4 === 3 && alpha > 200))));
  assert.equal(await page.locator('.desktop-sprite').evaluateAll(nodes => nodes.filter(el => el.width >= 500).length), 5);
  async function area(key, slot = 0) {
    return page.evaluate(([key, slot]) => {
      const area = key === 'yarnArea' ? qa.last.yarnArea : qa.last.pets[slot][key];
      return {x: (area.x + 1920) / 1.5, y: (area.y + 100) / 1.5};
    }, [key, slot]);
  }
  const chosen = await area('context', 2);
  await page.mouse.click(chosen.x, chosen.y, {button: 'right'});
  await page.locator('#menuSettings').click();
  assert.deepEqual(await page.evaluate(() => qa.opens), [2]);
  const grab = await area('grab');
  await page.mouse.move(grab.x, grab.y);
  await page.mouse.down();
  await page.waitForFunction(() => qa.last.dragging === true);
  await page.evaluate(({x,y}) => {qa.x = x * 1.5 - 1920 + 60; qa.y = y * 1.5 - 100 + 80;}, grab);
  await page.waitForFunction(() => qa.last.pets[0].point?.airborne);
  await page.mouse.up();
  await page.waitForFunction(() => !qa.last.dragging);
  const yarn = await area('yarnArea');
  await page.mouse.move(yarn.x, yarn.y);
  await page.mouse.down();
  await page.waitForFunction(() => qa.last.dragging === true);
  await page.evaluate(({x,y}) => {qa.x = x * 1.5 - 1920 + 80; qa.y = y * 1.5 - 100 + 20;}, yarn);
  await page.waitForFunction(x => Math.abs(qa.last.yarnArea.x - (x * 1.5 - 1920)) > 40, yarn.x);
  await page.mouse.up();
  await page.waitForFunction(() => !qa.last.dragging);
  await page.waitForFunction(() => {
    const cue = qa.last.yarn?.cue;
    return Boolean(cue && cue.id > 0 && cue.striker === null);
  });
  await page.evaluate(() => qaRoster(1));
  await page.waitForFunction(() => qa.last?.pets?.length === 1 && document.querySelectorAll('.desktop-sprite').length === 2);
  const circle = await area('context');
  await page.mouse.click(circle.x, circle.y, {button: 'right'});
  await page.locator('#menuScan').click();
  await page.waitForFunction(() => qa.scans >= 1, null, {timeout: 17000});
  await page.waitForFunction(() => document.querySelectorAll('.desktop-sprite:not([hidden])').length === 3, null, {timeout: 15000});
  await page.evaluate(() => { qa.paused = true; });
  await page.waitForFunction(() => document.querySelectorAll('.desktop-sprite:not([hidden])').length === 2);
  const pausedPet = await area('context');
  await page.mouse.click(pausedPet.x, pausedPet.y, {button: 'right'});
  await page.locator('#menuQuit').click();
  assert.equal(await page.evaluate(() => qa.quit), true);

  const petIsVisible = () => page.locator('.desktop-sprite').evaluateAll(nodes =>
    nodes.some(node => !node.hidden && node.width >= 500));
  await page.evaluate(() => { qa.paused = false; qa.typing = true; });
  await page.waitForFunction(() => qa.last?.pets[0]?.point && qa.last.pets[0].grab === null);
  assert.ok(await petIsVisible(),
    'The pet remains visible while overlapping a focused input and its grab area is disabled');
  await page.evaluate(() => { qa.typing = false; });
  await page.waitForFunction(() => qa.last?.pets[0]?.grab);
  await page.evaluate(() => { qa.typing = true; });
  await page.waitForFunction(() => qa.last?.pets[0]?.point && qa.last.pets[0].grab === null);
  assert.ok(await petIsVisible(),
    'Resuming typing must not hide the pet again');

  await page.setViewportSize({width: 360, height: 300});
  await page.goto('http://terrypet.test/index.html?renderer=legacy');
  await page.waitForFunction(() => qa.last?.petPoint && qa.last.grabArea);
  await page.evaluate(() => { qa.typing = true; });
  await page.waitForFunction(() => qa.last?.petPoint && qa.last.grabArea === null);
  assert.ok(await page.locator('#pet').evaluate(canvas =>
    canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value, i) => i % 4 === 3 && value > 200)),
  'The legacy pet canvas still contains the pet while its grab area is disabled');

  await page.setViewportSize({width: 1080, height: 740});
  await page.goto('http://terrypet.test/settings.html');
  await page.getByRole('heading', {name: '性格与能力'}).waitFor();
  const sliders = page.locator('.trait-card input[type=range]');
  assert.equal(await sliders.count(), 7);
  const balances = page.locator('#desktopTraitBalance');
  const initial = await sliders.evaluateAll(nodes => nodes.map(node => Number(node.value)));
  const setPoints = async (name, points) => {
    await page.getByRole('slider', {name}).evaluate((input, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', {bubbles: true}));
    }, points);
  };
  for (const name of ['话痨程度', '活泼贪玩', '慵懒爱睡', '追球执着', '粘人度', '敏捷', '耐力']) {
    await setPoints(name, 10);
  }
  const capped = await sliders.evaluateAll(nodes => nodes.map(node => Number(node.value)));
  assert.equal(capped.reduce((sum, points) => sum + points, 0), 40);
  assert.equal(await balances.textContent(), '剩余 0 / 40 点');
  await page.getByRole('button', {name: '恢复默认'}).click();
  assert.deepEqual(await sliders.evaluateAll(nodes => nodes.map(node => Number(node.value))), initial);
  await setPoints('话痨程度', 1);
  await setPoints('粘人度', 7);
  await setPoints('敏捷', 6);
  await setPoints('耐力', 6);
  await page.getByRole('button', {name: '保存并返回'}).click();
  await page.waitForFunction(() => qa.saved);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('TerryPet.desktop.profile.v1')));
  assert.deepEqual([saved.personality.clingy, saved.personality.agility, saved.personality.endurance], [0.7, 0.6, 0.6]);
  assert.deepEqual(errors, []);
  console.log('Overlay smoke passed: five pets, negative coordinates at 150%, menu slot, grab, yarn, roster removal, textured screen toy, pause, quit, focused-input visibility in both modes, and trait allocation.');
} finally {
  await browser.close();
}
