// WebGL2 GPU-accelerated 3D plush renderer (default when supported; draw.js falls back to CPU automatically)
import { PART_PATTERN } from '../../animals/cat/parts.js';
import { PUPIL } from './matte-eye.js';
import { MODEL_W, MODEL_H, MODEL_X0, MODEL_Y0, OUTLINE_R_MODEL } from './surface.js';
import { TAIL_SEGS } from '../../animals/cat/skeleton.js';
import { TAU, clamp, mix, smoothstep, ramp, sub3, nrm3, CAM_AXES, xfAxes } from '../math.js';
const { abs, min, max, sqrt, floor, ceil, round } = Math;

export const MAX_PRIMS = 512;
const FLOATS_PER_PRIM = 12; // cx,cy,cz,r, xx,yy,xy,zx, zy,zz,part,clip
const SOFTEN_R_MODEL = 1.75;

const gpuPools = new WeakMap();

export const CAT_COAT_IDS = {
  siamese: 0, british: 1, ragdoll: 2, silver: 3, ginger: 4, tuxedo: 5, golden: 6, lihua: 7, whiteCat: 8
};
export const DUCK_PLUMAGE_IDS = {
  duckling: 0, whiteDuck: 1, mallard: 2
};
export const FROG_COAT_IDS = {
  frog: 0, naiwaFrog: 1, orangeFrog: 2
};
export const HAMSTER_COAT_IDS = {
  goldenHamster: 0, silverHamster: 1, greyHamster: 2
};

const MODEL_TO_NDC = `
vec2 modelToNdc(vec2 p) {
  return vec2(
    ((p.x + ${MODEL_X0.toFixed(1)}) / ${MODEL_W.toFixed(1)}) * 2.0 - 1.0,
    1.0 - ((p.y + ${MODEL_Y0.toFixed(1)}) / ${MODEL_H.toFixed(1)}) * 2.0
  );
}
`;
const GEO_OUTPUT = `
// Larger z is closer to the viewer.
void writeGeometry(float z, float part) {
  gl_FragDepth = clamp(0.5 - z * 0.0025, 0.0001, 0.9999);
  outGeo = vec4(z, part, 1.0, 1.0);
}
`;

// --- Pass 1: Analytic ellipsoids and indexed triangles share a hardware depth buffer ---
const VS_ELLIPSOID = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec4 iCenterR;  // cx, cy, cz, r
layout(location = 2) in vec4 iQuadZ1;   // xx, yy, xy, zx
layout(location = 3) in vec4 iZ2Part;   // zy, zz, part, clip

out vec2 vModelPos;
flat out vec3 vCenter;
flat out vec3 vQuad;
flat out vec3 vZCoef;
flat out float vPart, vClip;
${MODEL_TO_NDC}

void main() {
  float padR = iCenterR.w + 1.5;
  vec2 mp = iCenterR.xy + aQuad * padR;
  vModelPos = mp;
  vCenter = iCenterR.xyz;
  vQuad = iQuadZ1.xyz;
  vZCoef = vec3(iQuadZ1.w, iZ2Part.x, iZ2Part.y);
  vPart = iZ2Part.z;
  vClip = iZ2Part.w;
  gl_Position = vec4(modelToNdc(mp), 0.0, 1.0);
}`;

const FS_ELLIPSOID = `#version 300 es
precision highp float;
in vec2 vModelPos;
flat in vec3 vCenter;
flat in vec3 vQuad;
flat in vec3 vZCoef;
flat in float vPart, vClip;
uniform vec4 uClipPlane;
out vec4 outGeo;
${GEO_OUTPUT}

void main() {
  vec2 d = vModelPos - vCenter.xy;
  float inside = 1.0 - vQuad.y * d.y * d.y - d.x * (vQuad.x * d.x + vQuad.z * d.y);
  if (inside <= 0.0) discard;
  float z = vCenter.z + d.x * vZCoef.x + d.y * vZCoef.y + sqrt(inside * vZCoef.z);
  if (vClip > 0.5 && dot(uClipPlane.xyz, vec3(vModelPos, z)) < uClipPlane.w) discard;
  writeGeometry(z, vPart);
}`;

const VS_MESH = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
out float vDepth;
${MODEL_TO_NDC}

void main() {
  vDepth = aPosition.z;
  gl_Position = vec4(modelToNdc(aPosition.xy), 0.0, 1.0);
}`;

const FS_MESH = `#version 300 es
precision highp float;
in float vDepth;
uniform float uPart;
out vec4 outGeo;
${GEO_OUTPUT}

void main() {
  writeGeometry(vDepth, uPart);
}`;

// --- Fullscreen triangle vertex shader for Pass 2 & Pass 3 ---
const VS_FULL = `#version 300 es
precision highp float;
void main() {
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// --- Pass 2: Morphological corner rounding (softenSurface) ---
const FS_SOFTEN = `#version 300 es
precision highp float;
uniform sampler2D uGeoTex;
uniform ivec2 uSize;
uniform int uSoftD;
out vec4 outSoft;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 cur = texelFetch(uGeoTex, p, 0);
  if (cur.y >= 143.5) {
    outSoft = cur;
    return;
  }
  int d = uSoftD;
  int fullArea = (2 * d + 1) * (2 * d + 1);
  int low = int(0.468 * float(fullArea));
  int score = 0;
  for (int dy = -d; dy <= d; dy++) {
    for (int dx = -d; dx <= d; dx++) {
      ivec2 q = clamp(p + ivec2(dx, dy), ivec2(0), uSize - 1);
      if (texelFetch(uGeoTex, q, 0).y > 0.5) score++;
    }
  }
  if (score < low) {
    outSoft = vec4(0.0);
    return;
  }
  if (cur.y > 0.5) {
    outSoft = cur;
    return;
  }
  for (int n = 1; n <= d; n++) {
    vec4 nb;
    nb = texelFetch(uGeoTex, clamp(p + ivec2(n, 0), ivec2(0), uSize - 1), 0);
    if (nb.y > 0.5) { outSoft = nb; return; }
    nb = texelFetch(uGeoTex, clamp(p + ivec2(0, -n), ivec2(0), uSize - 1), 0);
    if (nb.y > 0.5) { outSoft = nb; return; }
    nb = texelFetch(uGeoTex, clamp(p + ivec2(-n, 0), ivec2(0), uSize - 1), 0);
    if (nb.y > 0.5) { outSoft = nb; return; }
    nb = texelFetch(uGeoTex, clamp(p + ivec2(0, n), ivec2(0), uSize - 1), 0);
    if (nb.y > 0.5) { outSoft = nb; return; }
  }
  outSoft = vec4(0.0);
}`;

// --- Pass 3: Outer outline + interior creases + plush normals + procedural coat/face/accessories ---
const FS_SHADE = `#version 300 es
precision highp float;

uniform sampler2D uSoftTex;
uniform ivec2 uSize;
uniform int uSamples;
uniform float uOutlineRadius;
uniform int uKind;        // 0 = cat, 1 = duck, 2 = frog
uniform int uVariant;     // coatId (0..7) or plumageId (0..2)
uniform vec3 uCoat[7];
uniform vec3 uAccPal[16]; // accessory palette for part >= 128

// Cat / Duck shared rig uniforms
uniform vec3 uHeadPos;
uniform vec3 uFaceSide, uFaceUp, uFaceNose;
uniform float uInvHS;

// Cat-specific uniforms
uniform vec3 uHipsPos;
uniform vec3 uBodyFwd, uBodyBack, uBodySide;
uniform float uInvSpan;
uniform vec3 uEarBase[2], uEarSide[2], uEarUp[2], uEarNose[2];
uniform vec3 uPawCenter[4], uLegUp[4], uPawSide[4], uPawUp[4], uPawNose[4];
uniform float uLegSole[4];
uniform float uSitS;
uniform float uEyeSheen;
uniform vec4 uPupilPlanes[4]; // U and V planes for each eye
uniform vec4 uEyeParam1;  // lookX, lookY, open, happy
uniform vec4 uEyeParam2;  // dizzy, mOpen, blush, eyePhase
uniform vec4 uEyeL;       // ex0, ez0, tanX, tanZ
uniform vec4 uEyeR;       // ex0, ez0, tanX, tanZ
uniform vec4 uFaceGeom1;  // sideView, invRxMask, invRxSnout, maxMouthX
uniform vec4 uFaceGeom2;  // cxW, cyW, rW, invNoseX
uniform vec3 uTailCols[29];

// Duck-specific uniforms
uniform vec3 uBodyFramePos, uBodyFrameSide, uBodyFrameUp, uBodyFrameNose;

out vec4 outColor;

const float TAU = 6.28318530718;
const vec3 COL_INK = vec3(0x2E, 0x23, 0x1D) / 255.0;

// Cat palette constants
#define COL_FUR uCoat[0]
#define COL_MASK uCoat[1]
#define COL_POINT uCoat[2]
#define COL_SADDLE uCoat[3]
#define COL_AIRBRUSH uCoat[4]
#define COL_MASK_DEEP uCoat[5]
#define COL_TAIL_ROOT uCoat[6]
const vec3 COL_EARIN      = vec3(0x9A, 0x7A, 0x6D) / 255.0;
const vec3 COL_EARIN_WARM = vec3(0xC8, 0x95, 0x8A) / 255.0;
const vec3 COL_EYE        = vec3(0x16, 0x12, 0x11) / 255.0;
const vec3 COL_EYE_RIM    = vec3(0x0F, 0x0C, 0x0B) / 255.0;
const vec3 COL_EYE_MID    = vec3(0x28, 0x22, 0x20) / 255.0;
const vec3 COL_EYE_MATTE  = vec3(0x4E, 0x44, 0x40) / 255.0;
const vec3 COL_PINK       = vec3(0xEA, 0x9D, 0x95) / 255.0;
const vec3 COL_BLUSH      = vec3(0xEE, 0x8C, 0x88) / 255.0;
const vec3 COL_PAD        = vec3(0x84, 0x5C, 0x52) / 255.0;

float rampf(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }
float fadef(float d) { return smoothstep(-0.7, 0.7, d); }

vec3 velvet(vec3 col, float shade, float rim) {
  vec3 c = col;
  if (shade < 0.0) {
    float s = clamp(-shade, 0.0, 0.92);
    c *= vec3(1.0 - 0.23 * s, 1.0 - 0.28 * s, 1.0 - 0.32 * s);
  } else if (shade > 0.0) {
    float h = clamp(shade * 0.46, 0.0, 0.26);
    c = mix(c, vec3(1.0, 252.0 / 255.0, 243.0 / 255.0), h);
  }
  if (rim > 0.01) {
    float rm = clamp(rim, 0.0, 0.22);
    c = min(vec3(1.0), c + (vec3(1.0, 248.0 / 255.0, 238.0 / 255.0) - c * 0.55) * rm);
  }
  return c;
}

bool samePlushGroup(int a, int b) {
  if (a == b) return true;
  if (a >= 128 || b >= 128) return false;
  if (uKind == 3) {
    bool limb = ((a == 7 || a == 8) && b == 9) || (a == 9 && (b == 7 || b == 8));
    bool ear = (a == 3 && b == 4) || (a == 4 && b == 3);
    return (a <= 2 && b <= 2) || limb || ear;
  }
  if (uKind == 2) return (a <= 3 && b <= 3) || ((a == 7 || a == 8) && b == 10) || (a == 10 && (b == 7 || b == 8));
  if (uKind == 1) return false; // duck: only same part
  // Cat:
  if (a >= 16 && b >= 16) return true;
  bool aBody = (a == 1) || (a >= 8 && a < 16);
  bool bBody = (b == 1) || (b >= 8 && b < 16);
  return aBody && bBody;
}

bool castsCrease(int id) {
  if (id >= 128) return true;
  if (uKind == 3) return id == 7 || id == 8 || id == 9 || id == 3 || id == 10 || id == 11;
  if (uKind == 2) return id == 7 || id == 8 || id == 10;
  if (uKind == 1) return id == 2 || id == 5 || id == 3; // duck: HEAD, WING, BILL
  return id != 1 && id != 3 && id != 4; // cat: not TRUNK, EAR_L, EAR_R
}

float creaseWeight(int id, int nb, float dz) {
  if (nb == 0 || id == nb) return 0.0;
  if (id >= 128 || nb >= 128) {
    float str = id >= 144 ? 0.18 : (id >= 128 && nb >= 128) ? 0.4 : 0.83;
    return str * smoothstep(0.5, 3.2, dz);
  }
  if (uKind == 3) {
    bool limb = ((id == 7 || id == 8) && nb == 9) || (id == 9 && (nb == 7 || nb == 8));
    bool ear = (id == 3 && nb == 4) || (id == 4 && nb == 3);
    if (limb || ear) return 0.0;
    return 0.72 * smoothstep(2.6, 8.2, dz);
  }
  if (uKind == 2) {
    if (((id == 7 || id == 8) && nb == 10) || (id == 10 && (nb == 7 || nb == 8))) return 0.0;
    return 0.74 * smoothstep(3.0, 9.0, dz);
  }
  if (uKind == 1) return rampf(dz, 2.0, 6.0);
  // Cat:
  if (id == 3 || id == 4 || nb == 3 || nb == 4) return 0.0;
  if (id >= 16 && nb >= 16) return 0.0;
  bool idLeg = id >= 8 && id < 16;
  bool nbLeg = nb >= 8 && nb < 16;
  if (idLeg && nbLeg && ((id - 8) & 3) == ((nb - 8) & 3)) return 0.0;
  if (id == 2) return rampf(dz, 5.8, 9.2);
  if (id >= 8 && id < 12 && nb == 1) return rampf(dz, 11.8, 15.8);
  if (id >= 12 && id < 16 && nb == 1) return rampf(dz, 8.2, 11.8);
  return rampf(dz, 5.0, 8.4);
}

// --- Cat Coat Procedural Functions (exact port of coats.js) ---
float ribStripes(float u, float h, float x, float count) {
  float bend = 0.19 * sin(0.15 * h) - 0.21 * sin(0.14 * abs(x));
  float wave = cos(TAU * (count * u + bend));
  return smoothstep(0.37, 0.78, wave) * smoothstep(-16.0, -7.0, h) * smoothstep(0.0, 8.0, abs(x) + 0.72 * h);
}

vec3 catCoatHead(int v, float x, float y, float z) {
  // Companion variants share the same eye planes. Keep in sync with companionCoat.
  if (v >= 9) {
    float a = abs(x);
    if (v == 30 && z>1.0) {
      float m=length(vec2((a-11.0)/10.4,(y-1.7+0.28*(a-10.0))/6.5));
      if(m<1.0) return uCoat[1];
      if(m<1.33 || y < -3.0) return uCoat[2];
    }
    if (v == 20) return uCoat[1];
    if (v == 16 && z>4.0 && length(vec2(a-10.0,1.7*(y-8.0)))<3.1) return uCoat[5];
    if (v>=24 && v<=26 && z>4.0 && length(vec2(a-13.6,1.72*(y+(v==24?-3.0:3.6))))<3.9) return uCoat[4];
    if (v == 28) {
      if (y < -5.1+0.003*a*a) return uCoat[2];
      if (z>4.0 && length(vec2(a-18.0,1.48*(y-2.0)))<2.6) return uCoat[1];
      if (y>9.0 && length(vec2(a-6.0,z+3.0))<3.4) return uCoat[1];
    }
    if (v == 29 && y < -8.0+0.007*a*a) return uCoat[2];
    if (v == 19 && y>5.0 && length(vec2(0.82*x,z+2.0))<9.0) return uCoat[1];
    if (v == 14 && length(vec2(x+12.0,y-5.0)) < 8.0) return uCoat[1];
    if (z > 1.0) {
      if ((v == 10 || v == 12 || v == 16) && a < 3.0+max(0.0,4.0-y)*0.55) return uCoat[2];
      if (v == 11 && y < 8.0-0.05*(a-10.0)*(a-10.0)) return uCoat[2];
      if ((v == 9 || v == 17) && length(vec2(a-9.0,1.6*(y-7.0))) < 3.3) return uCoat[2];
      if (v <= 17 && y < -5.0+0.15*a) return uCoat[2];
    }
    return uCoat[0];
  }
  vec3 cWhite = uCoat[2];
  if (v == 1) { // british
    vec3 blue = uCoat[0];
    vec3 light = uCoat[2];
    return mix(blue, light, smoothstep(1.0, 0.0, length(vec2(x / 12.0, (y + 5.0) / 8.0))) * fadef(z - 8.0));
  }
  if (v == 2) { // ragdoll
    vec3 ragFur = uCoat[0];
    vec3 ragSaddle = uCoat[1];
    vec3 ragMask = uCoat[2];
    vec3 ragDeep = uCoat[4];
    float a = abs(x);
    vec3 hood = mix(ragSaddle, ragMask, smoothstep(-6.0, 9.0, z));
    hood = mix(hood, ragDeep, smoothstep(2.0, 13.0, z) * smoothstep(5.0, 14.0, a) * 0.45);
    hood = mix(hood, ragFur, smoothstep(0.0, -14.0, z) * smoothstep(4.0, -10.0, y) * 0.65);
    float dyCap = y > 4.5 ? y - 4.5 : (y < -2.0 ? -2.0 - y : 0.0);
    float flare = max(0.0, 4.5 - y) * 0.36;
    float capsule = smoothstep(6.2 + flare, 2.2 + flare, length(vec2(x, dyCap))) * smoothstep(1.5, 9.5, z);
    float muzzleEdge = -1.4 - max(0.0, a - 6.5) * 0.42;
    float lowerWhite = smoothstep(muzzleEdge + 3.2, muzzleEdge - 3.2, y) * smoothstep(-2.0, 8.0, z);
    float chinWhite = smoothstep(-8.0, -13.5, y);
    return mix(hood, ragFur, max(capsule, max(lowerWhite, chinWhite)));
  }
  if (v == 3 || v == 4) { // silver / ginger tabby
    bool bib = (v == 4);
    vec3 base = uCoat[0];
    vec3 stripe = uCoat[1];
    float a = abs(x);
    float forehead = min(a - 1.65, abs(a - 4.4 - y * 0.23) - 1.4);
    float brow = fadef(-forehead) * smoothstep(4.0 + a * 0.26, 7.0 + a * 0.26, y);
    float whisker = min(abs(y + 3.8 - a * 0.18), abs(y + 8.0 - a * 0.23));
    float cheek = fadef(1.35 - whisker) * smoothstep(14.0, 19.0, a) * smoothstep(-6.0, 6.0, z);
    vec3 patchC = mix(base, stripe, max(brow, cheek));
    float muzzle = fadef((bib ? 9.0 : 7.0) - length(vec2(x, (y + 7.0) * 0.86))) * smoothstep(4.0, 11.0, z);
    return mix(patchC, cWhite, max(muzzle, smoothstep(-8.0, -14.0, y)));
  }
  if (v == 5) { // tuxedo
    vec3 ink = uCoat[0];
    vec3 porc = uCoat[1];
    float a = abs(x);
    float dyCap = y > 4.5 ? y - 4.5 : (y < -2.0 ? -2.0 - y : 0.0);
    float flare = max(0.0, 4.5 - y) * 0.36;
    float capsule = smoothstep(4.9 + flare, 3.5 + flare, length(vec2(x, dyCap))) * smoothstep(1.5, 6.5, z);
    float muzzleEdge = -1.4 - max(0.0, a - 6.5) * 0.42;
    float lowerWhite = smoothstep(muzzleEdge + 1.0, muzzleEdge - 1.0, y) * smoothstep(-1.0, 6.0, z);
    float chinWhite = smoothstep(-8.5, -11.5, y);
    return mix(ink, porc, max(capsule, max(lowerWhite, chinWhite)));
  }
  if (v == 6) { // golden
    vec3 honey = uCoat[0];
    vec3 caramel = uCoat[1];
    float a = abs(x);
    float crown = min(a, abs(a - 4.2 - 0.12 * y));
    float brow = fadef(1.12 - crown) * smoothstep(6.0 + 0.14 * a, 10.0 + 0.14 * a, y);
    float whisker = min(abs(y - 1.5 + (a - 17.0) * 0.18), abs(y + 4.0));
    float cheek = fadef(1.05 - whisker) * smoothstep(13.5, 19.0, a) * smoothstep(-4.0, 7.0, z);
    return mix(honey, caramel, max(brow, cheek));
  }
  if (v == 7) { // lihua
    vec3 tawny = uCoat[0];
    vec3 umber = uCoat[1];
    vec3 oat = uCoat[2];
    float a = abs(x);
    float fork = abs(a - 0.3 * (y - 6.0));
    float m = min(fork, abs(a - 7.5 + 0.45 * cos(y * 0.44)));
    float brow = fadef(1.55 - m) * smoothstep(4.5 + a * 0.1, 8.0 + a * 0.1, y) * smoothstep(-14.0, -4.0, z);
    float temple = min(abs(y - 0.55 * (a - 11.0)), abs(y + 5.8 - 0.24 * (a - 11.0)));
    float stripe = fadef(1.37 - temple) * smoothstep(11.0, 16.0, a) * smoothstep(-8.0, 0.0, z);
    float chin = fadef(8.4 - length(vec2(x, y + 8.0))) * smoothstep(3.0, 10.0, z);
    vec3 base = mix(tawny, oat, max(chin, smoothstep(-6.0, -14.0, y)));
    return mix(base, umber, max(brow, stripe));
  }
  if (v == 8) return uCoat[0];
  // 0 = siamese
  vec3 col = COL_FUR;
  if (z > 0.6) {
    vec3 mv = vec3(x * uFaceGeom1.y, (y + 0.9) / 12.2, max(0.0, 14.2 - z) / 11.6);
    float rMask = length(mv);
    float fHalo = smoothstep(1.26, 0.84, rMask) * smoothstep(0.6, 3.2, z);
    if (fHalo > 0.005) {
      col = mix(COL_FUR, COL_AIRBRUSH, fHalo * 0.82);
      float fCore = smoothstep(1.06, 0.76, rMask);
      col = mix(col, COL_MASK, fCore);
      vec3 sv = vec3(x * uFaceGeom1.z, (y + 1.8) / 7.6, max(0.0, 15.6 - z) / 8.5);
      float fDeep = smoothstep(1.15, 0.32, length(sv)) * fCore;
      col = mix(col, COL_MASK_DEEP, fDeep * 0.52);
    }
  }
  return col;
}

vec3 catCoatBody(int v, float u, float h, float x) {
  if (v >= 9) {
    if (v == 12 && h > 0.0 && u < 0.85) return uCoat[1];
    if (v == 14 && sin(16.0*u+0.22*x)*cos(0.37*h+0.22*x) > 0.57) return uCoat[1];
    return v < 19 && (h < -9.0 || (u > 1.02 && h < 0.0)) ? uCoat[2] : uCoat[0];
  }
  vec3 cWhite = uCoat[2];
  if (v == 1) {
    vec3 blue = uCoat[0], slate = uCoat[1];
    return mix(blue, slate, smoothstep(2.0, 16.0, h) * 0.3);
  }
  if (v == 2) {
    vec3 ragFur = uCoat[0];
    vec3 ragSaddle = uCoat[1], ragMid = uCoat[3];
    float saddle = smoothstep(-4.5, 5.5, h) * smoothstep(0.96, 0.48, u);
    vec3 sh = mix(ragSaddle, ragMid, smoothstep(3.0, 13.0, h) * 0.6);
    return mix(ragFur, sh, saddle * 0.92);
  }
  if (v == 3 || v == 4) {
    bool bib = (v == 4);
    vec3 base = uCoat[0];
    vec3 stripe = uCoat[1];
    float bands = cos((u * 3.4 + 0.17 * sin(h * 0.19)) * TAU);
    vec3 backC = mix(base, stripe, smoothstep(0.26, 0.72, bands) * smoothstep(-8.0, 7.0, h));
    return mix(backC, cWhite, smoothstep(-3.0, -9.0, h) * (bib ? 1.0 : 0.62));
  }
  if (v == 5) {
    vec3 ink = uCoat[0], porc = uCoat[1];
    float bib = fadef(11.7 - length(vec2(x, max(0.0, 1.4 - u) * 16.0)));
    return mix(ink, porc, bib * smoothstep(7.0, -1.0, h));
  }
  if (v == 6) {
    vec3 honey = uCoat[0], caramel = uCoat[1];
    return mix(honey, caramel, ribStripes(u, h, x, 3.2));
  }
  if (v == 7) {
    vec3 tawny = uCoat[0], umber = uCoat[1], oat = uCoat[2];
    float ridge = fadef(2.35 - abs(x)) * smoothstep(5.0, 11.0, h);
    vec3 base = mix(tawny, oat, smoothstep(-6.0, -14.0, h));
    return mix(base, umber, max(ridge, ribStripes(u, h, x, 3.8)));
  }
  if (v == 8) return uCoat[0];
  float saddle = smoothstep(-4.0, 13.5, h) * smoothstep(1.12, 0.28, u) * smoothstep(-0.22, 0.22, u);
  return mix(COL_FUR, COL_SADDLE, saddle * 0.42);
}

vec3 catCoatLeg(int v, float h, float sitS, int legIdx) {
  if (v >= 9) return h < 5.0 ? uCoat[2] : uCoat[0];
  vec3 cWhite = uCoat[2];
  if (v == 1) return mix(uCoat[1], uCoat[0], smoothstep(0.0, 10.0, h));
  if (v == 2) return uCoat[0];
  if (v == 3 || v == 4) {
    vec3 base = uCoat[0];
    vec3 stripe = uCoat[1];
    float band = fadef(1.0 - abs(h - 11.0));
    return mix(cWhite, mix(base, stripe, band), smoothstep(4.0, 9.0, h));
  }
  if (v == 5) return mix(uCoat[1], uCoat[0], fadef(h - 3.1));
  if (v == 6) {
    vec3 honey = uCoat[0], caramel = uCoat[1];
    return mix(honey, caramel, fadef(0.95 - min(abs(h - 7.5), abs(h - 13.5))));
  }
  if (v == 7) {
    vec3 tawny = uCoat[0], umber = uCoat[1];
    float bands = fadef(1.2 - min(abs(h - 8.0), abs(h - 14.0)));
    return mix(tawny, umber, max(bands, 0.44 * smoothstep(5.0, 0.0, h)));
  }
  if (v == 8) return uCoat[0];
  float sockCore = legIdx < 2 ? mix(4.6, 5.0, sitS) : mix(4.8, 3.2, sitS);
  float sockFade = legIdx < 2 ? mix(10.8, 10.6, sitS) : mix(11.2, 7.6, sitS);
  float fMid = smoothstep(sockFade, sockCore, h);
  float fDeep = smoothstep(sockCore + 2.4, sockCore - 0.8, h);
  return mix(mix(COL_FUR, COL_AIRBRUSH, fMid * 0.85), COL_POINT, fDeep);
}

vec3 matteEye(float nu, float nv, float rNorm2, float rNorm, float brightness) {
  float nzEye = sqrt(max(0.0, 1.0 - min(1.0, rNorm2)));
  float ndotl = clamp(-0.38 * nu + 0.52 * nv + 0.76 * nzEye, 0.0, 1.0);
  float rimDark = smoothstep(0.72, 0.98, rNorm);
  vec3 eCol = mix(COL_EYE, COL_EYE_MID, smoothstep(0.18, 0.92, ndotl) * (1.0 - rimDark * 0.7));
  float nd2 = ndotl * ndotl;
  float sheen = nd2 * nd2 * (1.0 - smoothstep(0.48, 0.95, rNorm));
  eCol = mix(eCol, COL_EYE_MATTE, sheen * 0.86 * brightness);
  return mix(eCol, COL_EYE_RIM, rimDark * 0.65);
}

vec3 projectedEye(vec3 q) {
  if (uEyeSheen < 0.0) return COL_EYE;
  int i = dot(q - uHeadPos, uFaceSide) >= 0.0 ? 0 : 2;
  float u = dot(uPupilPlanes[i], vec4(q,1.0));
  float v = dot(uPupilPlanes[i+1], vec4(q,1.0));
  float r2 = u*u + v*v;
  return matteEye(u,v,r2,sqrt(r2),uEyeSheen);
}

// Local-space companion markings, mirroring companionCoat.pattern.
vec3 companionPattern(int v, vec3 d) {
  float x=dot(d,uBodyFrameSide), y=dot(d,uBodyFrameUp), z=dot(d,uBodyFrameNose);
  if (v==18) {
    float r=length(vec2(x/16.0,z/14.0));
    return mix(uCoat[4],uCoat[6],smoothstep(0.69,0.82,r));
  }
  if (v==27) {
    if (y<1.6) return uCoat[2];
    bool seam=abs(y-14.8)<1.12 || (y<15.0 && abs(sin(4.0*atan(x,z)))*length(vec2(x,z))<4.1);
    return seam ? mix(uCoat[1],uCoat[3],0.52) : uCoat[1];
  }
  if (v==28) {
    if(z < -16.0) return cos((z+20.0)*0.53)>0.45 ? uCoat[1] : uCoat[0];
    if(abs(x)>9.0 && (length(vec2(y-6.0,z+7.0))<2.8 || length(vec2(y-3.0,z-1.0))<2.15 ||
        length(vec2(y+3.0,z+5.0))<1.8)) return uCoat[1];
    return uCoat[0];
  }
  if (v==29) {
    if (y < -9.0) return uCoat[2];
    float n=(z-0.23*y+28.0)/11.0;
    return y>3.0 && abs(n-round(n))<0.016*(y-3.0) ? uCoat[1] : uCoat[0];
  }
  if (v==26) return abs(y-1.0)<3.6 || abs(y+10.0)<3.4 ? uCoat[1] : uCoat[0];
  if (v==25) {
    float r=length(vec2(y/24.0,z/23.0));
    float a=atan(y/24.0,z/23.0)+1.2+(r-0.82)*12.9;
    return r<0.92 && (r<0.09 || cos(a)>0.54) ? uCoat[2] : uCoat[1];
  }
  float t=clamp((8.0-z)/91.0,0.0,1.0), r=10.0-8.0*t*t*t;
  float h=(y-10.0+8.0*t*t*t)/r;
  if(h < -0.38) return uCoat[2];
  return cos(52.36*t)>1.3-2.0*h ? uCoat[1] : uCoat[0];
}

vec3 shadeCatPixel(int id, vec3 q, float shade, float rim, float aa) {
  int v = uVariant;
  if (id == ${PUPIL}) return projectedEye(q);
  if (id==${PART_PATTERN}) return velvet(companionPattern(v,q-uBodyFramePos),shade,rim);
  if (v >= 9 && id >= 60) return velvet(uCoat[clamp(id-60,0,6)], shade, rim);
  if (id == 1) { // PART_TRUNK
    vec3 r = q - uHipsPos;
    float uAlong = dot(r, uBodyFwd) * uInvSpan;
    float hBack = dot(r, uBodyBack);
    float across = dot(r, uBodySide);
    return velvet(catCoatBody(v, uAlong, hBack, across), shade, rim);
  }
  if (id >= 16) { // PART_TAIL
    int ti = clamp(id - 16, 0, ${TAIL_SEGS});
    return velvet(uTailCols[ti], shade, rim);
  }
  if (id == 3 || id == 4) { // PART_EAR_L / R
    int ei = (id == 3) ? 0 : 1;
    float sgn = (id == 3) ? 1.0 : -1.0;
    vec3 d = (q - uEarBase[ei]) * uInvHS;
    float ex = dot(d, uEarSide[ei]) * sgn;
    float ey = dot(d, uEarUp[ei]);
    float ez = dot(d, uEarNose[ei]);
    vec3 col = mix(COL_TAIL_ROOT, COL_POINT, smoothstep(-1.2, 5.2, ey));
    if (v == 2) col = uCoat[4];
    else if (v == 5 || v == 6 || v == 8) col = uCoat[0];
    else if (v != 0) col = uCoat[1];
    if (ez > 0.20 && ey > 0.6 && ey < 13.0) {
      float vv = (12.6 - ey) / 11.2;
      if (vv > 0.0 && vv < 1.05) {
        float halfW = 4.0 * pow(clamp(vv, 0.0, 1.0), 0.78);
        float dEdge = min(halfW - abs(ex - (0.3 - 0.5 * vv)), min((1.0 - vv) * 6.2, vv * 7.2));
        float fIn = smoothstep(-0.35, 0.55, dEdge) * smoothstep(0.15, 1.05, ez);
        if (fIn > 0.01) {
          float innerWarm = smoothstep(0.4, 2.3, dEdge) * smoothstep(0.15, 0.85, vv);
          vec3 inCol = mix(COL_EARIN, COL_EARIN_WARM, innerWarm * 0.58);
          if (v == 1) inCol = vec3(196.0, 147.0, 150.0) / 255.0;
          else if (v == 2 || v == 8) inCol = vec3(248.0, 186.0, 196.0) / 255.0;
          else if (v == 3 || v == 4) inCol = vec3(234.0, 163.0, 150.0) / 255.0;
          else if (v == 5) inCol = vec3(180.0, 130.0, 132.0) / 255.0;
          else if (v == 6) inCol = vec3(230.0, 137.0, 100.0) / 255.0;
          else if (v == 7) inCol = vec3(197.0, 134.0, 111.0) / 255.0;
          col = mix(col, inCol, fIn);
        }
      }
    }
    return velvet(col, shade, rim);
  }
  if (id == 2) { // PART_SKULL
    vec3 d = (q - uHeadPos) * uInvHS;
    float tx = dot(d, uFaceSide);
    float ty = dot(d, uFaceUp);
    float tz = dot(d, uFaceNose);
    vec3 col = velvet(catCoatHead(v, tx, ty, tz), shade, rim);
    if (tz > 2.8) {
      float ax = abs(tx);
      float cheekAmt = 0.16 + uEyeParam2.z * 0.56;
      if (ty < -0.6 && ty > -7.6 && ax > 8.0 && ax < 19.2) {
        vec2 bv = vec2((ax - 12.8) / 3.2, (ty + 3.7) / 1.9);
        float dB2 = dot(bv, bv);
        if (dB2 < 1.0) col = mix(col, COL_BLUSH, cheekAmt * (1.0 - dB2) * (1.0 - dB2));
      }
      // Eyes
      float eyeSide = tx >= 0.0 ? 1.0 : -1.0;
      vec4 eye = tx >= 0.0 ? uEyeL : uEyeR;
      float ey0 = 1.25 + uEyeParam1.y;
      float u = (tx - eye.x) * eye.z + (tz - eye.y) * eye.w;
      float ev = ty - ey0;
      bool hasIris = (v == 2 || v == 5 || v == 8);
      bool closedUsesIris = (v == 2 || v == 5);
      vec3 irisCol = (v == 8) ? (eyeSide > 0.0 ? uCoat[1] : uCoat[2])
        : ((v == 2) ? vec3(124.0, 184.0, 228.0) / 255.0 : vec3(188.0, 168.0, 123.0) / 255.0);
      float irisR = (v == 8) ? 1.48 : 1.36;
      if ((v < 9 || (uEyeParam2.x > 0.25 && v != 24 && v != 29)) && abs(u) < 4.6 && abs(ev) < 4.6) {
        float openV = uEyeParam1.z, happyV = uEyeParam1.w, dizzyV = uEyeParam2.x;
        float rEye = 2.58, invREye = 1.0 / rEye, aaN = aa * invREye;
        if (dizzyV > 0.25) {
          float d2 = u * u + ev * ev;
          if (d2 < 10.24) {
            float dd = sqrt(d2);
            float wave = cos(atan(ev, u) * eyeSide - dd * 2.8 + uEyeParam2.w);
            float fE = smoothstep(-0.1, 0.25, wave) * smoothstep(3.2, 2.8, dd);
            col = mix(col, closedUsesIris ? irisCol : COL_EYE, fE);
          }
        } else if (openV < 0.30 || happyV > 0.72) {
          float dirSign = happyV > 0.45 ? 1.0 : -1.0;
          float spanW = rEye + 0.3;
          if (abs(u) < spanW + aa) {
            float un = clamp(u / spanW, -1.0, 1.0);
            float arcY = dirSign * (0.80 - 1.42 * un * un);
            float dArc = length(vec2(max(0.0, abs(u) - spanW), ev - arcY));
            float fE = smoothstep(0.75 + aa, 0.75 - aa, dArc);
            col = mix(col, closedUsesIris ? irisCol : COL_EYE, fE);
          }
        } else {
          float openK = clamp(openV, 0.35, 1.08);
          float nu = u * invREye, nv = ev / (rEye * openK);
          float rNorm2 = nu * nu + nv * nv;
          float rNorm = sqrt(rNorm2);
          if (hasIris) col = mix(col, irisCol, smoothstep(irisR + aaN, irisR - aaN, rNorm));
          if (rNorm < 1.0 + aaN * 1.3) {
            float fE = smoothstep(1.0 + aaN, 1.0 - aaN, rNorm);
            col = mix(col, matteEye(nu, nv, rNorm2, rNorm, 1.0), fE);
          }
        }
      }
      // Nose & :3 mouth
      if (v < 9 && ax < uFaceGeom1.w && ty < 0.2 && ty > -8.0 && tz > 12.0) {
        float mOpen = uEyeParam2.y;
        if (mOpen > 0.12) {
          float dM = length(vec2(tx / 2.1, (ty + 4.1) / (1.8 * mOpen + 0.3)));
          if (dM < 1.0 + aa * 0.4) {
            col = mix(col, COL_PINK, smoothstep(1.0 + aa * 0.35, 1.0 - aa * 0.35, dM));
            col = mix(col, COL_EYE, smoothstep(0.32 + aa * 0.2, 0.32 - aa * 0.2, abs(dM - 1.0)));
          }
        }
        float dxW = ax - uFaceGeom2.x, dyW = ty - uFaceGeom2.y, rW = uFaceGeom2.z;
        if (dyW <= 0.35 && ax < uFaceGeom2.x + rW + 0.8) {
          float radW = length(vec2(dxW, min(0.0, dyW)));
          float dStroke = abs(radW - rW);
          float capEnd = dyW > 0.0 ? length(vec2(dxW - rW, dyW)) : 99.0;
          float dMouth = dyW <= 0.0 ? dStroke : min(capEnd, ax < 0.55 ? length(vec2(ax, dyW)) : 99.0);
          col = mix(col, COL_EYE, smoothstep(0.58 + aa, 0.58 - aa, dMouth));
        }
        float dNose = length(vec2(tx * uFaceGeom2.w, (ty + 1.55) / 0.85));
        vec3 noseCol = (v == 8) ? vec3(235.0, 146.0, 152.0) / 255.0 : ((v == 5) ? vec3(199.0, 111.0, 113.0) / 255.0 : COL_EYE);
        col = mix(col, noseCol, smoothstep(1.0 + aa * 0.7, 1.0 - aa * 0.7, dNose));
      }
    }
    return col;
  }
  // Leg or paw tip (id 8..15)
  int legIdx = (id - 8) & 3;
  vec3 pc = uPawCenter[legIdx];
  float upDist = (id >= 12) ? 0.0 : max(0.0, dot(q - pc, uLegUp[legIdx]));
  vec3 col = catCoatLeg(v, upDist, uSitS, legIdx);
  if (id >= 12 && uLegSole[legIdx] > 0.20) {
    vec3 p = q - pc;
    float ly = dot(p, uPawUp[legIdx]);
    if (ly < -0.75) {
      float lx = dot(p, uPawSide[legIdx]);
      float lz = dot(p, uPawNose[legIdx]);
      float mainP = (lx * lx) / 4.4 + ((lz + 0.5) * (lz + 0.5)) / 3.6;
      float toeC  = (lx * lx) / 1.2 + ((lz - 2.9) * (lz - 2.9)) / 1.3;
      float toeL  = ((lx - 2.1) * (lx - 2.1)) / 1.1 + ((lz - 1.9) * (lz - 1.9)) / 1.2;
      float toeR  = ((lx + 2.1) * (lx + 2.1)) / 1.1 + ((lz - 1.9) * (lz - 1.9)) / 1.2;
      float dPad = min(min(mainP, toeC), min(toeL, toeR));
      if (dPad < 1.08) {
        col = mix(col, COL_PAD, smoothstep(1.08, 0.82, dPad) * rampf(uLegSole[legIdx], 0.20, 0.52) * 0.88);
      }
    }
  }
  return velvet(col, shade, rim);
}

// Match frog/skin.js. Face markings are in head space, never projected
// onto the back or onto the hands passing in front of the mouth.
vec3 shadeFrogPixel(int id, vec3 q, float shade, float rim) {
  vec3 ink = vec3(33.0, 24.0, 19.0) / 255.0;
  vec3 eyeWhite = vec3(252.0, 250.0, 244.0) / 255.0;
  vec3 amberIris = vec3(236.0, 192.0, 92.0) / 255.0;
  bool naiwa = (uVariant == 1);
  bool orange = (uVariant == 2);
  if (id == 4) return projectedEye(q);
  if (id == 9) return velvet(vec3(249.0,111.0,135.0)/255.0, shade, rim);
  vec3 col = uCoat[0];
  if (id == 6) col = uCoat[1];
  if (id == 5) col = naiwa ? mix(uCoat[3], eyeWhite, 0.35) : (orange ? mix(amberIris, uCoat[1], 0.22) : mix(eyeWhite, uCoat[1], 0.18));
  if (id == 10) col = naiwa ? uCoat[2] : uCoat[0];
  if (id == 1) {
    vec3 body = q - uBodyFramePos;
    float h = dot(body, uBodyFrameUp);
    if (!naiwa) {
      float across = abs(dot(body, uBodyFrameSide));
      float band = dot(body, uBodyFrameNose) + 0.009 * across * across;
      float width = 3.0 * smoothstep(-2.0, 13.0, h);
      float dist = min(abs(band - 2.0), min(abs(band + 8.0), abs(band + 18.0)));
      col = mix(col, uCoat[3], (1.0 - smoothstep(-0.38, 1.25, dist - width)) * smoothstep(0.0, 1.0, width));
    }
    vec3 d = q - uHeadPos;
    float front = smoothstep(-4.0, 4.0, dot(d,uFaceNose)) *
      (1.0 - smoothstep(10.0, 23.0, abs(dot(d,uFaceSide)))) * (1.0 - smoothstep(-13.0, -4.0, dot(d,uFaceUp)));
    col = mix(col, uCoat[1], max(front, 1.0 - smoothstep(-16.0, -5.0, h)));
  }
  if (id == 2 && dot(q - uHeadPos, uFaceNose) > -8.0) {
    float w = dot(q - uHeadPos, uFaceNose);
    float u = abs(dot(q - uHeadPos, uFaceSide)), v = dot(q - uHeadPos, uFaceUp);
    float smile = uEyeParam2.w;
    float line = v - uEyeParam2.z - uEyeParam2.x * u*u;
    float edge = u - 16.7 - 0.12 * min(0.0, line);
    if (!naiwa) {
      float tip = min(u - 2.35, abs(u - 6.1) - 1.5);
      float taper = smoothstep(u < 3.8 ? 9.5 : 12.5, 16.6, v);
      col = mix(col, uCoat[3], (1.0 - smoothstep(-0.55, 0.8, tip + 1.5 * (1.0 - taper))) * taper * smoothstep(-8.0, 4.0, w));
    }
    if (w <= 1.0) return velvet(col, shade, rim);
    col = mix(col, uCoat[1], (1.0 - smoothstep(-6.0, 6.0, edge)) * (1.0 - smoothstep(-2.8, 2.8, line)));
    if (!naiwa) {
      vec2 cheek = (vec2(u,v) - vec2(20.3, 5.65)) / vec2(5.3, 3.35);
      col = mix(col, uCoat[2], 0.84 * (1.0 - smoothstep(0.14, 1.15, dot(cheek, cheek))));
    }
    float gap = uEyeParam2.y * 3.0 * (1.0 - smoothstep(0.0, smile - 3.3, u));
    float dist = abs(line) - gap;
    col = mix(col, ink, (1.0 - smoothstep(0.27, 1.18, dist)) * (1.0 - smoothstep(smile - 1.4, smile, u)));
    col = mix(col, vec3(230.0,130.0,120.0)/255.0, 1.0 - smoothstep(-1.1, -0.1, dist));
  }
  return velvet(col, shade, rim);
}

vec3 shadeHamsterPixel(int id, vec3 q, float shade, float rim) {
  vec3 ink = vec3(28.0, 22.0, 18.0) / 255.0;
  if (id == 5) return projectedEye(q);
  bool silver = uVariant == 1;
  bool grey = uVariant == 2;
  vec3 c0 = uCoat[0], c1 = uCoat[1], c2 = uCoat[2], c3 = uCoat[3];
  vec3 earOuter = silver ? c2 : grey ? mix(c0, vec3(0.28), 0.30) : mix(c1, c3, 0.28);
  vec3 blushCol = (silver || grey) ? mix(c3, c2, 0.22) : c2;
  vec3 mouthPink = mix(c3, vec3(215.0, 95.0, 105.0) / 255.0, 0.45);
  if (id == 6 || id == 9 || id == 4) return velvet(c3, shade, rim);
  if (id == 3) return velvet(earOuter, shade, rim);
  if (id == 11) return velvet(vec3(64.0, 58.0, 55.0) / 255.0, shade, rim);
  if (id == 12) return velvet(vec3(238.0, 224.0, 198.0) / 255.0, shade, rim);
  if (id == 10 || id == 7 || id == 8) return velvet(silver ? c0 : c1, shade, rim);

  vec3 col = c0;
  if (id == 1) {
    vec3 bd = q - uBodyFramePos;
    float bu = abs(dot(bd, uBodyFrameSide));
    float bv = dot(bd, uBodyFrameUp);
    float bw = dot(bd, uBodyFrameNose);
    if (!silver) {
      float bellyFront = smoothstep(-2.5, 5.5, bw) * (1.0 - smoothstep(11.0, 20.5, bu));
      float lowerWhite = 1.0 - smoothstep(-5.5, 5.5, bv);
      float capeMask = max(bellyFront, lowerWhite * smoothstep(-10.0, 2.0, bw));
      col = mix(c0, c1, capeMask);
    } else {
      float dorsal = (1.0 - smoothstep(1.5, 4.8, bu)) * (1.0 - smoothstep(-6.5, 2.0, bw)) * smoothstep(-16.0, -4.5, bv);
      col = mix(c0, c1, dorsal * 0.86);
    }
  } else if (id == 2) {
    vec3 d = q - uHeadPos;
    float u = abs(dot(d, uFaceSide));
    float v = dot(d, uFaceUp);
    float w = dot(d, uFaceNose);
    if (grey) {
      // Smoke-grey head with bright white muzzle, chin & cute white forehead blaze between eyes!
      float muzzle = smoothstep(8.5, 14.5, w) * (1.0 - smoothstep(-3.0, 2.5, v)) * (1.0 - smoothstep(6.5, 13.0, u));
      float blazeW = 4.6 * (1.0 - smoothstep(1.0, 11.0, v)) + 1.4;
      float blaze = (1.0 - smoothstep(max(0.5, blazeW - 1.6), blazeW + 1.8, u)) * smoothstep(9.0, 14.0, w)
        * smoothstep(-2.0, 1.5, v) * (1.0 - smoothstep(7.5, 12.5, v));
      float chin = (1.0 - smoothstep(-10.5, -4.5, v)) * smoothstep(-2.0, 6.0, w);
      col = mix(c0, c2, max(max(muzzle, blaze), chin));
    } else if (!silver) {
      float muzzle = smoothstep(10.5, 16.0, w) * (1.0 - smoothstep(-3.8, 1.2, v)) * (1.0 - smoothstep(5.5, 11.5, u));
      float chin = (1.0 - smoothstep(-10.5, -5.0, v)) * smoothstep(-2.0, 6.0, w);
      col = mix(c0, c1, max(muzzle, chin));
    } else {
      float stripeW = w < 0.0 ? 4.2 : 4.0 * smoothstep(-1.0, 12.0, v);
      float frontCrown = smoothstep(1.5, 9.0, v) * (1.0 - smoothstep(5.0, 14.0, w));
      float backNape = (1.0 - smoothstep(-5.0, 2.0, w)) * smoothstep(-14.0, -4.0, v);
      float crownStripe = (1.0 - smoothstep(max(0.4, stripeW - 1.2), stripeW + 1.8, u)) * max(frontCrown, backNape);
      col = mix(c0, c1, crownStripe * 0.86);
    }
    float open = uEyeParam2.x;
    float blushAmt = uEyeParam2.y;
    if (w > 4.0 && blushAmt > 0.02) {
      vec2 cheek = (vec2(u, v) - vec2(11.4, -1.8)) / vec2(3.8, 2.6);
      col = mix(col, blushCol, 0.58 * blushAmt * (1.0 - smoothstep(0.15, 1.15, dot(cheek, cheek))));
    }
    if (w > 14.5) {
      float mCenterV = -4.2;
      float arch = mCenterV - 0.36 * u + 0.075 * u * u;
      float stem = (1.0 - smoothstep(0.25, 0.95, u)) * (1.0 - smoothstep(-2.8, -2.0, v)) * smoothstep(-4.8, -3.9, v);
      float lipDist = abs(v - arch);
      float lipMask = (1.0 - smoothstep(0.25, 0.95, lipDist)) * (1.0 - smoothstep(3.2, 4.6, u));
      col = mix(col, ink, max(stem, lipMask));
      if (open > 0.05) {
        vec2 cav = vec2(u / (2.4 * open + 0.5), (v - (mCenterV - 1.1)) / (2.2 * open + 0.4));
        col = mix(col, mouthPink, (1.0 - smoothstep(0.25, 1.1, dot(cav, cav))) * smoothstep(0.05, 0.25, open));
      }
    }
  }
  return velvet(col, shade, rim);
}

vec3 shadeDuckPixel(int id, vec3 q, float shade, float rim) {
  if (id == 4) return projectedEye(q);
  int v = uVariant;
  vec3 col = uCoat[0];
  if (v==3 || v==4) {
    if (id==2) {
      vec3 d=q-uHeadPos;
      float x=abs(dot(d,uFaceSide)),y=dot(d,uFaceUp),z=dot(d,uFaceNose);
      if (v==3) {
        if (z>3.0 && length(vec2(x-13.0,1.6*(y+4.0)))<3.6) col=uCoat[4];
      } else {
        if(z>2.0 && length(vec2(1.32*(x-14.8),y+4.0))<5.3) col=uCoat[1];
        else if(z>3.0-0.4*y) col=uCoat[2];
      }
    } else if (id==5 && v==4) {
      vec3 d=q-uBodyFramePos;
      if(dot(d,uBodyFrameUp)<-3.0 && dot(d,uBodyFrameNose)<-2.0) col=uCoat[5];
    } else if (id==3) col=v==3?uCoat[2]:uCoat[3];
    else if (id==6) col=uCoat[6];
    else if (id==8) col=v==3?uCoat[1]:uCoat[2];
  } else if (v == 0) { // yellow duckling
    if (id == 1) col = uCoat[0];
    else if (id == 2) col = uCoat[1];
    else if (id == 3) col = vec3(254.0, 145.0, 57.0) / 255.0;
    else if (id == 5) col = uCoat[2];
    else if (id == 6) col = vec3(244.0, 139.0, 51.0) / 255.0;
    else col = vec3(121.0, 55.0, 40.0) / 255.0;
  } else if (v == 1) { // whiteDuck
    if (id == 1) col = uCoat[0];
    else if (id == 2) col = uCoat[1];
    else if (id == 3) col = vec3(255.0, 148.0, 56.0) / 255.0;
    else if (id == 5) col = uCoat[2];
    else if (id == 6) col = vec3(244.0, 131.0, 42.0) / 255.0;
    else col = vec3(121.0, 55.0, 40.0) / 255.0;
  } else { // mallard
    vec3 malGreen = uCoat[1];
    vec3 malEyeRing = vec3(222.0, 240.0, 208.0) / 255.0;
    vec3 malWhite = vec3(250.0, 250.0, 248.0) / 255.0;
    vec3 malChest = uCoat[2];
    vec3 malGrey = uCoat[0];
    vec3 malYellow = vec3(252.0, 206.0, 68.0) / 255.0;
    if (id == 2) {
      vec3 d = q - uHeadPos;
      float hx = dot(d, uFaceSide), hy = dot(d, uFaceUp), hz = dot(d, uFaceNose);
      col = malGreen;
      col = mix(col, malEyeRing, smoothstep(3.9, 3.0, length(vec3(abs(hx) - 10.0, hy, hz - 16.0))));
      col = mix(col, malWhite, smoothstep(-13.2, -15.0, hy));
    } else if (id == 3 || id == 6) {
      col = malYellow;
    } else if (id == 7) {
      col = vec3(121.0, 55.0, 40.0) / 255.0;
    } else if (id == 5) {
      vec3 d = q - uBodyFramePos;
      float bx = dot(d, uBodyFrameSide), bz = dot(d, uBodyFrameNose);
      float tip = min(1.0, smoothstep(13.5, 20.5, abs(bx)) * 0.75 + smoothstep(2.5, -6.5, bz) * 0.9);
      col = mix(malGrey, malWhite, tip);
    } else {
      vec3 d = q - uBodyFramePos;
      float by = dot(d, uBodyFrameUp), bz = dot(d, uBodyFrameNose);
      if (by > 12.2 && bz > -2.0) {
        col = mix(mix(malChest, malWhite, smoothstep(12.2, 14.2, by)), malGreen, smoothstep(17.0, 19.5, by));
      } else {
        float tailW = smoothstep(3.0, -14.5, bz);
        float bellyF = smoothstep(4.0, -13.0, by) * 0.45;
        col = mix(malGrey, malWhite, min(1.0, max(tailW, bellyF)));
        float bandTop = 12.8 - max(0.0, -bz) * 0.25;
        float bandBot = -1.5 + max(0.0, -bz) * 0.42;
        float inChest = smoothstep(bandBot - 1.2, bandBot + 1.2, by)
          * smoothstep(bandTop + 1.2, bandTop - 1.2, by)
          * smoothstep(-4.5, 2.5, bz);
        float whiteTop = smoothstep(9.5, 11.6, by) * smoothstep(-3.0, 4.0, bz);
        col = mix(col, malChest, inChest);
        col = mix(col, malWhite, whiteTop);
      }
    }
  }
  return velvet(col, shade, rim);
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 cur = texelFetch(uSoftTex, p, 0);
  int id = int(cur.y + 0.5);
  float fs = float(uSamples);
  float k = 1.0 / fs;
  float outR = uOutlineRadius;
  int kRad = int(ceil(outR + 0.75));

  // If empty pixel: gather outer outline from nearby filled silhouette pixels
  if (id == 0) {
    if (outR <= 0.0) discard;
    float maxA = 0.0;
    for (int dy = -kRad; dy <= kRad; dy++) {
      for (int dx = -kRad; dx <= kRad; dx++) {
        float dist = length(vec2(float(dx), float(dy)));
        float a = clamp(outR + 0.5 - dist, 0.0, 1.0);
        if (a <= maxA) continue;
        ivec2 q = clamp(p + ivec2(dx, dy), ivec2(0), uSize - 1);
        float qid = texelFetch(uSoftTex, q, 0).y;
        if (qid > 0.5 && qid < 143.5) maxA = a;
      }
    }
    if (maxA <= 0.004) discard;
    outColor = vec4(COL_INK * maxA, maxA);
    return;
  }

  float qz = cur.x;
  float qx = (gl_FragCoord.x) * k - ${MODEL_X0.toFixed(1)};
  float qy = (float(uSize.y) - gl_FragCoord.y) * k - ${MODEL_Y0.toFixed(1)};

  // Reconstruct smooth 3D plush surface normal (note: +qy in Canvas2D is -gl_FragCoord.y!)
  int nStep = max(2, int(round(2.2 * fs)));
  float invStepM = fs / float(nStep);
  vec4 sL = texelFetch(uSoftTex, clamp(p + ivec2(-nStep, 0), ivec2(0), uSize - 1), 0);
  vec4 sR = texelFetch(uSoftTex, clamp(p + ivec2( nStep, 0), ivec2(0), uSize - 1), 0);
  vec4 sU = texelFetch(uSoftTex, clamp(p + ivec2(0,  nStep), ivec2(0), uSize - 1), 0);
  vec4 sD = texelFetch(uSoftTex, clamp(p + ivec2(0, -nStep), ivec2(0), uSize - 1), 0);
  bool lOk = samePlushGroup(id, int(sL.y + 0.5)) && abs(sL.x - qz) < 6.5;
  bool rOk = samePlushGroup(id, int(sR.y + 0.5)) && abs(sR.x - qz) < 6.5;
  bool uOk = samePlushGroup(id, int(sU.y + 0.5)) && abs(sU.x - qz) < 6.5;
  bool dOk = samePlushGroup(id, int(sD.y + 0.5)) && abs(sD.x - qz) < 6.5;
  float dzx = invStepM * ((rOk ? sR.x - qz : 0.0) + (lOk ? qz - sL.x : 0.0)) / max(1.0, (rOk ? 1.0 : 0.0) + (lOk ? 1.0 : 0.0));
  float dzy = invStepM * ((dOk ? sD.x - qz : 0.0) + (uOk ? qz - sU.x : 0.0)) / max(1.0, (dOk ? 1.0 : 0.0) + (uOk ? 1.0 : 0.0));
  float invN = inversesqrt(dzx * dzx + dzy * dzy + 1.0);
  float dotNL = (0.26 * dzx + 0.63 * dzy + 0.73) * invN;
  float shade = dotNL - 0.56;
  float rimT = 1.0 - invN;
  float rim = rimT > 0.0 ? rimT * rimT * clamp(0.25 + 0.85 * dotNL, 0.0, 1.0) * 0.22 : 0.0;

  vec3 col;
  if (id >= 128) {
    col = velvet(uAccPal[id & 15], shade, rim);
  } else if (uKind == 3) {
    col = shadeHamsterPixel(id, vec3(qx, qy, qz), shade, rim);
  } else if (uKind == 2) {
    col = shadeFrogPixel(id, vec3(qx, qy, qz), shade, rim);
  } else if (uKind == 1) {
    col = shadeDuckPixel(id, vec3(qx, qy, qz), shade, rim);
  } else {
    col = shadeCatPixel(id, vec3(qx, qy, qz), shade, rim, 0.65 * k);
  }

  // Gather interior crease cast by closer foreground parts onto this occluded background pixel
  if (outR > 0.0) {
    int cRad = int(ceil(1.95 * fs + 0.5));
    float creaseA = 0.0;
    for (int dy = -cRad; dy <= cRad; dy++) {
      for (int dx = -cRad; dx <= cRad; dx++) {
        if (dx == 0 && dy == 0) continue;
        ivec2 q = clamp(p + ivec2(dx, dy), ivec2(0), uSize - 1);
        vec4 nb = texelFetch(uSoftTex, q, 0);
        int nid = int(nb.y + 0.5);
        if (nid == 0 || nid == id || !castsCrease(nid)) continue;
        float zDiff = nb.x - qz;
        if (zDiff <= 1.0) continue;
        float cw = creaseWeight(nid, id, zDiff);
        if (cw <= 0.02) continue;
        float distM = length(vec2(float(dx), float(dy))) * k;
        float baseR = 1.80 * (0.48 + 0.52 * cw);
        float a = clamp((baseR - distM) * fs + 0.5, 0.0, 1.0) * cw * smoothstep(1.0, 3.0, zDiff);
        if (a > creaseA) creaseA = a;
      }
    }
    if (creaseA > 0.01) col = mix(col, COL_INK, creaseA);
  }

  // Smooth 1px inner-edge anti-aliasing against dark outline ring (eyewear id >= 144 skips global outline)
  if (outR > 0.0 && id < 144) {
    bool isEdge =
      texelFetch(uSoftTex, clamp(p + ivec2(-1, 0), ivec2(0), uSize - 1), 0).y < 0.5 ||
      texelFetch(uSoftTex, clamp(p + ivec2( 1, 0), ivec2(0), uSize - 1), 0).y < 0.5 ||
      texelFetch(uSoftTex, clamp(p + ivec2(0, -1), ivec2(0), uSize - 1), 0).y < 0.5 ||
      texelFetch(uSoftTex, clamp(p + ivec2(0,  1), ivec2(0), uSize - 1), 0).y < 0.5;
    if (isEdge) col = mix(COL_INK, col, 0.65);
  }

  outColor = vec4(col, 1.0);
}`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function createFbo(gl, w, h, internalFmt, withDepth) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, internalFmt === gl.RGBA32F ? gl.FLOAT : gl.HALF_FLOAT, null);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  let depthRb = null;
  if (withDepth) {
    depthRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
  }
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) {
    gl.deleteTexture(tex);
    gl.deleteFramebuffer(fbo);
    if (depthRb) gl.deleteRenderbuffer(depthRb);
    return null;
  }
  return { fbo, tex, depthRb, w, h };
}

function createGpuContext(owner) {
  if (!owner || typeof owner.createElement !== 'function') return null;
  const canvas = owner.createElement('canvas');
  canvas.width = MODEL_W * 2;
  canvas.height = MODEL_H * 2;
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance'
  });
  if (!gl) return null;

  // Prefer RGBA16F (universally fast on mobile & desktop WebGL2); fallback to RGBA32F if needed
  const hasHalf = Boolean(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));
  if (!hasHalf) return null;
  const internalFmt = gl.RGBA16F;

  const pEll = linkProgram(gl, VS_ELLIPSOID, FS_ELLIPSOID);
  const pMesh = linkProgram(gl, VS_MESH, FS_MESH);
  const pSoft = linkProgram(gl, VS_FULL, FS_SOFTEN);
  const pShade = linkProgram(gl, VS_FULL, FS_SHADE);
  if (!pEll || !pMesh || !pSoft || !pShade) return null;

  const uClipPlane = gl.getUniformLocation(pEll, 'uClipPlane');
  const uMeshPart = gl.getUniformLocation(pMesh, 'uPart');

  // Unit quad + instanced buffer VAO for Pass 1
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_PRIMS * FLOATS_PER_PRIM * 4, gl.DYNAMIC_DRAW);
  const stride = FLOATS_PER_PRIM * 4;
  for (let loc = 1; loc <= 3; loc++) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, stride, (loc - 1) * 16);
    gl.vertexAttribDivisor(loc, 1);
  }

  const meshVao = gl.createVertexArray();
  const meshVertices = gl.createBuffer();
  const meshIndices = gl.createBuffer();
  gl.bindVertexArray(meshVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, meshVertices);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, meshIndices);
  gl.bindVertexArray(null);

  const emptyVao = gl.createVertexArray();
  const fbos = new Map();

  // Cache uniform locations for Pass 2 & Pass 3
  const uSoft = {
    geoTex: gl.getUniformLocation(pSoft, 'uGeoTex'),
    size: gl.getUniformLocation(pSoft, 'uSize'),
    softD: gl.getUniformLocation(pSoft, 'uSoftD')
  };
  const uNames = [
    'uSoftTex', 'uSize', 'uSamples', 'uOutlineRadius', 'uKind', 'uVariant', 'uCoat', 'uAccPal',
    'uHeadPos', 'uFaceSide', 'uFaceUp', 'uFaceNose', 'uInvHS',
    'uHipsPos', 'uBodyFwd', 'uBodyBack', 'uBodySide', 'uInvSpan',
    'uEarBase', 'uEarSide', 'uEarUp', 'uEarNose',
    'uPawCenter', 'uLegUp', 'uPawSide', 'uPawUp', 'uPawNose', 'uLegSole',
    'uSitS', 'uPupilPlanes', 'uEyeSheen', 'uEyeParam1', 'uEyeParam2', 'uEyeL', 'uEyeR', 'uFaceGeom1', 'uFaceGeom2', 'uTailCols',
    'uBodyFramePos', 'uBodyFrameSide', 'uBodyFrameUp', 'uBodyFrameNose'
  ];
  const uShade = {};
  for (const name of uNames) uShade[name] = gl.getUniformLocation(pShade, name);

  // Scratch arrays to avoid GC churn per frame
  const paletteBuffer = new Float32Array((TAIL_SEGS + 1) * 3);
  function uploadPalette(location, palette) {
    const count = palette.length;
    for (let i = 0; i < count; i++) {
      const color = palette[i];
      paletteBuffer[i * 3] = (color & 255) / 255;
      paletteBuffer[i * 3 + 1] = ((color >> 8) & 255) / 255;
      paletteBuffer[i * 3 + 2] = ((color >> 16) & 255) / 255;
    }
    gl.uniform3fv(location, paletteBuffer, 0, count * 3);
  }
  const earBaseBuf = new Float32Array(6), earSideBuf = new Float32Array(6), earUpBuf = new Float32Array(6), earNoseBuf = new Float32Array(6);
  const pawCenterBuf = new Float32Array(12), legUpBuf = new Float32Array(12);
  const pawSideBuf = new Float32Array(12), pawUpBuf = new Float32Array(12), pawNoseBuf = new Float32Array(12);
  const legSoleBuf = new Float32Array(4);

  const recorder = {
    gpu: true,
    prims: new Float32Array(MAX_PRIMS * FLOATS_PER_PRIM),
    meshes: [],
    count: 0,
    xMin: MODEL_W, xMax: 0, yMin: MODEL_H, yMax: 0
  };

  function getFboPair(samples) {
    let pair = fbos.get(samples);
    if (pair) return pair;
    const w = MODEL_W * samples;
    const h = MODEL_H * samples;
    const geo = createFbo(gl, w, h, internalFmt, true);
    const soft = createFbo(gl, w, h, internalFmt, false);
    if (!geo || !soft) return null;
    pair = { geo, soft, w, h };
    fbos.set(samples, pair);
    return pair;
  }

  // Test FBO creation at samples=1 immediately so unsupported drivers fall back cleanly!
  if (!getFboPair(1)) return null;

  return {
    canvas,
    gl,
    recorder,
    beginRecord() {
      recorder.count = 0;
      recorder.meshes.length = 0;
      recorder.clipPlane = null;
      recorder.xMin = MODEL_W;
      recorder.xMax = 0;
      recorder.yMin = MODEL_H;
      recorder.yMax = 0;
      return recorder;
    },
    render(samples, rig, gpuSpec, accPalette, outlineRadius = OUTLINE_R_MODEL) {
      if (recorder.count === 0 && recorder.meshes.length === 0) return null;
      const pair = getFboPair(samples);
      if (!pair) return null;
      const { geo, soft, w, h } = pair;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const softD = max(1, round(SOFTEN_R_MODEL * samples));
      const outlinePixels = outlineRadius * samples;
      const kRad = ceil(outlinePixels + 0.75);
      const padM = ceil((kRad + softD + 3) / samples);
      const left = max(0, floor(recorder.xMin) - padM);
      const top = max(0, floor(recorder.yMin) - padM);
      const right = min(MODEL_W, ceil(recorder.xMax) + padM);
      const bottom = min(MODEL_H, ceil(recorder.yMax) + padM);
      const sx = left * samples, sy = top * samples;
      const sw = (right - left) * samples, sh = (bottom - top) * samples;
      if (sw <= 0 || sh <= 0) return null;

      // WebGL scissor Y is bottom-up
      const scX = sx;
      const scY = h - (sy + sh);

      // --- Pass 1: Ellipsoids and meshes -> geoFBO ---
      gl.bindFramebuffer(gl.FRAMEBUFFER, geo.fbo);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(scX, scY, sw, sh);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.BLEND);

      gl.useProgram(pEll);
      // A single brim plane is shared by all clipped crown pieces on this pet.
      const plane = recorder.clipPlane;
      if (plane) gl.uniform4f(uClipPlane, plane.x, plane.y, plane.z, plane.min);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, recorder.prims.subarray(0, recorder.count * FLOATS_PER_PRIM));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, recorder.count);

      if (recorder.meshes.length) {
        gl.useProgram(pMesh);
        gl.bindVertexArray(meshVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, meshVertices);
        for (const {positions, indices, part} of recorder.meshes) {
          gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STREAM_DRAW);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STREAM_DRAW);
          gl.uniform1f(uMeshPart, part);
          gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
        }
      }

      // --- Pass 2: Morphological soften -> softFBO ---
      gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, soft.fbo);
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(scX, scY, sw, sh);
      gl.useProgram(pSoft);
      gl.bindVertexArray(emptyVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, geo.tex);
      gl.uniform1i(uSoft.geoTex, 0);
      gl.uniform2i(uSoft.size, w, h);
      gl.uniform1i(uSoft.softD, softD);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // --- Pass 3: Outline + Creases + Lighting + Coat/Face -> WebGL canvas ---
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(scX, scY, sw, sh);
      gl.useProgram(pShade);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, soft.tex);
      gl.uniform1i(uShade.uSoftTex, 0);
      gl.uniform2i(uShade.uSize, w, h);
      gl.uniform1i(uShade.uSamples, samples);
      gl.uniform1f(uShade.uOutlineRadius, outlinePixels);
      gl.uniform1i(uShade.uKind, gpuSpec.kind === 'hamster' ? 3 : gpuSpec.kind === 'frog' ? 2 : gpuSpec.kind === 'duck' ? 1 : 0);
      gl.uniform1i(uShade.uVariant, gpuSpec.variant || 0);

      gl.uniform1f(uShade.uEyeSheen, rig.pupilPlanes ? rig.eyeSheen : -1);
      if (rig.pupilPlanes) gl.uniform4fv(uShade.uPupilPlanes, rig.pupilPlanes);
      uploadPalette(uShade.uCoat, gpuSpec.palette);
      if (accPalette?.length) uploadPalette(uShade.uAccPal, accPalette);

      if (gpuSpec.kind !== 'cat') {
        if (gpuSpec.kind === 'frog') {
          const {curve, lip, smile} = gpuSpec.mouth(rig);
          gl.uniform4f(uShade.uEyeParam2, curve, rig.pose.face.open, lip, smile);
        } else if (gpuSpec.kind === 'hamster') {
          const {open, blush, blink} = rig.pose.face;
          gl.uniform4f(uShade.uEyeParam2, open || 0, blush ?? 0.45, blink, 0);
        }
        const h0 = rig.joints.head, ha = rig.axes.head;
        const b0 = rig.joints.body, ba = rig.axes.body;
        gl.uniform3f(uShade.uHeadPos, h0.x, h0.y, h0.z);
        gl.uniform3f(uShade.uFaceSide, ha.side.x, ha.side.y, ha.side.z);
        gl.uniform3f(uShade.uFaceUp, ha.up.x, ha.up.y, ha.up.z);
        gl.uniform3f(uShade.uFaceNose, ha.nose.x, ha.nose.y, ha.nose.z);
        gl.uniform3f(uShade.uBodyFramePos, b0.x, b0.y, b0.z);
        gl.uniform3f(uShade.uBodyFrameSide, ba.side.x, ba.side.y, ba.side.z);
        gl.uniform3f(uShade.uBodyFrameUp, ba.up.x, ba.up.y, ba.up.z);
        gl.uniform3f(uShade.uBodyFrameNose, ba.nose.x, ba.nose.y, ba.nose.z);
      } else {
        if (rig.patternFrame) {
          const {origin,axes}=rig.patternFrame;
          for (const [name,a] of [['Pos',origin],['Side',axes.side],['Up',axes.up],['Nose',axes.nose]]) {
            gl.uniform3f(uShade['uBodyFrame'+name],a.x,a.y,a.z);
          }
        }
        // Cat uniforms
        const p = rig.pose;
        const face = rig.faceAxes;
        gl.uniform3f(uShade.uHeadPos, rig.head.x, rig.head.y, rig.head.z);
        gl.uniform3f(uShade.uFaceSide, face.side.x, face.side.y, face.side.z);
        gl.uniform3f(uShade.uFaceUp, face.up.x, face.up.y, face.up.z);
        gl.uniform3f(uShade.uFaceNose, face.nose.x, face.nose.y, face.nose.z);
        gl.uniform1f(uShade.uInvHS, 1 / rig.headSize);

        const bodyFwd = xfAxes(rig.bodyAxes, rig.forward);
        const bodyBack = xfAxes(rig.bodyAxes, rig.back);
        const bodySide = xfAxes(rig.bodyAxes, rig.across);
        gl.uniform3f(uShade.uHipsPos, rig.hips.x, rig.hips.y, rig.hips.z);
        gl.uniform3f(uShade.uBodyFwd, bodyFwd.x, bodyFwd.y, bodyFwd.z);
        gl.uniform3f(uShade.uBodyBack, bodyBack.x, bodyBack.y, bodyBack.z);
        gl.uniform3f(uShade.uBodySide, bodySide.x, bodySide.y, bodySide.z);
        gl.uniform1f(uShade.uInvSpan, 1 / max(10, rig.spanLen));

        for (let i = 0; i < 2; i++) {
          const eb = rig.earBases[i], ef = rig.earFrames[i];
          earBaseBuf[i * 3] = eb.x; earBaseBuf[i * 3 + 1] = eb.y; earBaseBuf[i * 3 + 2] = eb.z;
          earSideBuf[i * 3] = ef.side.x; earSideBuf[i * 3 + 1] = ef.side.y; earSideBuf[i * 3 + 2] = ef.side.z;
          earUpBuf[i * 3] = ef.up.x; earUpBuf[i * 3 + 1] = ef.up.y; earUpBuf[i * 3 + 2] = ef.up.z;
          earNoseBuf[i * 3] = ef.nose.x; earNoseBuf[i * 3 + 1] = ef.nose.y; earNoseBuf[i * 3 + 2] = ef.nose.z;
        }
        gl.uniform3fv(uShade.uEarBase, earBaseBuf);
        gl.uniform3fv(uShade.uEarSide, earSideBuf);
        gl.uniform3fv(uShade.uEarUp, earUpBuf);
        gl.uniform3fv(uShade.uEarNose, earNoseBuf);

        for (let i = 0; i < 4; i++) {
          const pc = rig.pawCenters[i] ?? rig.center;
          const pa = rig.pawAxes[i] ?? rig.bodyAxes;
          const lu = rig.mounts[i] ? nrm3(sub3(rig.mounts[i], pc), CAM_AXES.up) : CAM_AXES.up;
          pawCenterBuf[i * 3] = pc.x; pawCenterBuf[i * 3 + 1] = pc.y; pawCenterBuf[i * 3 + 2] = pc.z;
          legUpBuf[i * 3] = lu.x; legUpBuf[i * 3 + 1] = lu.y; legUpBuf[i * 3 + 2] = lu.z;
          pawSideBuf[i * 3] = pa.side.x; pawSideBuf[i * 3 + 1] = pa.side.y; pawSideBuf[i * 3 + 2] = pa.side.z;
          pawUpBuf[i * 3] = pa.up.x; pawUpBuf[i * 3 + 1] = pa.up.y; pawUpBuf[i * 3 + 2] = pa.up.z;
          pawNoseBuf[i * 3] = pa.nose.x; pawNoseBuf[i * 3 + 1] = pa.nose.y; pawNoseBuf[i * 3 + 2] = pa.nose.z;
          legSoleBuf[i] = -pa.up.z;
        }
        gl.uniform3fv(uShade.uPawCenter, pawCenterBuf);
        gl.uniform3fv(uShade.uLegUp, legUpBuf);
        gl.uniform3fv(uShade.uPawSide, pawSideBuf);
        gl.uniform3fv(uShade.uPawUp, pawUpBuf);
        gl.uniform3fv(uShade.uPawNose, pawNoseBuf);
        gl.uniform1fv(uShade.uLegSole, legSoleBuf);

        const sitS = ramp(p.pelvis.y, 18.5, 13.5) * ramp(abs(p.root.roll), 0.6, 0.15);
        gl.uniform1f(uShade.uSitS, sitS);

        const lookX = clamp(p.eyes.lookX || 0, -1, 1) * 1.1;
        const lookY = clamp(p.eyes.lookY || 0, -1, 1) * 0.9 + (gpuSpec.variant === 18 ? 5.6 : 0);
        const open = clamp(p.eyes.open == null ? 1 : p.eyes.open, 0, 1.15);
        const happy = clamp(p.eyes.happy || 0, 0, 1);
        const dizzy = clamp(p.eyes.dizzy || 0, 0, 1);
        const mOpen = clamp(p.mouth.open || 0, 0, 1);
        const blush = clamp(p.mouth.blush || 0, 0, 1);
        const eyePhase = (p.eyes.phase || 0) * TAU;
        gl.uniform4f(uShade.uEyeParam1, lookX, lookY, open, happy);
        gl.uniform4f(uShade.uEyeParam2, dizzy, mOpen, blush, eyePhase);

        const sideView = 1 - smoothstep(0.08, 0.72, abs(face.nose.z));
        const sv2 = sideView * sideView;
        const invRxMask = 1 / mix(17.2, 90.0, sv2);
        const invRxSnout = 1 / mix(10.5, 45.0, sv2);
        const maxMouthX = mix(5.2, 9.2, sideView);
        const wScale = mix(1.0, 1.55, sideView);
        gl.uniform4f(uShade.uFaceGeom1, sideView, invRxMask, invRxSnout, maxMouthX);
        gl.uniform4f(uShade.uFaceGeom2, 1.48 * wScale, -2.05, 1.48 * wScale, 1 / (1.22 * wScale));

        const eyeXBase = mix(8.1, 17.6, sideView);
        const ey0 = 1.25 + lookY;
        const uploadEye = (loc, sgn) => {
          const ex0 = sgn * eyeXBase + lookX;
          const ez0 = 19.7 * sqrt(max(0.08, 1 - (ex0 / 23.4) ** 2 - (ey0 / 16.4) ** 2));
          const tx0 = ez0, tz0 = -ex0 * (19.7 / 23.4);
          const inv = 1 / sqrt(tx0 * tx0 + tz0 * tz0);
          gl.uniform4f(loc, ex0, ez0, tx0 * inv, tz0 * inv);
        };
        uploadEye(uShade.uEyeL, 1);
        uploadEye(uShade.uEyeR, -1);

        uploadPalette(uShade.uTailCols, gpuSpec.tailCols);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
      return { left, top, right, bottom, sx, sy, sw, sh };
    }
  };
}

export function getGpuRenderer(owner) {
  if (!owner) return null;
  if (gpuPools.has(owner)) return gpuPools.get(owner);
  let ctx = null;
  try {
    ctx = createGpuContext(owner);
  } catch {
    ctx = null;
  }
  gpuPools.set(owner, ctx);
  if (owner.defaultView) {
    owner.defaultView.__terryRenderer = { mode: ctx ? 'gpu' : 'cpu' };
  }
  return ctx;
}
