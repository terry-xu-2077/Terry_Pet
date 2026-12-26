import {packRGBA as rgb, blend32} from '../../engine/render/color.js';
import {smoothstep} from '../../engine/math.js';

// 1. White Duck (小白鸭)
export const whiteDuck = {
  body: () => rgb(247, 243, 234),
  head: () => rgb(255, 253, 246),
  wing: () => rgb(255, 253, 247),
  bill: () => rgb(255, 148, 56),
  foot: rgb(244, 131, 42)
};

// 2. Mallard (绿头鸭) — clean kawaii flat-style palette:
//    fresh leaf-green head with subtle light eye-ring, crisp white collar,
//    warm caramel-brown chest band, soft light-grey body/wings, butter-yellow bill & feet.
const malGreen = rgb(107, 174, 92);
const malEyeRing = rgb(222, 240, 208);
const malWhite = rgb(250, 250, 248);
const malChest = rgb(164, 110, 73);
const malGrey = rgb(202, 207, 214);
const malYellow = rgb(252, 206, 68);

export const mallard = {
  foot: malYellow,
  bill: () => malYellow,
  wing(x, y, z) {
    // Soft grey-to-white gradient toward the wingtips and trailing edge (pure white tips)
    const tip = Math.min(1, smoothstep(13.5, 20.5, Math.abs(x)) * 0.75 + smoothstep(2.5, -6.5, z) * 0.9);
    return blend32(malGrey, malWhite, tip);
  },
  head(x, y, z) {
    let col = malGreen;
    // Soft pale eye-ring around the black bead eyes so they read cleanly on the green head
    const de = Math.hypot(Math.abs(x) - 10, y, z - 16);
    col = blend32(col, malEyeRing, smoothstep(3.9, 3.0, de));
    // Crisp white collar band at the lower base of the head/neck
    col = blend32(col, malWhite, smoothstep(-13.2, -15.0, y));
    return col;
  },
  body(x, y, z) {
    // Crisp layered bands: white collar at neck top -> caramel-brown chest band -> grey-to-white body & pure white tail
    if (y > 12.2 && z > -2) {
      const greenTop = smoothstep(17.0, 19.5, y);
      const whiteBand = smoothstep(12.2, 14.2, y);
      return blend32(blend32(malChest, malWhite, whiteBand), malGreen, greenTop);
    }
    // Smooth grey-to-white gradient from mid-body toward the tail (pure white tail) and soft belly highlight
    const tailWhite = smoothstep(3.0, -14.5, z);
    const bellyFade = smoothstep(4.0, -13.0, y) * 0.45;
    let col = blend32(malGrey, malWhite, Math.min(1, Math.max(tailWhite, bellyFade)));
    // Slanted caramel-brown chest band wrapping across the front & upper sides, matching illustration 1
    const bandTop = 12.8 - Math.max(0, -z) * 0.25;
    const bandBot = -1.5 + Math.max(0, -z) * 0.42;
    const inChest = smoothstep(bandBot - 1.2, bandBot + 1.2, y)
      * smoothstep(bandTop + 1.2, bandTop - 1.2, y)
      * smoothstep(-4.5, 2.5, z);
    // Thin white collar edge right above the brown band on the upper front chest
    const whiteTop = smoothstep(9.5, 11.6, y) * smoothstep(-3, 4, z);
    col = blend32(col, malChest, inChest);
    col = blend32(col, malWhite, whiteTop);
    return col;
  }
};
