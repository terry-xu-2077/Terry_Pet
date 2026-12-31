import {generateColors} from './coat-harmony.js';
import {packRGBA, blend32} from '../engine/render/color.js';

// The first row is the original skin. Interpolate whole rows together so
// darker markings, pale socks and the underlying fur stay coordinated.
function coat(fields, ...rows) {
  const palettes = rows.map(row => row.split(' ').map(hex => '#' + hex));
  return {fields: fields.split(' '), colors: palettes[0], palettes};
}

export const coats = {
  raccoon: coat('背毛 眼罩 颊毛','a49689 443b40 fff3d8','87929f 38394d f3f3ee','bd8461 613831 ffe3bd'),
  crab: coat('甲壳 钳子 腹甲','ff4636 ff382e ffd3b7','fe784b fa5539 ffc17b','fc9989 e45969 ffdabb'),
  snail: coat('身体 蜗壳 螺纹','ffda94 ef9461 a55143','faabbd 9bdcbe 43796e','97dded ffdf7c de814b','f8ead5 d697da 965693'),
  bee: coat('绒毛 环纹 翅膀','ffde65 50343a d8f3ff','fff19b 77514c e6f8f5','ffbb4c 3d3040 c0e7ff'),
  turtle: coat('皮肤 背甲 甲缘','b3db88 6ba46c f5e7a5','91d1a5 448c72 f9ebc6','abd867 916044 ffcc73'),
  gecko: coat('底色 斑点 腹部','ff9e3c b4612e fff0c6','ffd469 744339 fff3d4','ffad59 9c5135 fff4df','edcfab 86604e ffeee8'),
  chameleon: coat('皮肤 斑纹 腹部','a3de68 39ab83 fff2a8','65dcb8 247f95 f9df80','ffc26b ed7467 fff6b2'),
  chick: coat('绒毛 鸡冠 鸟喙','ffed91 ee6347 f49125','fff3dd d74c47 f1a13b','e9a34f b53739 d7752e','65504e f47756 f9ba53'),
  shiba: coat('底毛 耳尖 腹毛', 'e5994b c27637 fff2d6','bf6835 974321 fff1d6','64605b 393633 ffe9cc'),
  corgi: coat('底毛 耳尖 白斑', 'eda657 e28b46 fff9ed','bd663a aa4d29 fff9ee','69483a c88954 fff3e3'),
  husky: coat('背毛 耳尖 面罩', '71839a 45556a f8fbff','504e52 35323b f8f4f3','a97864 80514a fff8f2'),
  beagle: coat('头部 鞍斑 白斑', 'c47a43 524339 fff4df','a05c32 3b3536 fff7e7','eab477 80634a fff6eb'),
  retriever: coat('底毛 耳朵 胸毛', 'f1bf66 d59842 ffe4a4','e6a258 b96f30 ffd098','f5ddab d6aa6c fff0ce'),
  dalmatian: coat('底毛 斑点 腹毛', 'fffdf4 3e3b42 fffdf8','efe9e2 785041 fff3ed','f2f4f9 575462 ffffff'),
  poodle: coat('底毛 卷毛 口鼻', 'be7347 aa583b e7a874','dbb48d bf8d6b f6d6af','ebddd0 d7c0ab fff7ee'),
  borderCollie: coat('背毛 耳尖 白斑', '484750 34313e fffbf0','886653 5b403c ffeee0','71777e 464956 f9faff'),
  dachshund: coat('底毛 耳朵 棕斑', '614238 442e2d e89d57','ad5d30 763724 ecaf6a','454148 302a2e d99450'),
  dino: coat('皮肤 背棘 肚皮', '9cda70 549f55 fff1b9','8bbadc f5c759 fff7d7','8ece77 e87e58 fff4bc'),
  cornSnake: coat('鳞片 鞍斑 腹部', 'ffb061 c34930 fff0c6','e8866a 9f3224 ffd9ad','ffce8a e67241 fff9dc'),
  lamb: coat('羊毛 面部 羊角', 'fff8ef eacaa9 b68a68','e6ddd4 b89483 89634b','fff9df f7dea9 dbaa6d'),
  rabbit: coat('底毛 耳内 腹毛', 'fffcf8 f5b1b3 fff5eb','c79e7a e9a39b fff2de','a1a6ad edb6b5 f6f8fa'),
  cockatiel: coat('羽色 脸颊 头冠', '83838d ff7a37 ffec87','c3b5a2 f76e33 ffee94','f6edc7 e78145 ffdb52','62cccc bfcacc ffe1c6'),
  ginger: coat('底毛 条纹 白斑', 'f5ac56 bd6027 fff9ee', 'f4cea1 cf915b fffbf1', 'db8841 9b4f27 ffead3', 'eeb77b b57442 fff7e9'),
  silver: coat('底毛 条纹 白斑', 'c3c5c4 575b63 fff9ee', 'ebedec 777b81 fffdf8', '999fa7 38393e eae9e6', 'bfb7ad 504943 fbf1e5'),
  british: coat('底毛 深毛 脸颊', '697280 48505e 969da7', '989ca3 737985 c2c4c4', 'b2a6a3 8c7f7f d7cbc6', '515863 343b44 868a93'),
  siamese: coat('底毛 面罩 四肢', 'f7efe1 7a5e4d 523b2f', 'f3f1e8 8c8c92 616673', 'f2dec3 684939 402c25', 'fff4e7 b49b8c 90786b'),
  ragdoll: coat('底毛 背毛 面罩', 'fdfaf4 cebda6 8a786a', 'fffdf9 d5d6d8 848894', 'fffbf4 b19a86 685047', 'fff9ed edcfb6 c59065'),
  tuxedo: coat('底毛 白斑', '2a2a2f fffdf7', '484e59 f6f6f4', '342a27 fff5e8', '202124 fcfaf4'),
  golden: coat('底毛 条纹', 'f7c261 b16c2b', 'e4ac61 915732', 'f9d798 c18a4d', 'd09553 754225'),
  lihua: coat('底毛 条纹 腹毛', '957655 413129 efd4a7', '806d58 332b26 e4c6a0', 'b69466 524131 f5deba', '908b84 393736 e2dbcf'),
  whiteCat: coat('底毛 左眼 右眼', 'fcfaf5 68b7ea e6a93c', 'fffdf9 59a8e6 dfa032', 'f5f1ea 7bc3ef edba4e', 'f8f6f2 4e9dd8 d98f28'),
  duckling: coat('身体 头顶 翅膀', 'ffd55b ffe277 ffec99', 'ffecab fff1bc fff5d3', 'edbb59 f7ce74 f9df97', 'f5d492 fbe3a8 fff0c8'),
  whiteDuck: coat('身体 头顶 翅膀', 'f7f3ea fffdf6 fffdf7', 'ede3d4 fff6e8 f6efe5', 'dfdfe1 f4f5f5 eceaeb', 'f3e4c9 fff5dd fcf0d6'),
  frog: coat('背部 肚皮 腮红 条纹', 'c1de63 fff0cd f5b093 83b449', '91ce6c fff3cd f9bb98 538f52', '9bc886 fff2da f9ac96 56895d', 'd3df71 fff6dc f8bf99 90ac43'),
  naiwaFrog: coat('背部 肚皮 手脚 眼圈', 'f6d757 f6ecd4 7f6e48 93c57b', 'fae072 f9f1dc 8c7a52 9ece86', 'eec848 f2e5c6 736340 84b86d', 'f7de68 f8efda 89774f a0cf88'),
  orangeFrog: coat('背部 肚皮 腮红 条纹', 'f7a846 fff0d2 f28d79 d46326', 'fba03c fff2d8 f59680 c8541e', 'f3b854 fff4dc f49b84 c96d28', 'f09238 ffeccf ee8470 bd4e1b'),
  mallard: coat('身体 头顶 胸羽', 'cacfd6 6bae5c a46e49', 'b4b6b3 2f6754 804730', 'c9c6bf 447c68 9b573a', 'a7aaa9 295655 704233'),
  goldenHamster: coat('背毛 肚皮 脸颊 鼻爪', 'f2be76 fffaf0 f3b0a2 f2a89e', 'f5c882 fffbf4 f6b8aa f5aea4', 'e8ab5e fff6e8 eda596 eb9f95', 'f0ca8c fffcf5 f4bcb0 f0aca2'),
  silverHamster: coat('底毛 背纹 耳背 鼻爪', 'f9f1e2 948d81 736960 f0a79d', 'fcf6ea 857f74 665e56 f4aea4', 'f2e8d6 a29a8c 7f756a ec9f95', 'f7efe0 7c7872 5f5a55 f2aba1'),
  greyHamster: coat('背毛 腹毛 白脸 鼻爪', '7b7f85 d4d6da f8f7f4 efa39c', '6d7178 c8cbd0 faf9f6 f2a9a2', '8c9096 dcdee2 fbfaf8 ed9e96', '75787d d0d2d6 f5f4f1 f0a59d')
};

export function readCoat(id, colors) {
  return coats[id].colors.map((fallback, i) => {
    const value = colors?.[i];
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
  });
}

const themes = {
  '薄荷汽水':'69e4c2 14779c fff8ce 4479fe', '蜜桃奶盖':'ffb9a9 fb607b fff3df 974857',
  '蓝莓牛奶':'a5aafa 5953a4 fde9ff f79aec', '海盐焦糖':'83c8ef 905337 ffe3a5 c4774f',
  '樱花抹茶':'eb9fbe 38855b fff2bd 86c853', '落日橘子':'ff984f be356d fff1a3 9e4690',
  '深海极光':'315188 37ead2 c7fdff 9384f9', '甜酷黑粉':'373144 ff68b3 ffbad3 8d49b6',
  '像素霓虹':'9a43fc 15f4fd f4ff66 fe399e', '黑芝麻':'504d5c bab4c9 fffdfc 86818b',
  '草莓西瓜':'ff6274 319d64 e2ffc0 12536a', '柠檬晴空':'ffe752 3591ef fff9d7 fb734c'
};

// One row per colour story: coat, shadow, deep mark, ivory, accent, soft blush.
// The channel order differs by species (e.g. a frog's belly is its second field).
const coordinated = {
  燕麦拿铁:'d9b995 a47a5b 694b3f fff5df d98952 eeaa9c',
  烤栗奶油:'bd8261 884e3b 583934 fff0d9 e9aa58 e99282',
  杏仁酥糖:'edc994 bf8550 764833 fff8e8 e18e46 f4ae99',
  蜂蜜松饼:'efb655 be7436 824625 fff2ca d96639 f39987',
  焦糖布丁:'dc995b 994e32 673c30 ffecc7 f2ba59 ef9884',
  桂花奶冻:'f3d883 c79542 885a30 fff9dc e88345 f1ad88',
  核桃可可:'967363 674739 432e29 ffe9cb e5a461 e99589',
  肉桂苹果:'ce7963 913e38 622e33 fff1d8 f2b856 f3a18b',
  奶油草莓:'f5acac c86272 854455 fff4e6 e37851 eb8788',
  桃子乌龙:'efb493 c67658 854939 fff2dd dd6750 e88985',
  玫瑰豆沙:'cc9296 9a5965 633a50 fff2eb e6a461 f79b9d',
  樱花牛乳:'f4c7d4 c47a97 824966 fff9ed e58a6b ef9d99',
  芋泥麻薯:'c0a6ce 8969a3 594669 fff4eb e7aa61 eda3ad',
  藤花薄雾:'ab9ac9 73609a 4b416a fbf4ff e7ab69 f2a2b1',
  蓝莓酸奶:'929dcc 5562a0 3c4164 f9f5ff f0b868 e89aa9',
  雨后晴空:'94c7dc 4d8aab 325570 f8f7ef f3ac60 efa798',
  海盐奶霜:'82b2c2 477788 324d5d f8f4e6 eaa86b f4a799',
  月光蓝灰:'8294aa 526379 31394d f5f5f3 e8b77a e89a99',
  薄荷奶绿:'9ad4bd 519781 326755 fff5da e89b57 f3a694',
  翡翠青柠:'70b7a6 31776c 235049 fbf3cf efb741 f5a190',
  青梨汽水:'bfd77e 719d4a 406336 fff6d9 f0a149 f3a38c',
  抹茶白玉:'a9bd83 6a854d 435733 fff4d4 e79750 f2a390',
  鼠尾草露:'99b39a 5e8068 3c5145 fdf3dc d59556 f09d8b',
  芝麻米糕:'8e8b90 595761 393642 fbf4ea e6a260 eb9a91'
};

// Only the named presets use breed-specific assignments.
function presetFields(id, row) {
  const [base,shade,deep,light,accent,rose]=row.split(' ').map(hex=>'#'+hex);
  switch(id) {
    case 'frog': case 'orangeFrog': return [base,light,rose,shade];
    case 'naiwaFrog': return [base,light,deep,shade];
    case 'goldenHamster': return [base,light,rose,'#e88c89'];
    case 'silverHamster': return [light,shade,deep,rose];
    case 'greyHamster': return [shade,base,light,rose];
    case 'siamese': case 'ragdoll': return [light,base,deep];
    case 'lamb': return [light,base,shade];
    case 'tuxedo': return [deep,light];
    case 'golden': return [base,shade];
    case 'whiteCat': return [light,shade,accent];
    case 'mallard': return [base,deep,accent];
    case 'duckling': case 'whiteDuck': return [base,light,light];
    case 'chick': return [base,'#e45f48','#f39a36'];
    case 'cockatiel': return [shade,'#f48043',light];
    case 'dino': return [base,accent,light];
    case 'snail': return [light,base,shade];
    case 'bee': return [base,deep,'#e1f5fc'];
    case 'rabbit': return [base,rose,light];
    case 'dachshund': return [shade,deep,accent];
    case 'dalmatian': return [light,deep,light];
    case 'raccoon': case 'beagle': case 'cornSnake': case 'lihua': return [base,deep,light];
    default: return [base,shade,light];
  }
}

function rollPresets(id) {
  return [
    ...coats[id].palettes.map((colors,i) => ({name:i ? '自然色 '+i : '品种原色',colors})),
    ...Object.entries(coordinated).map(([name,row])=>({name,colors:presetFields(id,row)}))
  ];
}

export function coatPresets(id) {
  // Keep the original high-contrast themes selectable, outside the dice pool.
  return [...rollPresets(id), ...Object.entries(themes).map(([name,row]) =>
    ({name,colors:row.split(' ').slice(0,coats[id].fields.length).map(v=>'#'+v)}))];
}

export function shuffleColors(current, random = Math.random) {
  const colors = [...current];
  for (let i=colors.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1));
    [colors[i],colors[j]]=[colors[j],colors[i]];
  }
  if (colors.every((hex,i)=>hex===current[i])) colors.push(colors.shift());
  return colors;
}

export function randomCoat(id, current, random = Math.random, scheme) {
  return generateColors(coats[id].fields.length,current,random,scheme);
}

export function randomPresetCoat(id, current, random = Math.random) {
  const choices = rollPresets(id).filter(({colors}) =>
    colors.some((hex,i)=>hex!==(current ?? coats[id].colors)[i]));
  return [...choices[Math.floor(random()*choices.length)].colors];
}

export function randomNaturalCoat(id, current, random = Math.random) {
  const {palettes} = coats[id];
  const index = Math.floor(random() * palettes.length);
  const next = palettes[(index + 1) % palettes.length];
  const t = 0.1 + random() * 0.8;
  const colors = palettes[index].map((hex, i) => '#' + [1, 3, 5].map(start => {
    const a = parseInt(hex.slice(start, start + 2), 16);
    const b = parseInt(next[i].slice(start, start + 2), 16);
    return Math.round(a + (b - a) * t).toString(16).padStart(2, '0');
  }).join(''));
  return colors.every((hex, i) => hex === current?.[i]) ? [...next] : colors;
}

export function packedColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  return packRGBA(n >> 16, (n >> 8) & 255, n & 255);
}

// Extra transition tones are computed once per skin, shared by WebGL and CPU.
export function coatPalette(id, colors = coats[id].colors) {
  const palette = colors.map(packedColor);
  const [base, mid, dark] = palette;
  const original = colors.every((hex, i) => hex === coats[id].colors[i]);
  if (id === 'siamese') {
    palette.push(...(original ? ['#dfc4a8', '#c2a289', '#5a4235', '#8c6d59'].map(packedColor)
      : [blend32(base, mid, 0.28), blend32(base, mid, 0.5), blend32(mid, dark, 0.8), blend32(base, dark, 0.68)]));
  } else if (id === 'ragdoll') {
    palette.push(...(original ? ['#b8a58e', '#62544a'].map(packedColor)
      : [blend32(mid, dark, 0.32), blend32(dark, packRGBA(0, 0, 0), 0.29)]));
  }
  return palette;
}
