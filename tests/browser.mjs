import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';

execFileSync(process.execPath, ['scripts/build.mjs', '--check'], {stdio: 'inherit'});
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
try {
  const page = await browser.newPage({viewport: {width: 1360, height: 820}, offline: true});
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => requests.push(r.url()));
  const {legacyPreview} = await import('./legacy-preview.mjs');
  const url = 'http://terrypet.test/';
  await page.route(url, route => route.fulfill({contentType:'text/html',body:legacyPreview}));
  await page.goto(url);
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('#actions button').count(), 9);

  await page.selectOption('#anticPicker','tailHunt');
  await page.click('#tryAntic');
  await page.waitForFunction(() => {
    const canvas = document.getElementById('anticStage');
    return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((c,i) => i%4 === 3 && c);
  });
  assert.equal(await page.textContent('#anticTitle'),'尾巴尖上的猎物');
  await page.click('#repeatAntic');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => localStorage.getItem('TerryPet.desktop.antics.v1')),null);
  await page.click('#dressBtn');
  const greenPixels = () => page.locator('#outfitPreview').evaluate(canvas => {
    const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let green = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 100 && data[i + 1] > 160 && data[i + 2] < 100) green++;
    }
    return green;
  });
  const before = await greenPixels();
  await page.locator('#wardrobe .coat-controls input').first().fill('#00ff00');
  assert.ok((await greenPixels()) > before + 500);
  await page.locator('#wardrobe .coat-controls button').last().click();
  assert.equal(await greenPixels(), before);
  await page.click('#dressClose');
  await page.click('#studioBtn');
  await page.click('#stPlay');
  await page.click('[data-clip="lieDown"]');
  await page.click('#stPrev');
  assert.equal(await page.textContent('#frameInfo'), '32 / 32');
  assert.equal(await page.evaluate(() => window.TerryPet.studio.progress), 1);
  await page.click('#stNext');
  await page.click('[data-clip="walk"]');
  await page.click('#stNext');
  await page.click('#dirList button:nth-child(3)');
  assert.equal(await page.textContent('#frameInfo'), '2 / 16');
  assert.equal(await page.evaluate(() => window.TerryPet.studio.yawDeg), 90);
  async function choose(id) {
    await page.click('#petSwitch');
    await page.click('[data-animal="' + id + '"]');
    assert.equal(await page.evaluate(() => window.TerryPet.animal.id), id);
  }
  assert.equal(await page.locator('#animalList button').count(), 40);
  for (const name of ['british', 'ginger', 'ragdoll', 'silver', 'tuxedo', 'golden', 'lihua']) {
    await choose(name);
    assert.equal(await page.textContent('#frameInfo'), '2 / 16');
  }
  await page.click('[data-clip="pounce"]');
  await choose('duckling');
  assert.equal(await page.locator('#clipList button').count(), 21);
  assert.equal(await page.evaluate(() => window.TerryPet.studio.clip), 'run');
  await page.click('[data-clip="fly"]');
  await page.click('#stNext');
  assert.equal(await page.textContent('#frameInfo'), '2 / 48');
  await choose('frog');
  assert.equal(await page.evaluate(() => window.TerryPet.studio.clip), 'idle');
  assert.equal(await page.locator('#clipList button').count(), 18);
  for (const [clip, label] of [['walk', '爬行'], ['jog', '小跳'], ['tap', '弹舌击球'], ['pickup', '卷舌捡球']]) {
    const button = page.locator('[data-clip="' + clip + '"]');
    assert.equal(await button.textContent(), label);
    await button.click();
    await page.click('#stNext');
  }
  await page.click('[data-clip="croak"]');
  await page.click('[data-clip="pounce"]');
  await choose('goldenHamster');
  assert.equal(await page.evaluate(() => window.TerryPet.studio.clip), 'run');
  assert.equal(await page.locator('[data-clip="pounce"]').count(), 0);
  assert.equal(await page.locator('[data-clip="run"]').textContent(), '快速奔跑');
  await choose('frog');
  await page.click('[data-clip="pounce"]');
  await choose('tuxedo');
  assert.equal(await page.evaluate(() => window.TerryPet.studio.clip), 'pounce');
  await choose('duckling');
  await page.click('[data-clip="run"]');
  assert.equal(await page.textContent('#frameInfo'), '1 / 24');
  await page.click('[data-clip="flap"]');
  await page.click('#tune');
  await page.check('#bones');
  await page.click('#tune');
  await page.mouse.move(750, 430);
  await page.mouse.down();
  await page.mouse.move(860, 430, {steps: 3});
  await page.mouse.up();
  assert.ok(await page.evaluate(() => window.TerryPet.studio.yawDeg > 90));

  const result = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 300;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    const {animals, DIRS} = window.TerryPet;
    let draws = 0;
    for (const animal of animals) {
      for (const name of Object.keys(animal.clips)) {
        for (const [, angle] of DIRS) {
          ctx.clearRect(0, 0, 300, 300);
          const pose = animal.sample(name, 0.35, angle * Math.PI / 180);
          animal.draw(ctx, 150, 185, 1.35, pose, false);
          const data = ctx.getImageData(0, 0, 300, 300).data;
          let visible = 0;
          for (let j = 3; j < data.length; j += 4) if (data[j] > 200) visible++;
          if (visible < 1000) throw Error('Empty preview: ' + animal.id + '/' + name);
          draws++;
        }
      }
    }
    const frog = animals.find(a => a.id === 'frog');
    ctx.clearRect(0, 0, 300, 300);
    frog.draw(ctx, 150, 190, 3, frog.sample('idle', 0, 0), false);
    const pixels = ctx.getImageData(0, 0, 300, 300).data;
    function top(x) {
      for (let y = 0; y < 190; y++) if (pixels[(y * 300 + x) * 4 + 3] > 200) return y;
      throw Error('Missing frog silhouette');
    }
    if (top(150) - Math.max(top(105), top(195)) < 6) throw Error('Frog needs two raised brows in front view');
    return draws;
  });
  assert.equal(result, await page.evaluate(() => TerryPet.animals.reduce((n,a) => n+Object.keys(a.clips).length*TerryPet.DIRS.length,0)));
  await page.click('#studioBtn');
  assert.equal(await page.locator('#actions button').count(), 11);
  assert.equal(await page.locator('[data-mode="tennis"]').count(),0);
  await page.click('[data-mode="run"]');
  await page.waitForFunction(() => window.TerryPet.actor.clip === 'run');
  await page.click('[data-mode="fly"]');
  await page.waitForFunction(() => window.TerryPet.actor.clip === 'fly');
  await page.click('[data-mode="dance"]');
  assert.equal(await page.evaluate(() => window.TerryPet.cat.clip), 'dance');
  assert.equal(await page.locator('[data-mode="meow"]').count(), 0);
  await choose('siamese');
  await page.click('#studioBtn');
  assert.equal(await page.locator('#clipList button').count(), 24);
  await page.click('#studioBtn');
  await page.click('[data-mode="sit"]');
  assert.equal(await page.evaluate(() => window.TerryPet.cat.mode), 'sit');
  const field = await page.locator('#field').boundingBox();
  const {x, y} = await page.evaluate(() => window.TerryPet.toy);
  await page.mouse.move(field.x + x, field.y + y);
  await page.mouse.down();
  await page.mouse.move(field.x + x - 120, field.y + y + 40, {steps: 4});
  await page.mouse.up();
  // A throw now wakes the shared decision loop instead of forcing legacy tennis mode.
  assert.equal(await page.evaluate(() => window.TerryPet.cat.mode), 'follow');
  await page.waitForFunction(() => TerryPet.validation.decision.interest > 0);
  assert.deepEqual(requests, [url]);
  const direct = await page.evaluate(() => {
    document.querySelector('[data-scenario="ball"]').click();
    const step = document.getElementById('stepScenario');
    for (let i = 0; i < 12; i++) step.click();
    const preparing = TerryPet.validation.decision;
    for (let i = 0; i < 10; i++) step.click();
    return {preparing, after:TerryPet.validation};
  });
  assert.equal(direct.preparing.intent, 'intercept');
  assert.equal(direct.preparing.phase, 'swat');
  assert.equal(direct.after.decision.phase, 'recover');
  assert.ok(direct.after.events.some(event => event.message === '球被拍动'));
  // Reproduce an incoming ball and a scripted passing companion without the arena.
  await page.click('[data-scenario="mixed"]');
  await page.locator('#ballRoute').selectOption('rear');
  await page.locator('#companionAnimal').selectOption('ginger');
  assert.equal(await page.locator('#replayHint').isVisible(), true);
  const pending = await page.evaluate(() => TerryPet.validation.inputs);
  assert.equal(pending.ballRoute, 'cross');
  await page.click('#replayScenario');
  await page.click('#stepScenario');
  const mixed = await page.evaluate(() => TerryPet.validation);
  assert.equal(mixed.scenario, 'mixed');
  assert.equal(mixed.inputs.ballRoute, 'rear');
  assert.equal(mixed.companion.id, 'ginger');
  assert.ok(mixed.ball.vx > 0 && mixed.ball.y < mixed.pet.y);
  assert.equal(await page.locator('#replayHint').isVisible(), false);
  await page.click('#stepScenario');
  assert.ok(Math.abs(await page.evaluate(() => TerryPet.validation.time) - mixed.time - 1 / 60) < 1e-8);

  await page.locator('#labTraits summary').click();
  const setPoints = (name, points) => page.getByRole('slider', {name, exact:true}).evaluate((input, value) => {
    input.value = value;
    input.dispatchEvent(new Event('input', {bubbles:true}));
  }, points);
  const labPicker = page.locator('#labTraits select');
  await labPicker.selectOption('ENFP');
  const allocated = await page.evaluate(() => TerryPet.validation.pet.attributes);
  assert.equal(allocated.agility, mixed.pet.attributes.agility);
  assert.equal(allocated.endurance, mixed.pet.attributes.endurance);
  assert.equal(Object.values(allocated).reduce((sum, n) => sum + n) - allocated.agility - allocated.endurance, 42);
  assert.equal(await page.locator('#labTraits .type-picker span').textContent(), 'MBTI · ENFP');
  await setPoints('话痨', 1);
  await setPoints('好奇', 6);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#saveSnapshot')]);
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(exported.scenario, 'mixed');
  assert.equal(exported.pet.attributes.curiosity, 6);
  assert.ok(exported.events.some(event => event.message.includes('同伴')));

  await page.click('[data-scenario="peer"]');
  await page.click('#stepScenario');
  const quiet = await page.evaluate(() => TerryPet.validation);
  assert.equal(quiet.companion.moving, false);
  assert.equal(quiet.ball.vx, 0);
  assert.equal(await page.locator('#ballSpeed').isDisabled(), true);

  await choose('siamese');
  await page.locator('#companionRoute').selectOption('live');
  await page.locator('#companionAnimal').selectOption('goldenHamster');
  const reaction = await page.evaluate(() => {
    document.getElementById('replayScenario').click();
    const step = document.getElementById('stepScenario');
    let chase = false, retreat = false, sweat = false;
    for (let i = 0; i < 100; i++) {
      step.click();
      const {ecology,companion} = TerryPet.validation;
      chase ||= ecology.intent === 'pursue';
      retreat ||= companion.ecology.intent === 'retreat';
      if (!sweat && companion.ecology.intent === 'retreat') {
        const canvas = document.getElementById('field');
        const dpr = canvas.width / TerryPet.validation.room.width;
        const pixels = canvas.getContext('2d').getImageData((companion.x - 85) * dpr,
          (companion.y - 145) * dpr,170 * dpr,110 * dpr).data;
        for (let p = 0; p < pixels.length; p += 4) {
          if (pixels[p] === 103 && pixels[p+1] === 215 && pixels[p+2] === 255) { sweat = true; break; }
        }
      }
    }
    return {chase,retreat,sweat};
  });
  assert.deepEqual(reaction,{chase:true,retreat:true,sweat:true});
  await page.setViewportSize({width:390,height:844});
  const fitsMobile = await page.evaluate(() => document.documentElement.scrollWidth === innerWidth);
  assert.equal(fitsMobile, true);
  await page.setViewportSize({width:1360,height:820});
  const sockets = [];
  page.on('websocket', ws => sockets.push(ws.url()));
  await page.click('#openArena');
  const arena = page.frameLocator('#soloArena');
  await arena.locator('#sliderCuriosity').waitFor();
  await arena.locator('.breed-tile[data-id="frog"]').click();
  await arena.locator('[data-choice="cap"]').click();
  await arena.locator('[data-choice="glasses"]').click();
  assert.equal(await arena.locator('[data-choice="glasses"]').getAttribute('aria-pressed'), 'true');
  assert.ok(await arena.locator('.sliders-list').evaluate(list => list.scrollHeight <= list.clientHeight + 1));
  assert.deepEqual(await arena.locator('.trait-card .slider-meta span').allTextContents(),
    ['话痨', '贪玩', '爱睡', '兴趣', '好奇']);
  await arena.getByRole('combobox', {name:'MBTI 性格预设'}).selectOption('INTP');
  assert.equal(await arena.locator('#valCuriosity').textContent(), '100%');
  assert.equal(await arena.locator('#valTalkative').textContent(), '30%');
  await arena.locator('#sliderCuriosity').fill('85');
  assert.equal(await arena.locator('#valCuriosity').textContent(), '85%');
  await arena.locator('#inputPetName').fill('布丁');
  await arena.locator('#submitProfileBtn').click();
  assert.equal(await arena.locator('#statusBadge').textContent(), '离线单人');
  assert.equal(await arena.locator('#scorePetName').textContent(), '布丁');
  assert.equal(await arena.locator('#scoreText').textContent(), '0');
  const arenaFrame = await page.locator('#soloArena').elementHandle();
  const game = await arenaFrame.contentFrame();
  const setBallAtGoal = (velocity) => {
    const {scene, goalZone} = window.__terryLan;
    Object.assign(scene.world.toy, {x: goalZone.x, y: goalZone.yFront - 4, vx: 0, vy: velocity});
  };
  await game.evaluate(setBallAtGoal, 0);
  await game.waitForFunction(() => window.__terryLan.scene.world.simTime > 0.15);
  assert.equal(await arena.locator('#scoreText').textContent(), '0');
  await arena.locator('#controlModeBtn').click();
  await game.evaluate(() => {
    const {scene, goalZone} = window.__terryLan;
    Object.assign(scene.actor, {x: goalZone.x, y: 693, yaw: Math.PI, autoPlay: true, ballInterest: 1});
    Object.assign(scene.world.toy, {x: goalZone.x, y: 618, vx: 0, vy: 0});
  });
  await game.waitForFunction(() => document.getElementById('scoreText').textContent === '1', null, {timeout: 10000});
  await game.evaluate(setBallAtGoal, 300);
  await game.waitForFunction(() => document.getElementById('scoreText').textContent === '2');
  await arena.getByRole('button', {name: '返回首页'}).click();
  await page.locator('#openArena').waitFor();
  await page.click('#openArena');
  assert.equal(await arena.locator('#scoreText').textContent(), '2');
  assert.deepEqual(requests, [url]);
  assert.deepEqual(sockets, []);
  assert.deepEqual(errors, []);
  console.log('Offline preview and solo arena passed: ' + result + ' combinations, behavior lab, studio controls, ball play and scoring');
} finally {
  await browser.close();
}
