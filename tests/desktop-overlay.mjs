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
    if (location.pathname === '/settings.html') {
      const arc = CanvasRenderingContext2D.prototype.arc;
      CanvasRenderingContext2D.prototype.arc = function (...args) {
        if (this.canvas.id === 'previewCanvas' && this.fillStyle === '#66755d') {
          const transform = this.getTransform();
          const {width, height} = this.canvas.getBoundingClientRect();
          state.previewBall = {x: transform.e * width / this.canvas.width, y: transform.f * height / this.canvas.height};
        }
        return arc.apply(this, args);
      };
    }
    window.qaRoster = count => {
      const enabled = Array.from({length: count}, (_, slot) => slot ? 'test-'+slot : 'main');
      const key = 'TerryPet.desktop.roster.v1';
      (window.terryPetStorage ?? localStorage).setItem(key, JSON.stringify({pets: enabled.map(id => ({id})), enabled, size: 100}));
      dispatchEvent(new StorageEvent('storage', {key}));
    };
    const configKey = 'qa-native-config';
    if (!localStorage.getItem(configKey)) {
      window.qaRoster(5);
      localStorage.setItem('TerryPet.desktop.propbox.v2', JSON.stringify({visible:false}));
      localStorage.setItem('TerryPet.desktop.profile.v1', JSON.stringify({
        animalId:'frog', username:'QA', petName:'团子', pointBudget:20, outfit:{head:'straw', neck:'bell', face:'glasses'}
      }));
    }
    const legacy = new URL(location.href).searchParams.get('renderer') === 'legacy';
    window.__TAURI__ = {event: {listen: async () => {}},
      webviewWindow: {getCurrentWebviewWindow: () => ({label: 'pet'})},
      core: {async invoke(command, args) {
      if (command === 'open_desktop_config') {
        const saved = localStorage.getItem(configKey);
        if (saved) return JSON.parse(saved);
        const snapshot = {revision:0, entries:args.legacy};
        localStorage.setItem(configKey, JSON.stringify(snapshot));
        return snapshot;
      }
      if (command === 'write_desktop_config') {
        const snapshot = JSON.parse(localStorage.getItem(configKey));
        for (const [key, value] of Object.entries(args.changes)) {
          if (value === null) delete snapshot.entries[key];
          else snapshot.entries[key] = value;
        }
        snapshot.revision++;
        localStorage.setItem(configKey, JSON.stringify(snapshot));
        return {revision:snapshot.revision, changes:args.changes};
      }
      if (command === 'render_mode') return legacy ? 'legacy' : 'single';
      if (command === 'sync_pets') return;
      if (command === 'quit_desktop') { state.quit = true; return; }
      if (command === 'settings_visible') return true;
      if (command === 'settings_target') return 0;
      if (command === 'close_settings') { state.saved = true; return; }
      if (command === 'show_pet') { state.visible = true; return; }
      if (command === 'open_settings') { state.opens.push(args.slot); return; }
      if (command === 'desktop_density') {
        state.densityScans=(state.densityScans??0)+1;
        return [{left:display.workLeft,top:display.workTop,width:2880,height:1300,cols:60,rows:27,
          cells:Array.from({length:60*27},(_,i)=>i%60<7?95:0)}];
      }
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
  await page.waitForFunction(()=>qa.densityScans>=1);
  const location=await area('context',2);
  await page.mouse.click(location.x,location.y,{button:'right'});
  assert.equal(await page.getAttribute('#menuQuiet','aria-checked'),'true');
  await page.click('#menuZone');
  assert.match(await page.textContent('#zoneBarHint'),/绿区宜停/);
  const colors=await page.evaluate(()=>{
    const c=document.querySelector('#lassoCanvas').getContext('2d');
    return [125,1300].map(x=>Array.from(c.getImageData(x,500,1,1).data));
  });
  assert.ok(colors[0][0]>colors[0][1] && colors[1][0]<colors[1][1]);
  await page.click('#zoneClose');
  const chosen = await area('context', 2);
  await page.mouse.click(chosen.x, chosen.y, {button: 'right'});
  await page.click('#menuQuiet');
  assert.equal(await page.getAttribute('#menuQuiet','aria-checked'),'false');
  assert.equal(await page.evaluate(()=>terryPetStorage.getItem('TerryPet.desktop.preferQuiet.v1')),'0');
  assert.equal(await page.evaluate(()=>localStorage.getItem('TerryPet.desktop.preferQuiet.v1')),null);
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
  await page.waitForFunction(() => qa.quit);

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

  await page.evaluate(async () => {
    qaRoster(5);
    terryPetStorage.removeItem('TerryPet.desktop.profile.v1');
    await terryPetStorage.flush();
  });
  await page.setViewportSize({width: 1080, height: 740});
  await page.goto('http://terrypet.test/settings.html');
  await page.getByRole('heading', {name: '性格与能力'}).waitFor();
  const preview = page.locator('#previewCanvas');
  const appearance = page.locator('.desktop-preview-appearance');
  assert.ok(await appearance.locator('.coat-controls').isVisible());
  assert.ok(await appearance.getByRole('button', {name:'随机搭配'}).isVisible());
  assert.equal(await page.locator('.decor-card .coat-controls').count(), 0);
  for (const [width, height] of [[1080, 740], [800, 640], [1080, 740]]) {
    await page.setViewportSize({width, height});
    await page.waitForFunction(() => {
      const canvas = document.getElementById('previewCanvas');
      const rect = canvas.getBoundingClientRect();
      return canvas.width === Math.round(rect.width * devicePixelRatio) &&
        canvas.height === Math.round(rect.height * devicePixelRatio);
    });
    const stage = await preview.boundingBox();
    const controls = await appearance.boundingBox();
    assert.ok(stage.y + stage.height <= controls.y);
    await page.waitForFunction(() => qa.previewBall);
    const ball = await page.evaluate(() => qa.previewBall);
    await page.mouse.move(stage.x + ball.x, stage.y + ball.y);
    await page.mouse.down();
    await page.mouse.move(stage.x + 8, stage.y + stage.height - 8);
    await page.waitForFunction(h => qa.previewBall?.y > h * 0.9 && qa.previewBall.x < 36, stage.height);
    await page.mouse.up();
  }
  await page.evaluate(() => {
    const participants = [{id:'main',species:'青蛙'},{id:'test-1',species:'猫'}];
    const group = {count:2,firstAt:1,lastAt:2,participants};
    terryPetStorage.setItem('TerryPet.desktop.antics.v1', JSON.stringify({version:1,recent:[],
      events:{tailHunt:{count:2,groups:{'["main","test-1"]':group}}}}));
  });
  const frequency = page.locator('#anticPercent');
  const gear = page.getByRole('button', {name:'快捷设置'});
  const outline = page.locator('#outlinePercent');
  assert.ok(await frequency.isHidden());
  const gearBounds = await gear.boundingBox();
  assert.ok(gearBounds.x > 900 && gearBounds.y < 75);
  await gear.click();
  assert.ok(await page.locator('#desktopPetSize').isVisible());
  assert.equal(await frequency.inputValue(), '100');
  await frequency.fill('250');
  assert.equal(await page.locator('#anticPercentValue').textContent(), '250%');
  assert.equal(await outline.inputValue(), '100');
  const portraitInk = () => page.locator('.desktop-pet-avatar canvas').first().evaluate(canvas => {
    const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 46 && data[i + 1] === 35 && data[i + 2] === 29 && data[i + 3] === 255) ink++;
    }
    return ink;
  });
  const defaultInk = await portraitInk();
  await outline.fill('0');
  assert.equal(await page.locator('#outlinePercentValue').textContent(), '0%');
  assert.ok(await portraitInk() < defaultInk);
  await outline.press('Escape');
  assert.ok(await outline.isHidden());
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
  const saved = await page.evaluate(() => JSON.parse(terryPetStorage.getItem('TerryPet.desktop.profile.v1')));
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
  await page.evaluate(async () => {
    const key = 'TerryPet.desktop.profile.v1';
    const profile = JSON.parse(terryPetStorage.getItem(key));
    delete profile.pointBudget;
    Object.assign(profile.personality, {talkative:0.6,playful:0.4,lazy:0.5,ballDrive:0.5,curiosity:0.5,
      clingy:1,agility:0.4,endurance:0.6});
    terryPetStorage.setItem(key, JSON.stringify(profile));
    await terryPetStorage.flush();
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
  const breedPicker = page.getByRole('dialog', {name:'选择宠物'});
  const addPet = async breed => {
    await page.click('#addDesktopPet');
    await breedPicker.locator('[data-id="' + breed + '"]').click();
    assert.ok(await breedPicker.isHidden());
  };
  const beforeAdd = await avatars.count();
  assert.ok(await page.locator('.breed-tile').first().isHidden());
  await page.click('#addDesktopPet');
  assert.equal(await breedPicker.getByRole('button').count(), 41);
  await breedPicker.getByRole('button', {name:'取消'}).click();
  assert.equal(await avatars.count(), beforeAdd);
  await addPet('frog');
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
  assert.equal(await page.locator('#inputPetName').inputValue(), '小青蛙');
  await page.click('#clearOutfitBtn');
  await page.click('[data-choice="straw"]');
  await page.click('[data-choice="bell"]');
  await page.click('[data-choice="glasses"]');
  const frameColor = page.locator('[data-slot="face"] input').first();
  await frameColor.fill('#315778');
  assert.equal(await coat.locator('input').count(), 4);
  assert.equal(await coat.locator('h3').textContent(), '肤色');
  await coat.locator('input').first().fill('#e33a55');
  const customColors=await swatches();
  const presets=coat.getByRole('combobox',{name:'切换花色'});
  await presets.selectOption('shuffle');
  const shuffled=await swatches();
  assert.notDeepEqual(shuffled,customColors);
  assert.deepEqual([...shuffled].sort(),[...customColors].sort());
  await presets.selectOption('custom');
  assert.deepEqual(await swatches(),customColors);
  await coat.getByRole('button', {name:'随机肤色'}).click();
  const frogColors = await swatches();
  await presets.selectOption({label:'随机预设'});
  assert.notDeepEqual(await swatches(),frogColors);
  for(const label of ['协调生成','鲜艳配色','随机生成','撞色','互补色']) {
    const before=await swatches();
    await presets.selectOption({label});
    assert.notDeepEqual(await swatches(),before);
  }
  const generated=await swatches();
  assert.notDeepEqual(generated,frogColors);
  await presets.selectOption({label:'深海极光'});
  assert.deepEqual(await swatches(),['#315188','#37ead2','#c7fdff','#9384f9']);
  await presets.selectOption('last');
  assert.deepEqual(await swatches(),generated);
  await avatars.first().click();
  await avatars.last().click();
  assert.deepEqual(await swatches(), generated);
  assert.equal(await page.locator('[data-choice="straw"].active').count(), 1);
  assert.equal(await page.locator('[data-choice="bell"].active').count(), 1);
  assert.equal(await frameColor.inputValue(), '#315778');
  await page.click('[data-choice="crown"]');
  const crown = page.locator('[data-slot="head"] input');
  assert.equal(await crown.count(), 1);
  await crown.fill('#46accb');
  await avatars.first().click();
  await avatars.last().click();
  assert.equal(await page.locator('[data-choice="glasses"].active').count(), 1);
  assert.equal(await page.locator('[data-choice="crown"].active').count(), 1);
  assert.equal(await crown.inputValue(), '#46accb');
  assert.equal(await frameColor.inputValue(), '#315778');
  await coat.locator('input').first().fill('#00ff00');
  await coat.locator('input').nth(1).fill('#ff0000');
  await page.click('#clearOutfitBtn');
  assert.deepEqual((await swatches()).slice(0, 2), ['#00ff00', '#ff0000']);
  assert.deepEqual(await values(), randomized);
  await avatars.first().click();
  assert.deepEqual(await swatches(), original);
  await page.click('#submitProfileBtn');
  await page.waitForFunction(() => qa.saved);
  assert.equal(await page.evaluate(() => JSON.parse(terryPetStorage.getItem('TerryPet.desktop.roster.v1')).anticPercent),250);
  const newPet = await page.evaluate(() => {
    const {id} = JSON.parse(terryPetStorage.getItem('TerryPet.desktop.roster.v1')).pets.at(-1);
    return JSON.parse(terryPetStorage.getItem('TerryPet.desktop.profile.v1.' + id));
  });
  assert.equal(newPet.animalId, 'frog');
  assert.equal(newPet.outfit.coat.id, 'frog');
  assert.deepEqual(newPet.outfit.coat.colors.slice(0, 2), ['#00ff00', '#ff0000']);
  assert.equal(newPet.pointBudget, 32);
  await page.reload();
  await page.waitForFunction(() => document.getElementById('anticPercent')?.value === '250');
  assert.equal(await outline.inputValue(), '0');
  await coat.getByRole('button', {name:'随机毛色'}).click();
  assert.notDeepEqual(await swatches(), original);
  assert.deepEqual(await values(), initial);
  await coat.getByRole('button', {name:'还原毛色'}).click();
  assert.deepEqual(await swatches(), original);
  assert.equal(await avatars.count(), 6);
  assert.equal(await page.locator('.desktop-pet-empty').count(), 0);
  const spacing = () => avatars.evaluateAll(nodes => nodes.slice(1).map((el,i) =>
    el.getBoundingClientRect().x - nodes[i].getBoundingClientRect().x));
  assert.deepEqual([...new Set(await spacing())], [64]);
  assert.ok(await page.locator('#desktopPetScroll').isHidden());
  for (const breed of ['duckling', 'ginger', 'ragdoll', 'goldenHamster']) await addPet(breed);
  assert.equal(await avatars.count(), 10);
  assert.ok(await page.locator('#addDesktopPet').isVisible());
  for (const breed of ['gecko','chameleon','cornSnake','turtle','chick','cockatiel']) await addPet(breed);
  assert.equal(await avatars.count(), 16);
  assert.deepEqual([...new Set(await spacing())], [64]);
  const scroll = page.locator('#desktopPetScroll');
  await scroll.waitFor();
  const shelf = page.locator('#desktopPetShelf');
  assert.ok(await shelf.evaluate(el=>el.scrollLeft>0));
  await scroll.fill('0');
  assert.equal(await shelf.evaluate(el=>el.scrollLeft),0);
  await scroll.press('End');
  await page.waitForFunction(()=>desktopPetShelf.scrollLeft+desktopPetShelf.clientWidth>=desktopPetShelf.scrollWidth-1);
  await scroll.evaluate(el=>el.blur());
  if(process.argv.includes('--proof')) await page.locator('.catalog-topbar').screenshot({path:'work/roster.png'});
  await page.click('#submitProfileBtn');
  await page.waitForFunction(() => qa.saved);
  await page.reload();
  await avatars.last().waitFor();
  assert.equal(await avatars.count(), 16);
  const prior = await page.evaluate(async () => {
    const key = 'TerryPet.desktop.profile.v1';
    const profile = JSON.parse(terryPetStorage.getItem(key));
    profile.animalId = 'ragdoll';
    profile.petName = '布偶猫';
    delete profile.petNameIsDefault;
    terryPetStorage.setItem(key, JSON.stringify(profile));
    const care = JSON.stringify({preferences:{explore:0.05}, affinity:0.5, updatedAt:Date.now()});
    terryPetStorage.setItem('TerryPet.care.v1:main', care);
    await terryPetStorage.flush();
    return {profile, care, journal:terryPetStorage.getItem('TerryPet.desktop.antics.v1')};
  });
  await page.reload();
  await avatars.first().waitFor();
  const petName = page.locator('#inputPetName');
  assert.equal(await petName.inputValue(), '布偶猫');
  assert.ok(await page.locator('.breed-tile').first().isHidden());
  await petName.fill('阿布');
  assert.equal(await avatars.first().getAttribute('title'), '阿布');
  await page.click('#submitProfileBtn');
  await page.waitForFunction(() => qa.saved);
  const switched = await page.evaluate(() => ({
    profile:JSON.parse(terryPetStorage.getItem('TerryPet.desktop.profile.v1')),
    care:terryPetStorage.getItem('TerryPet.care.v1:main'),
    journal:terryPetStorage.getItem('TerryPet.desktop.antics.v1')
  }));
  assert.equal(switched.profile.uuid, prior.profile.uuid);
  assert.equal(switched.profile.animalId, 'ragdoll');
  assert.equal(switched.profile.petNameIsDefault, false);
  assert.deepEqual(switched.profile.personality, prior.profile.personality);
  assert.equal(switched.care, prior.care);
  assert.equal(switched.journal, prior.journal);
  await page.reload();
  await avatars.first().waitFor();
  await page.click('#randomizePetBtn');
  assert.equal(await petName.inputValue(), '阿布');
  assert.ok(await breedPicker.isHidden());
  await page.click('#submitProfileBtn');
  await page.waitForFunction(() => qa.saved);
  assert.equal(await page.evaluate(() => JSON.parse(terryPetStorage.getItem('TerryPet.desktop.profile.v1')).animalId), 'ragdoll');
  await page.goto('http://terrypet.test/index.html');
  await page.waitForFunction(() => qa.last?.pets?.length > 0);
  await page.evaluate(() => window.qaRoster(16));
  await page.waitForFunction(() => qa.last?.pets?.length === 16 && document.querySelectorAll('.desktop-sprite').length === 17);
  await page.evaluate(() => {
    window.qaRoster(1);
    const key='TerryPet.desktop.propbox.v2';
    terryPetStorage.setItem(key,JSON.stringify({visible:true,x:-900,y:1000}));
    dispatchEvent(new StorageEvent('storage',{key}));
  });
  await page.waitForFunction(() => qa.last.pets.length===2);
  const box=await area('grab',1);
  const clickBox=()=>page.mouse.click(box.x,box.y);
  await clickBox();
  const drawer=page.locator('#boxMenu');
  await drawer.waitFor();
  assert.ok(await drawer.evaluate(menu=>Number(getComputedStyle(menu).zIndex)>
    Number(getComputedStyle(document.querySelector('.desktop-sprites')).zIndex)));
  for(const selector of ['.prop-food-btn','[data-furniture]','[data-furniture]','.prop-ball-chip','.prop-all-btn','text=隐藏箱子','text=显示箱子']) {
    await drawer.locator(selector).first().click({timeout:3500});
    assert.ok(await drawer.isVisible(),selector);
  }
  await clickBox();
  assert.ok(await drawer.isHidden());
  await clickBox();
  await drawer.waitFor();
  await page.mouse.click(12,12);
  assert.ok(await drawer.isHidden());
  assert.deepEqual(errors, []);
  console.log('Overlay smoke passed: sixteen pets, scrollable roster, persistent box menu, saved outline settings, negative coordinates at 150%, menu slot, grab, yarn, roster removal, textured screen toy, pause, quit, focused-input visibility in both modes, and trait allocation.');
} finally {
  await browser.close();
}
