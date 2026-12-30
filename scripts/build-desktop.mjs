import {build} from 'esbuild';
import {copyFile, cp, mkdir, readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const root = new URL('../', import.meta.url);
const output = new URL('work/desktop/', root);
await mkdir(output, {recursive: true});
const [game, settings, desktop, yarn] = await Promise.all([
  readFile(new URL('src/lan/index.html', root), 'utf8'),
  readFile(new URL('src/desktop/settings.html', root), 'utf8'),
  readFile(new URL('src/desktop/index.html', root), 'utf8'),
  readFile(new URL('src/desktop/yarn.html', root), 'utf8')
]);
const catalogStart = game.indexOf('<div id="onboardModal"');
const catalogEnd = game.indexOf('<script type="module" src="/src/lan/client.js">', catalogStart);
if (catalogStart < 0 || catalogEnd < 0) throw new Error('Could not find the pet creation interface.');
const desktopCatalog = game.slice(catalogStart, catalogEnd).replaceAll('宠物游乐园', '宠物装扮');
const withConfig = html => html.replace('  <script src=', '  <script src="config-bootstrap.js"></script>\n  <script src=');
const bundleOptions = {
  absWorkingDir: fileURLToPath(root),
  bundle: true,
  format: 'iife',
  target: 'es2022',
  outdir: fileURLToPath(output)
};
await Promise.all([
  writeFile(new URL('index.html', output), withConfig(desktop)),
  writeFile(new URL('yarn.html', output), withConfig(yarn)),
  copyFile(new URL('src/lan/styles.css', root), new URL('catalog.css', output)),
  cp(new URL('src/desktop/icons/', root), new URL('icons/', output), {recursive: true}),
  cp(new URL('assets/sfx/', root), new URL('assets/sfx/', output), {recursive: true}),
  writeFile(new URL('settings.html', output), withConfig(settings.replace('<!-- catalog -->', () => desktopCatalog))),
  build({...bundleOptions, entryPoints: ['src/desktop/config-bootstrap.js']}),
  build({
    ...bundleOptions,
    entryPoints: {pet: 'src/desktop/main.js', overlay: 'src/desktop/overlay.js', boot: 'src/desktop/boot.js', yarn: 'src/desktop/yarn.js', settings: 'src/desktop/settings.js'},
    define: {localStorage:'window.terryPetStorage', 'globalThis.localStorage':'window.terryPetStorage'},
    banner: {js:'window.terryPetStorageReady.then(() => {'},
    footer: {js:'}).catch(console.error);'}
  })
]);
