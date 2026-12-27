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
    const state = window.qa = {visible: false, paused: false, x: -1000, y: 400, frames: 0, scans: 0, opens: []};
    window.qaRoster = count => {
      const enabled = Array.from({length: count}, (_, slot) => slot ? 'test-'+slot : 'main');
      const key = 'TerryPet.desktop.roster.v1';
      localStorage.setItem(key, JSON.stringify({pets: enabled.map(id => ({id})), enabled, size: 100}));
      dispatchEvent(new StorageEvent('storage', {key}));
    };
    window.qaRoster(5);
    window.__TAURI__ = {core: {async invoke(command, args) {
      if (command === 'render_mode') return 'single';
      if (command === 'show_pet') { state.visible = true; return; }
      if (command === 'open_settings') { state.opens.push(args.slot); return; }
      if (command === 'find_screen_circle') {
        state.scans++;
        if (state.scans !== 1) return null;
        return {x: args.request.x + 45, y: args.request.y + 20, radius: 16,
          texture_size: 16, texture: btoa(String.fromCharCode(180, 110, 70).repeat(256))};
      }
      assertOverlay(args);
      state.last = args;
      state.frames++;
      return {ready: true, visible: state.visible, paused: state.paused, cursor_x: state.x, cursor_y: state.y,
        displays: [display], typing_rate: 0, typing_active: false, music_playing: false,
        overlay: display, dismiss_menu: false, grabbable: false, configurable: false};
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
  await page.evaluate(() => qaRoster(1));
  await page.waitForFunction(() => qa.last?.pets?.length === 1 && document.querySelectorAll('.desktop-sprite').length === 2);
  const circle = await area('context');
  await page.mouse.click(circle.x, circle.y, {button: 'right'});
  await page.locator('#menuScan').click();
  await page.waitForFunction(() => qa.scans >= 1, null, {timeout: 17000});
  await page.waitForFunction(() => document.querySelectorAll('.desktop-sprite:not([hidden])').length === 3, null, {timeout: 15000});
  await page.evaluate(() => { qa.paused = true; });
  await page.waitForFunction(() => document.querySelectorAll('.desktop-sprite:not([hidden])').length === 2);
  assert.deepEqual(errors, []);
  console.log('Overlay smoke passed: five pets, negative coordinates at 150%, menu slot, grab, yarn, roster removal, textured screen toy, pause.');
} finally {
  await browser.close();
}
