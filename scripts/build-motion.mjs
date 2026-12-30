import {mkdir,writeFile} from 'node:fs/promises';
import {read,root,buildScript} from './web-assets.mjs';

const template=await read('src/lab/motion-review.html');
const js=await buildScript('src/lab/motion-review.js');
const html=template.replace('<script type="module" src="./motion-review.js"></script>',()=>'<script>'+js.outputFiles[0].text+'</script>');
await mkdir(new URL('dist/',root),{recursive:true});
await writeFile(new URL('dist/Motion.html',root),html);
