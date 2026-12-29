// Optional regression check against a trusted, previously delivered HTML preview.
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const previous = process.argv[2];
if (!previous) throw Error('Pass a baseline HTML path');
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--disable-accelerated-2d-canvas']
});
try {
  const page = await browser.newPage({offline: true, viewport: {width: 1360, height: 820}});
  // Fix the rendering path and prevent a live frame from interleaving with a sample.
  await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });

  async function hashes(url) {
    await page.goto(url);
    return page.evaluate(async () => {
      const {CLIPS, renderCat, DIRS} = window.TerryPet;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 300;
      const ctx = canvas.getContext('2d', {willReadFrequently: true});
      const values = {};
      for (const [name, clip] of Object.entries(CLIPS)) {
        for (const [, angle] of DIRS) {
          for (let i = 0; i < clip.frames; i++) {
            const p = clip.pose(i / (clip.loop ? clip.frames : clip.frames - 1));
            p.root.yaw += angle * Math.PI / 180;
            ctx.clearRect(0, 0, 300, 300);
            renderCat(ctx, 150, 180, 1, p);
            const rgba = ctx.getImageData(0, 0, 300, 300).data;
            const key = [name, angle, i].join('/');
            values[key] = new Uint32Array(await crypto.subtle.digest('SHA-256', rgba)).join(',');
          }
        }
      }
      return values;
    });
  }

  const before = await hashes(pathToFileURL(previous).href);
  const after = await hashes(new URL('../index.html#studio', import.meta.url).href);
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const failures = [...keys].filter(k => before[k] !== after[k]);
  assert.ok(keys.size > 0);
  assert.equal(failures.length, 0, 'Changed frames: ' + failures.slice(0, 10).join(', '));
  console.log(keys.size + ' cat frames match the baseline');
} finally {
  await browser.close();
}
