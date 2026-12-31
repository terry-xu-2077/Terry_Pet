import {execFile} from 'node:child_process';
import {readFile, rename, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {animals} from '../src/animals/catalog.js';
import {slotFor} from '../src/accessories/catalog.js';
import {FIELDS} from '../src/app/fit-tuner.js';

const host = '127.0.0.1';
const port = 8765;
const authority = host + ':' + port;
const origin = 'http://' + authority;
const root = new URL('../', import.meta.url);
const fitFile = new URL('src/accessories/saved-fits.json', root);
const tempFitFile = new URL('src/accessories/saved-fits.json.tmp', root);
const api = '/api/accessory-fits';
const run = promisify(execFile);
const fields = new Map(FIELDS.map(([name,,min,max]) => [name, {min,max}]));
const allowed = new Map(animals.map(pet => [pet.id, new Set(pet.slots.flatMap(slot =>
  slotFor(pet, slot).options.map(choice => slot + ':' + choice)
))]));
let applying = false;

function entries(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length) {
    throw new Error('没有可应用的配饰改动。');
  }
  return Object.entries(value);
}

async function writeFits(text) {
  await writeFile(tempFitFile, text, 'utf8');
  await rename(tempFitFile, fitFile);
}

async function applyFits(payload) {
  const original = await readFile(fitFile, 'utf8');
  const fits = JSON.parse(original);
  for (const [id, items] of entries(payload)) {
    const keys = allowed.get(id);
    if (!keys) throw new Error('未知宠物。');
    for (const [item, fit] of entries(items)) {
      if (!keys.has(item)) throw new Error('该宠物不支持此配饰。');
      for (const [name, value] of entries(fit)) {
        const limits = fields.get(name);
        if (!limits || !Number.isFinite(value) || value < limits.min || value > limits.max) {
          throw new Error('配饰参数无效或超出范围。');
        }
      }
      const saved = fits[id] ??= {};
      saved[item] = {...saved[item], ...fit};
    }
  }
  await writeFits(JSON.stringify(fits, null, 2) + '\n');
  try {
    await run(process.execPath, ['scripts/build.mjs'], {cwd: fileURLToPath(root), windowsHide: true});
  } catch (error) {
    await writeFits(original);
    console.error(error);
    throw new Error('构建失败，已恢复保存前的配饰预设。');
  }
  return fits;
}

async function handle(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  function json(status, data) {
    response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'});
    response.end(JSON.stringify(data));
  }
  if (request.headers.host !== authority) return json(403, {error: '请从本机调试页访问。'});
  if (request.method === 'GET' && request.url === api) {
    response.setHeader('X-TerryPet-Debug', '1');
    return json(200, {ok: true});
  }
  if (request.method === 'GET' && ['/', '/debug.html', '/index.html'].includes(request.url)) {
    const page = request.url === '/index.html' ? 'index.html' : 'debug.html';
    const html = await readFile(new URL(page, root));
    response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
    return response.end(html);
  }
  if (request.method !== 'POST' || request.url !== api) return json(404, {error: '页面不存在。'});
  if (request.headers.origin !== origin || request.headers['content-type'] !== 'application/json') {
    return json(403, {error: '请从本机调试页提交 JSON。'});
  }
  if (applying) return json(409, {error: '正在应用上一组参数，请稍后再试。'});

  applying = true;
  try {
    const body = [];
    let bytes = 0;
    for await (const chunk of request.iterator({destroyOnReturn: false})) {
      bytes += chunk.length;
      if (bytes > 256 * 1024) {
        request.resume();
        return json(413, {error: '参数超过大小限制。'});
      }
      body.push(chunk);
    }
    const fits = await applyFits(JSON.parse(Buffer.concat(body).toString('utf8')));
    json(200, {fits});
  } catch (error) {
    json(400, {error: error.message});
  } finally {
    applying = false;
  }
}

createServer((request, response) => {
  handle(request, response).catch(error => {
    console.error(error);
    if (!response.headersSent) response.writeHead(500);
    response.end();
  });
}).listen(port, host, () => console.log('TerryPet debug: ' + origin));
