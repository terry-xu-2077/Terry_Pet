import {interactionFields,setClip} from './interaction-fields.js';
import {peers} from './motion-links.js';
import {animals} from '../animals/catalog.js';
import {motions,layers} from '../behavior/graph-catalog.js';
import {createMotionPlayer} from '../behavior/motion-player.js';
import {el} from '../app/dom.js';
import {applyFireEffect} from '../behavior/antics/surprises.js';
import {DEG} from '../engine/math.js';

export function thumbnail(scope,key){
  const animal=animals.find(a=>a.species===scope);
  const canvas=document.createElement('canvas');
  canvas.width=164;canvas.height=122;
  canvas.className='clipThumb';
  const clip=['openJaw','fire'].includes(key)?'idle':key;
  const pose=animal.sample(clip,key==='sleep'?.7:.44,.42);
  if(key==='yawn')pose.fx.jet=pose.fx.reach=0;
  if(key==='fire'){
    pose.mouth.open=.96;
    pose.root.yaw=1.45;
    applyFireEffect(pose,.31);
  }
  if(key==='openJaw')(pose.mouth??pose.face).open=.95;
  animal.draw(canvas.getContext('2d'),key==='fire'?43:82,102,key==='fire'?.79:1.13,pose);
  return canvas;
}

export function oddsControl(block,n,change){
  const row=document.createElement('label');
  row.className='oddsControl';
  const slider=document.createElement('input');
  slider.type='range';slider.min=0;slider.max=100;slider.value=n.percent;
  slider.setAttribute('aria-label','出招概率');
  const output=document.createElement('output');
  output.textContent=n.percent+'%';
  slider.oninput=()=>output.textContent=slider.value+'%';
  slider.onchange=()=>change(()=>{n.percent=slider.valueAsNumber;},n.id);
  row.append('出招概率',slider,output);
  block.append(row);
}


const seconds = time => Number(time.toFixed(2))+' 秒';
function previewView(canvas,signal) {
  const angle = el('motionAngle');
  let degrees, drag, custom = false, initial;
  function turn(value,manual = true) {
    custom = manual;
    degrees = ((value % 360)+360)%360;
    const shown = Math.round(degrees)%360;
    angle.textContent = shown+'°';
    canvas.setAttribute('aria-valuenow',shown);
    canvas.setAttribute('aria-valuetext',angle.textContent);
  }
  const reset = () => turn(initial,false);
  el('resetMotionView').addEventListener('click',reset,{signal});
  canvas.addEventListener('dblclick',reset,{signal});
  canvas.addEventListener('pointerdown',e => {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId,x:e.clientX,degrees};
  },{signal});
  canvas.addEventListener('pointermove',e => {
    if (drag?.id === e.pointerId) turn(drag.degrees+e.clientX-drag.x);
  },{signal});
  canvas.addEventListener('lostpointercapture',() => { drag = null; },{signal});
  canvas.addEventListener('keydown',e => {
    const step = e.shiftKey ? 1 : 15;
    const value = {ArrowLeft:degrees-step,ArrowRight:degrees+step,ArrowDown:degrees-step,ArrowUp:degrees+step,Home:0,End:359}[e.key];
    if (value === undefined) return;
    e.preventDefault();
    turn(value);
  },{signal});
  return {
    select(clip) {
      initial = clip === 'fire' ? 90 : 30;
      if (!custom) reset();
    },
    get yaw() { return degrees*DEG; }
  };
}

export function chooseMotion(scope,place,done,{standalone=false,insert=false,current}={}) {
  const box = el('motionLibrary'), picker = el('motionChoices'), confirm = el('confirmMotion');
  const catalog = motions[scope], animal = animals.find(a => a.species === scope);
  // Leave space below the frog for its tongue and forward landing.
  const baseline = scope === '青蛙' ? 235 : 286;
  const player = createMotionPlayer(catalog);
  const canvas = el('motionPreview'), ctx = canvas.getContext('2d'), progress = el('motionProgress');
  const controls = new AbortController();
  const view = previewView(canvas,controls.signal);
  el('motionTitle').textContent = scope+' · 动作库';
  el('motionHint').textContent = current ? '替换「'+catalog[current].name+'」' :
    insert ? '在「'+place+'」前插入一个动作' : '接在「'+place+'」后面';
  el('standalone').checked = false;
  el('standalone').parentElement.hidden = !standalone;
  el('closeLibrary').onclick = () => box.close();
  picker.replaceChildren(...Object.entries(catalog).map(([key,entry]) => new Option(entry.name,key)));
  if (current) picker.value = current;
  confirm.textContent = current ? '更换动作' : insert ? '插入动作' : '添加动作';
  confirm.onclick = () => {
    box.close();
    done(picker.value,el('standalone').checked);
  };

  let frameId, start, duration;
  function restart(now) {
    start = now;
    player.clear();
    duration = player.schedule({id:'preview',clip:picker.value,delay:0},0).end;
  }
  function frame(now) {
    if (!box.open) return;
    if (now-start >= (duration+.3)*1000) restart(now);
    const time = Math.max(0,(now-start)/1000);
    const yaw = view.yaw;
    const pose = player.apply(animal,animal.sample('idle',time%1,yaw),time);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if (picker.value === 'fire') {
      // Frame the full jet even when the pet faces toward or away from the camera.
      const depth = Math.cos(yaw), scale = 1.8-.55*depth*depth;
      animal.draw(ctx,288-74*scale*Math.sin(yaw),200+scale*(33-78*depth),scale,pose);
    } else animal.draw(ctx,288,picker.value === 'spinFall' ? 260 : baseline,2.75,pose);
    progress.style.transform = 'scaleX('+Math.min(1,time/duration)+')';
    frameId = requestAnimationFrame(frame);
  }
  function selectClip() {
    const entry = catalog[picker.value];
    view.select(picker.value);
    el('motionDetail').textContent = (entry.effect ? '效果 · ' : '')+seconds(entry.duration)+(standalone ? '' : ' · 循环预览');
    confirm.disabled = picker.value === current;
    restart(performance.now());
  }
  picker.onchange = selectClip;
  box.onclose = () => {
    cancelAnimationFrame(frameId);
    controls.abort();
    picker.onchange = confirm.onclick = box.onclose = null;
  };
  box.showModal();
  selectClip();
  frameId = requestAnimationFrame(frame);
}

// Preview all steps on the selected branch, ignoring probability and scene gates.
function preview(scope,chain,canvas,button) {
  const animal = animals.find(a => a.species === scope);
  const player = createMotionPlayer(motions[scope]);
  const cursors = new Map();
  let end = 0;
  for (const n of chain) {
    const previous = cursors.get(n.from);
    const item = n.type === 'motion' ? player.schedule(n,0,previous) : previous;
    cursors.set(n.id,item);
    if (item) end = Math.max(end,item.end);
  }
  const ctx = canvas.getContext('2d');
  canvas.hidden = false;
  let last = performance.now(), time = 0;
  const hasFire = chain.some(n => n.clip === 'fire');
  button.textContent = '停止';
  button.onclick = () => { canvas.hidden = true; };
  function frame() {
    const now = performance.now();
    time += Math.min(0.08,(now-last)/1000);
    last = now;
    if (!canvas.isConnected) return;
    if (canvas.hidden || time >= end) {
      canvas.hidden = true;
      button.textContent = '试播';
      button.onclick = () => preview(scope,chain,canvas,button);
      return;
    }
    const pose = player.apply(animal,animal.sample('idle',time%1,hasFire ? 1.45 : 0.55),time);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    animal.draw(ctx,hasFire ? 138 : 240,170,hasFire ? 1.48 : 1.82,pose);
    requestAnimationFrame(frame);
  }
  frame();
}

export function motionPanel({area,scope,chain,selected,make,number,dropdown,change,select,add,remove,rewire,names}) {
  const steps = chain.filter(n => n.type === 'motion');
  const group = make(area,'div',null,'track');
  const title = make(group,'div',null,'heading');
  make(title,'span','动作编排');
  if (steps.length) {
    const play = make(title,'button','试播');
    play.title = '按当前路线试播全部动作，跳过条件和概率';
    const canvas = make(group,'canvas');
    canvas.width = 480;
    canvas.height = 240;
    canvas.hidden = true;
    play.onclick = () => preview(scope,steps,canvas,play);
  }
  make(title,'button','＋ 添加动作').onclick = () => add('motion');
  if (!steps.length) {
    make(group,'p','当前使用原有行为。添加动作后可调整顺序或叠加播放。');
    return;
  }
  const options = Object.fromEntries(Object.entries(motions[scope]).map(([key,m]) => [key,m.name]));
  function swap(a,b) {
    change(() => {
      const keys = ['clip','layer','delay','percent','rate','interaction'];
      for (const key of keys) {
        [a[key],b[key]] = [b[key],a[key]];
        if (a[key] === undefined) delete a[key];
        if (b[key] === undefined) delete b[key];
      }
    },b.id,true);
  }
  const action = chain.findIndex(n => n.type === 'action');
  for (const n of chain) {
    if (n.type === 'chance' && action >= 0 && chain.indexOf(n) > action) {
      const block = make(group,'div',null,'block chance'+(selected === n.id ? ' selected' : ''));
      if(selected===n.id)oddsControl(block,n,change);
      const row = make(block,'div',null,'row');
      make(row,'span',chain.indexOf(n) < chain.indexOf(steps[0]) ? '整段播放概率' : '后续动作概率');
      number(row,'后续动作概率',n,'percent',100,'%');
      block.onclick = e => { if (!e.target.closest('input')) select(n.id); };
      continue;
    }
    if (n.type !== 'motion') continue;
    const idx = steps.indexOf(n);
    const motion = motions[scope][n.clip];
    const block = make(group,'div',null,'block motion'+(selected === n.id ? ' selected' : ''));
    block.dataset.step = n.id;
    const head = make(block,'div',null,'heading');
    const label = make(head,'button',(idx+1)+' · '+motion.name+(motion.effect ? '（效果）' : ''));
    label.onclick = () => select(n.id,true);
    const controls = make(head,'div',null,'controls');
    for (const [text,tip,other] of [['↑','上移',idx-1],['↓','下移',idx+1],['×','移除',null]]) {
      const button = make(controls,'button',text);
      button.title = tip;
      button.disabled = other !== null && !steps[other];
      button.onclick = () => other === null ? remove(n) : swap(n,steps[other]);
    }
    const row = make(block,'div',null,'row');
    const parallel = steps.some(other => peers(n,other));
    const timing = parallel ? '并行' : idx ? '上个结束后' : '开始时';
    make(row,'span',timing+(n.delay ? ' +'+n.delay+'s' : ''));
    if (selected !== n.id) {
      make(row,'span',(motion.effect ? '嘴部效果' : motion.part ?? layers[scope][n.layer ?? 'full'])+(n.percent === 100 ? '' : ' · '+n.percent+'%'));
      block.onclick = e => { if (!e.target.closest('input,button')) select(n.id,true); };
      continue;
    }
    const quick=make(block,'div',null,'quick');
    const all=make(quick,'button','全部动作 ›');
    const replace=key=>change(()=>setClip(n,key),n.id);
    all.onclick=()=>chooseMotion(scope,motion.name,replace,{current:n.clip});
    const pack=make(quick,'div',null,'samples');
    for(const key of [...new Set([n.clip,'wash','meow','yawn','fire','stretch','roll','sit','loading',...Object.keys(options)])].filter(k=>options[k]).slice(0,4)){
      const option=make(pack,'button',options[key]);
      option.prepend(thumbnail(scope,key));
      option.setAttribute('aria-pressed',String(key===n.clip));
      option.onclick=()=>replace(key);
    }
    oddsControl(block,n,change);
    const chance = make(block,'div',null,'row');
    make(chance,'span','单步概率');
    number(chance,motion.name+'概率',n,'percent',100,'%');
    const edit = (key,value) => change(() => { n[key] = value; },n.id);
    dropdown(make(block,'div',null,'row'),'更换动作',options,n.clip,key => change(() => {
      setClip(n,key);
    },n.id));
    if (!motion.effect && !motion.part) dropdown(make(block,'div',null,'row'),'作用部位',layers[scope],n.layer ?? 'full',v => edit('layer',v));
    const offset = make(block,'div',null,'row');
    const previous = steps[idx-1];
    if (previous && (peers(n,previous) || n.from === previous.id)) {
      dropdown(offset,'开始方式',{after:'接在上个后',with:'与上个并行'},peers(n,previous) ? 'with' : 'after',
        v => rewire(n,previous,v));
    } else make(offset,'span','延迟');
    number(offset,'延迟秒数',n,'delay',3600,'秒');
    interactionFields(block,n,names,spec=>change(()=>{
      if(spec)n.interaction=spec;
      else delete n.interaction;
    },n.id));
    const speed = make(block,'div',null,'row');
    make(speed,'span','速度');
    number(speed,'播放速度',n,'rate',5,'倍');
    make(block,'p',(motion.effect ? '只显示嘴部火焰，不改变姿势。' : '')+'时长 '+seconds(motion.duration/(n.rate ?? 1))+'。');
  }
}
