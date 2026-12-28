import { packRGBA } from '../../engine/render/color.js';

export const PAL = {
  inkHex:   '#2E231D',
  furHex:   '#F7EFE1',
  maskHex:  '#7A5E4D',
  pointHex: '#523B2F',
  earInHex: '#9C7C6F',
  eyeHex:   '#161218',
  pinkHex:  '#EA9D95'
};

export const COL_EARIN     = packRGBA(0x9A, 0x7A, 0x6D);
export const COL_EARIN_WARM= packRGBA(0xC8, 0x95, 0x8A);
export const COL_EYE       = packRGBA(0x16, 0x12, 0x11);
export const COL_EYE_RIM   = packRGBA(0x0F, 0x0C, 0x0B);
export const COL_EYE_MID   = packRGBA(0x28, 0x22, 0x20);
export const COL_EYE_MATTE = packRGBA(0x4E, 0x44, 0x40);
export const COL_PINK      = packRGBA(0xEA, 0x9D, 0x95);
export const COL_BLUSH     = packRGBA(0xEE, 0x8C, 0x88);
export const COL_PAD       = packRGBA(0x84, 0x5C, 0x52);
