import {packRGBA, blend32} from '../engine/render/color.js';

// The first row is the original skin. Interpolate whole rows together so
// darker markings, pale socks and the underlying fur stay coordinated.
function coat(fields, ...rows) {
  const palettes = rows.map(row => row.split(' ').map(hex => '#' + hex));
  return {fields: fields.split(' '), colors: palettes[0], palettes};
}

export const coats = {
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

export function randomCoat(id, current, random = Math.random) {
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
