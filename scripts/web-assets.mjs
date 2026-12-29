import {build} from 'esbuild';
import {readdir, readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

export const root = new URL('../', import.meta.url);
export const read = file => readFile(new URL(file, root), 'utf8');
export const buildScript = (entry, define) => build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: [entry],
  bundle: true, format: 'iife', target: 'es2022', charset: 'utf8',
  write: false, legalComments: 'inline', define
});
const sfxDir = new URL('assets/sfx/', root);
const files = (await readdir(sfxDir)).filter(file => file.endsWith('.mp3')).sort();
export const sounds = Object.fromEntries(await Promise.all(files.map(async file => [
  file.slice(0, -4), (await readFile(new URL(file, sfxDir))).toString('base64')
])));
