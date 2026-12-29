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
    if (location.pathname === '/index.html' || !localStorage.getItem('TerryPet.desktop.roster.v1')) window.qaRoster(5);
    localStorage.setItem('TerryPet.desktop.propbox.v2', JSON.stringify({visible:false}));
    if (location.pathname === '/index.html') {
      localStorage.setItem('TerryPet.desktop.profile.v1', JSON.stringify({
        animalId:'frog', username:'QA', petName:'团子', pointBudget:20, outfit:{head:'straw', neck:'bell', face:'glasses'}
      }));
    }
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
  assert.deepEqual(await page.evaluate(() => qa.last.pets.map(p => p.point.pet_id)),
    ['main','test-1','test-2','test-3','test-4']);
  assert.equal(await page.evaluate(() => qa.last.pets[0].point.species),'青蛙');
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
  assert.equal(await page.evaluate(() => qa.last.petPoint.pet_id),'main');
  assert.ok(await page.evaluate(() => Boolean(qa.last.petPoint.species)));
  await page.evaluate(() => { qa.typing = true; });
  await page.waitForFunction(() => qa.last?.petPoint && qa.last.grabArea === null);
  assert.ok(await page.locator('#pet').evaluate(canvas =>
    canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value, i) => i % 4 === 3 && value > 200)),
  'The legacy pet canvas still contains the pet while its grab area is disabled');

  await page.evaluate(() => localStorage.removeItem('TerryPet.desktop.profile.v1'));
  await page.setViewportSize({width: 1080, height: 740});
  await page.goto('http://terrypet.test/settings.html');
  await page.getByRole('heading', {name: '性格与能力'}).waitFor();
  await page.evaluate(() => {
    const participants = [{id:'main',species:'青蛙'},{id:'test-1',species:'猫'}];
    const group = {count:2,firstAt:1,lastAt:2,participants};
    localStorage.setItem('TerryPet.desktop.antics.v1', JSON.stringify({version:1,recent:[],
      events:{tailHunt:{count:2,groups:{'["main","test-1"]':group}}}}));
  });
  const frequency = page.locator('#anticPercent');
  assert.equal(await frequency.inputValue(), '100');
  await frequency.fill('250');
  assert.equal(await page.locator('#anticPercentValue').textContent(), '250%');
  await page.click('#showHistory');
  assert.match(await page.textContent('#historyRows'),/尾巴尖上的猎物2 次/);
  assert.match(await page.textContent('#historySummary'),/1 种趣事，共 2 次/);
  await page.click('#historyDialog button');
  const sliders = page.locator('.trait-card input[type=range]');
  const names = ['话痨', '贪玩', '爱睡', '兴趣', '好奇', '粘人', '敏捷', '耐力'];
  assert.deepEqual(await sliders.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label'))), names);
  const balances = page.locator('#desktopTraitBalance');
  const initial = await sliders.evaluateAll(nodes => nodes.map(node => Number(node.value)));
  assert.equal(initial.reduce((sum, value) => sum + value, 0), 32);
  assert.equal(await balances.textContent(), '剩余 0 / 32 点');
  const setPoints = async (name, points) => {
    await page.getByRole('slider', {name}).evaluate((input, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', {bubbles: true}));
    }, points);
  };
  const picker = page.getByRole('combobox', {name:'MBTI 性格预设'});
  const label = page.locator('.type-picker span');
  const values = () => sliders.evaluateAll(nodes => nodes.map(node => Number(node.value)));
  assert.match(await label.textContent(), /MBTI ≈ [EI][NS][TF][JP]/);
  const types = await picker.locator('option:not([hidden])').evaluateAll(options => options.map(option => option.value));
  assert.equal(types.length, 16);
  for (const type of types) {
    await picker.selectOption(type);
    assert.equal(await label.textContent(), 'MBTI · ' + type);
    const template = await values();
    assert.equal(template.reduce((sum, n) => sum + n, 0), 32);
    assert.deepEqual(template.slice(-2), initial.slice(-2));
  }
  await picker.selectOption('ISFJ');
  const companion = await values();
  assert.ok(companion[5] >= 8);
  await setPoints('粘人', companion[5] - 1);
  assert.equal(await label.textContent(), 'MBTI ≈ ISFJ');
  assert.equal(await balances.textContent(), '剩余 1 / 32 点');
  await picker.selectOption('ISFJ');
  assert.deepEqual(await values(), companion);
  await picker.selectOption('ESTP');
  const firstPet = await values();
  const avatars = page.locator('.desktop-pet-avatar');
  await avatars.nth(1).click();
  await picker.selectOption('INFP');
  await avatars.first().click();
  assert.equal(await label.textContent(), 'MBTI · ESTP');
  assert.deepEqual(await values(), firstPet);
  await page.getByRole('button', {name: '恢复默认'}).click();
  for (const name of names) {
    await setPoints(name, 10);
  }
  const capped = await sliders.evaluateAll(nodes => nodes.map(node => Number(node.value)));
  assert.equal(capped.reduce((sum, points) => sum + points, 0), 32);
  assert.equal(await balances.textContent(), '剩余 0 / 32 点');
  await page.getByRole('button', {name: '恢复默认'}).click();
  assert.deepEqual(await sliders.evaluateAll(nodes => nodes.map(node => Number(node.value))), initial);
  for (const name of names) await setPoints(name, 1);
  await setPoints('敏捷', 10);
  await setPoints('耐力', 10);
  assert.ok(await picker.isEnabled()); // 32 points always leave at least 12 for temperament.
  await setPoints('敏捷', 2);
  await setPoints('耐力', 2);
  assert.ok(await picker.isEnabled());
  await setPoints('话痨', 7);
  await setPoints('贪玩', 7);
  await setPoints('好奇', 3);
  await setPoints('粘人', 10);
  assert.equal((await values())[5], 9);
  await setPoints('好奇', 2);
  await setPoints('粘人', 10);
  const editedType = await label.textContent();
  await page.getByRole('button', {name: '保存并返回'}).click();
  await page.waitForFunction(() => qa.saved);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('TerryPet.desktop.profile.v1')));
  assert.equal(saved.personality.curiosity, 0.2);
  assert.equal(saved.pointBudget, 32);
  await page.reload();
  await page.getByRole('heading', {name:'性格与能力'}).waitFor();
  assert.equal(await page.getByRole('slider', {name:'好奇'}).inputValue(), '2');
  assert.equal(await label.textContent(), editedType);
  await avatars.nth(1).click();
  assert.equal(await label.textContent(), 'MBTI · INFP');
  assert.deepEqual([saved.personality.clingy, saved.personality.agility, saved.personality.endurance], [1, 0.2, 0.2]);
  // A pre-growth pet keeps its allocation until the user explicitly resets and saves.
  await page.evaluate(() => {
    const key = 'TerryPet.desktop.profile.v1';
    const profile = JSON.parse(localStorage.getItem(key));
    delete profile.pointBudget;
    Object.assign(profile.personality, {talkative:0.6,playful:0.4,lazy:0.5,ballDrive:0.5,curiosity:0.5,
      clingy:1,agility:0.4,endurance:0.6});
    localStorage.setItem(key, JSON.stringify(profile));
  });
  await page.reload();
  await page.getByRole('button', {name:'重置为32点'}).waitFor();
  assert.deepEqual(await values(), [6,4,5,5,5,10,4,6]);
  assert.equal(await balances.textContent(), '剩余 0 / 45 点');
  await page.getByRole('button', {name:'重置为32点'}).click();
  assert.deepEqual(await values(), initial);
  await page.getByRole('button', {name:'保存并返回'}).click();
  await page.waitForFunction(() => qa.saved);
  await page.reload();
  await page.getByRole('button', {name:'恢复默认'}).waitFor();
  assert.equal(await balances.textContent(), '剩余 0 / 32 点');
  // Random creation is a draft. Appearance edits never re-roll traits or other pets.
  const coat = page.locator('.coat-controls');
  const swatches = () => coat.locator('input').evaluateAll(inputs => inputs.map(input => input.value));
  const original = await swatches();
  await page.click('#addDesktopPet');
  const created = await values();
  const rolled = await swatches();
  assert.equal(created.reduce((sum, n) => sum + n), 32);
  await avatars.first().click();
  assert.deepEqual(await swatches(), original);
  await avatars.last().click();
  assert.deepEqual(await values(), created);
  assert.deepEqual(await swatches(), rolled);
  await page.click('#randomizePetBtn');
  const randomized = await values();
  assert.equal(randomized.reduce((sum, n) => sum + n), 32);
  await page.click('.breed-tile[data-id="frog"]');
  await page.click('#clearOutfitBtn');
  await page.click('[data-choice="straw"]');
  await page.click('[data-choice="bell"]');
  await page.click('[data-choice="glasses"]');
  const frameColor = page.locator('[data-slot="face"] input').first();
  await frameColor.fill('#315778');
  assert.equal(await coat.locator('input').count(), 4);
  assert.equal(await coat.locator('h3').textContent(), '肤色');
  await coat.getByRole('button', {name:'随机肤色'}).click();
  const frogColors = await swatches();
  await avatars.first().click();
  await avatars.last().click();
  assert.deepEqual(await swatches(), frogColors);
  assert.equal(await page.locator('[data-choice="straw"].active').count(), 1);
  assert.equal(await page.locator('[data-choice="bell"].active').count(), 1);
  assert.equal(await frameColor.inputValue(), '#315778');
  await page.click('[data-choice="crown"]');
  const crown = page.locator('[data-slot="head"] input');
  assert.equal(await crown.count(), 1);
  await crown.fill('#46accb');
  for (const breed of ['duckling', 'ginger']) {
    await page.click('.breed-tile[data-id="' + breed + '"]');
    assert.equal(await page.locator('[data-choice="glasses"].active').count(), 1);
    assert.equal(await page.locator('[data-choice="crown"].active').count(), 1);
    assert.equal(await crown.inputValue(), '#46accb');
    assert.equal(await frameColor.inputValue(), '#315778');
  }
  await coat.locator('input').first().fill('#00ff00');
  await coat.locator('input').nth(1).fill('#ff0000');
  await page.click('#clearOutfitBtn');
  assert.deepEqual((await swatches()).slice(0, 2), ['#00ff00', '#ff0000']);
  assert.deepEqual(await values(), randomized);
  await avatars.first().click();
  assert.deepEqual(await swatches(), original);
  await frequency.fill('250');
  await page.click('#submitProfileBtn');
  await page.waitForFunction(() => qa.saved);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('TerryPet.desktop.roster.v1')).anticPercent),250);
  const newPet = await page.evaluate(() => {
    const {id} = JSON.parse(localStorage.getItem('TerryPet.desktop.roster.v1')).pets.at(-1);
    return JSON.parse(localStorage.getItem('TerryPet.desktop.profile.v1.' + id));
  });
  assert.equal(newPet.outfit.coat.id, 'ginger');
  assert.deepEqual(newPet.outfit.coat.colors.slice(0, 2), ['#00ff00', '#ff0000']);
  assert.equal(newPet.pointBudget, 32);
  await page.reload();
  await page.waitForFunction(() => document.getElementById('anticPercent')?.value === '250');
  await coat.getByRole('button', {name:'随机毛色'}).click();
  assert.notDeepEqual(await swatches(), original);
  assert.deepEqual(await values(), initial);
  await coat.getByRole('button', {name:'还原毛色'}).click();
  assert.deepEqual(await swatches(), original);
  assert.deepEqual(errors, []);
  console.log('Overlay smoke passed: five pets, negative coordinates at 150%, menu slot, grab, yarn, roster removal, textured screen toy, pause, quit, focused-input visibility in both modes, and trait allocation.');
} finally {
  await browser.close();
}
