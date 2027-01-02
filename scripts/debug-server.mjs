import {createHash} from 'node:crypto';
import {defaultGraph,scopes} from '../src/behavior/graph-catalog.js';
import {validateGraph,speciesGraphs} from '../src/behavior/graph.js';
import {execFile} from 'node:child_process';
import {readFile, rename, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {animals} from '../src/animals/catalog.js';
import {slotFor} from '../src/accessories/catalog.js';
import {FIELDS} from '../src/app/fit-tuner.js';

const host = '127.0.0.1';
const port = Number(process.env.TERRYPET_DEBUG_PORT || 8765);
const authority = host + ':' + port;
const origin = 'http://' + authority;
const root = new URL('../', import.meta.url);
const fitFile = new URL('src/accessories/saved-fits.json', root);
const tempFitFile = new URL('src/accessories/saved-fits.json.tmp', root);
const graphFile = new URL('src/behavior/saved-graph.json',root);
const graphApi = '/api/behavior-graph';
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

async function readGraph() {
  const original = await readFile(graphFile,'utf8');
  const graphs = JSON.parse(original);
  const revisions = Object.fromEntries(scopes.map(kind => [kind,
    createHash('sha256').update(JSON.stringify(graphs[kind] ?? null)).digest('hex')]));
  return {original,revisions,graphs};
}

async function applyGraphs(graphs,original) {
  const temp = new URL(graphFile.href + '.tmp');
  async function write(text) {
    await writeFile(temp,text,'utf8');
    await rename(temp,graphFile);
  }
  await write(JSON.stringify(graphs,null,2) + '\n');
  try {
    await run(process.execPath,['scripts/build.mjs'],{cwd:fileURLToPath(root),windowsHide:true});
  } catch (error) {
    await write(original);
    console.error(error);
    throw new Error('构建失败，已恢复行为配置。');
  }
  return (await readGraph()).revisions;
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
  if (request.method === 'GET' && request.url === graphApi) {
    const {revisions,graphs} = await readGraph();
    return json(200,{revisions,graphs});
  }
  if (request.method === 'GET' && ['/', '/debug.html', '/index.html', '/behavior.html'].includes(request.url)) {
    const page = request.url === '/' ? 'debug.html' : request.url.slice(1);
    const html = await readFile(new URL(page, root));
    response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
    return response.end(html);
  }
  if (request.method !== 'POST' || ![api,graphApi].includes(request.url)) return json(404, {error: '页面不存在。'});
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
      if (bytes > (request.url === graphApi ? 4096 : 256) * 1024) {
        request.resume();
        return json(413, {error: '参数超过大小限制。'});
      }
      body.push(chunk);
    }
    const payload = JSON.parse(Buffer.concat(body).toString('utf8'));
    if (request.url === graphApi) {
      const {original,revisions,graphs} = await readGraph();
      const changes = Object.entries(payload.graphs ?? {});
      if (!changes.length) return json(400,{error:'没有可保存的画布。'});
      for (const [kind,graph] of changes) {
        if (!scopes.includes(kind) || graph?.species !== kind) return json(400,{error:'画布物种无效。'});
        if (payload.revisions?.[kind] !== revisions[kind]) {
          return json(409,{error:kind+'的画布已在其他页面更新，请重新加载后再编辑。'});
        }
        validateGraph(graph);
        if (graph.nodes.some(n => n.inherit && n.from)) throw Error('继承行为不能同时保存本地连线。');
        if (JSON.stringify(graph) === JSON.stringify(defaultGraph(kind))) delete graphs[kind];
        else graphs[kind] = graph;
      }
      const resolve = speciesGraphs(graphs);
      for (const kind of scopes) resolve(kind);
      const updated = await applyGraphs(graphs,original);
      return json(200,{revisions:Object.fromEntries(changes.map(([kind]) => [kind,updated[kind]]))});
    }
    const fits = await applyFits(payload);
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
