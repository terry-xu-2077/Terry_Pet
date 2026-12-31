import { el } from './dom.js';
import { frameProgress, frameIndex } from '../engine/runtime.js';
import {drawDesktopTreat} from '../engine/render/treat.js';
import { TAU, DEG, SE, clamp, frac } from '../engine/math.js';
import {drawPlayground} from '../playground/draw.js';
import {strikePhase, pouncePhase} from '../toys/ball.js';
import {kickBallPosition} from '../animals/companions/kick-ball.js';
import {desktopTypingPose, drawDesktopKeyboard} from '../desktop/typing.js';
const {abs, min, round} = Math;
const typingClip = {label:'打字', duration:4, frames:120, loop:true};

export const DIRS = [
  ['下', 0], ['右下', 45], ['右', 90], ['右上', 135],
  ['上', 180], ['左上', 225], ['左', 270], ['左下', 315]
];

export function createStudio(animal, renderScene, initialClip, {showTyping = false} = {}) {
  const studio = {
    animal: animal.id, clip: initialClip ?? animal.initial,
    dirIndex: 0, yawDeg: 0, rate: 1, playing: true, progress: 0
  };

  const clips = () => showTyping ? {...animal.clips, typing:typingClip} : animal.clips;
  const currentClip = () => studio.clip === 'typing' && showTyping ? typingClip : animal.clips[studio.clip];

  function rebuildClips() {
    el('clipList').replaceChildren();
    const entries = Object.entries(clips());
    el('clipCount').textContent = entries.length + ' 套动作';
    for (const [name, clip] of entries) {
      const btn = document.createElement('button');
      btn.textContent = clip.label;
      btn.dataset.clip = name;
      btn.setAttribute('aria-pressed', name === studio.clip);
      btn.onclick = () => {
        studio.clip = name;
        studio.progress = 0;
        for (const b of el('clipList').children) b.setAttribute('aria-pressed', b.dataset.clip === name);
        renderScene();
      };
      el('clipList').append(btn);
    }
  }

  function switchAnimal(entry) {
    const shared = animal.clips === entry.clips;
    if (studio.clip === animal.intercept) studio.clip = entry.intercept ?? 'run';
    animal = entry;
    studio.animal = entry.id;
    if (!currentClip()) studio.clip = entry.initial;
    if (!shared) studio.progress = 0;
    rebuildClips();
  }
  rebuildClips();

  function setStudioYaw(deg, doRender = true) {
    const norm = ((deg % 360) + 360) % 360;
    studio.yawDeg = norm;
    const disp = round(norm) % 360;
    let exactIdx = -1, nearIdx = 0, bestDiff = 999;
    DIRS.forEach(([, d], i) => {
      const diff = min(abs(norm - d), 360 - abs(norm - d));
      if (diff < bestDiff) { bestDiff = diff; nearIdx = i; }
      if (diff <= 1.5) exactIdx = i;
    });
    if (exactIdx >= 0) studio.dirIndex = exactIdx;
    el('yawSlider').value = disp;
    el('dirMeta').textContent = bestDiff <= 1.5
      ? `${DIRS[nearIdx][1]}° · ${DIRS[nearIdx][0]}`
      : `${disp}° · 自由视角（近${DIRS[nearIdx][0]}）`;
    for (const [j, b] of [...el('dirList').children].entries()) {
      b.setAttribute('aria-pressed', j === exactIdx);
    }
    if (doRender) renderScene();
  }

  DIRS.forEach(([label, deg], i) => {
    const btn = document.createElement('button');
    btn.textContent = `${label} ${deg}°`;
    btn.setAttribute('aria-pressed', i === studio.dirIndex);
    btn.onclick = () => setStudioYaw(deg, true);
    el('dirList').append(btn);
  });
  el('yawSlider').oninput = e => setStudioYaw(parseFloat(e.target.value) || 0, true);
  setStudioYaw(DIRS[studio.dirIndex][1], false);

  function setPlaying(playing) {
    studio.playing = playing;
    el('stPlay').textContent = playing ? '暂停' : '播放';
    el('stPlay').setAttribute('aria-pressed', String(!playing));
  }
  el('stPlay').onclick = () => setPlaying(!studio.playing);

  function step(delta) {
    setPlaying(false);
    const clip = currentClip();
    const i = (frameIndex(clip, studio.progress) + delta + clip.frames) % clip.frames;
    studio.progress = frameProgress(clip, i);
    renderScene();
  }
  el('stPrev').onclick = () => step(-1);
  el('stNext').onclick = () => step(1);
  for (const b of document.querySelectorAll('#studio [data-rate]')) {
    b.onclick = () => {
      studio.rate = parseFloat(b.dataset.rate);
      el('rateMeta').textContent = studio.rate + '×';
      for (const x of document.querySelectorAll('#studio [data-rate]')) x.setAttribute('aria-pressed', x === b);
    };
  }
  el('scrub').oninput = e => {
    setPlaying(false);
    studio.progress = clamp(e.target.value / 1000);
    renderScene();
  };

  function advance(dt) {
    if (!studio.playing) return;
    const clip = currentClip();
    studio.progress = frac(studio.progress + dt * studio.rate / clip.duration);
  }

  function draw(ctx, {width, height, scale, centered = false}, showBones, decorate) {
    const def = currentClip();
    const narrow = !centered && width <= 700;
    const cx = centered || narrow ? width * 0.5 : Math.max(width * 0.56, width * 0.5 + 160);
    const kick=animal.sampleKick && ['pounce','kickRight'].includes(studio.clip);
    const showBall = kick || animal.ballReach && ['tap', 'pounce', 'pickup'].includes(studio.clip);
    const cy = showBall ? height * (narrow ? 0.27 : 0.5) : height * (narrow ? 0.39 : 0.58);
    const zoom = centered ? (animal.species === '仓鼠' ? 2.25 : animal.species === '青蛙' ? 1.7 : 1.15) : 1;
    const sc = centered ? scale*1.48*zoom : min(scale * 1.48, width / 230, height / (narrow ? 380 : 210));
    ctx.save();
    ctx.strokeStyle = '#9da9bf';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 68 * sc/zoom, 24 * sc/zoom, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
    const yaw = studio.yawDeg * DEG;
    const typing = def === typingClip;
    const time = studio.progress * def.duration;
    const beat = time * 2;
    const p = typing ? desktopTypingPose(animal, yaw, beat, time) : animal.sample(studio.clip, studio.progress, yaw);
    if (typing) drawDesktopKeyboard(ctx, cx, cy, yaw, sc, beat, animal.species, 1, p.fx.keyboardSlide);
    if (studio.clip === 'gather') {
      const reach = 34*sc*animal.bodyScale;
      drawDesktopTreat(ctx, cx+Math.sin(p.root.yaw)*reach, cy+Math.cos(p.root.yaw)*reach*SE, sc/1.18);
    }
    if (showBall) {
      // Scrubbing uses the same bite anchor and pickup timing as live play.
      const pickup = studio.clip === 'pickup';
      const impact = studio.clip === 'tap' ? strikePhase : pouncePhase;
      const travel = pickup ? 0 : Math.max(0, studio.progress - impact) * 92;
      const range = (animal.ballReach * animal.bodyScale + travel) * sc;
      const toy = {x:cx + Math.sin(p.root.yaw)*range, y:cy + Math.cos(p.root.yaw)*range, spin:travel/18};
      if(kick)Object.assign(toy,kickBallPosition(animal,studio.clip,p.root.yaw,cx,cy,sc,travel));
      drawPlayground(ctx, {animal, actor:{x:cx, y:cy}, pose:p, world:{scale:sc, toy, dragId:null},
        play:pickup ? {phase:'lift', elapsed:studio.progress * def.duration} : null}, showBones, decorate);
    } else animal.draw(ctx, cx, cy, sc, p, showBones, decorate);
    const frameIdx = frameIndex(def, studio.progress);
    el('frameInfo').textContent = `${frameIdx + 1} / ${def.frames}`;
    el('clipMeta').textContent = `${def.duration.toFixed(2)}s · ${def.loop ? '循环' : '单次'}`;
    el('scrub').value = round(studio.progress * 1000);
  }

  return {studio, switchAnimal, setStudioYaw, advance, draw, currentClip};
}
