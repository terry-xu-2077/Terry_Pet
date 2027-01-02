// Only the platform boundary changes. All simulation and input handlers live in desktop/overlay.
import {profileKey, rosterKey} from '../desktop/profile-keys.js';

const $ = id => document.getElementById(id);
const shelterDemo = location.hash === '#hide';
const demo = location.hash === '#chase' || shelterDemo;
const scratch = new Map();
const storage = demo ? {
  getItem:key => scratch.get(key) ?? null,
  setItem:(key,value) => scratch.set(key,String(value)),
  removeItem:key => scratch.delete(key)
} : localStorage;
const fresh = !storage.getItem(rosterKey);
if (fresh) {
  const ids = ['main','hamster'];
  storage.setItem(rosterKey,JSON.stringify({pets:ids.map(id=>({id})),enabled:ids,size:100}));
  for (const [id,animalId,petName] of [['main','siamese','奶茶'],['hamster','goldenHamster','栗子']]) {
    if (!storage.getItem(profileKey(id))) storage.setItem(profileKey(id), JSON.stringify({animalId,petName,pointBudget:32,username:'铲屎官'}));
  }
}

function placement(slot) {
  if (!fresh || slot > 1 || elapsed > 0) return;
  const x = innerWidth*devicePixelRatio*0.5, y = innerHeight*devicePixelRatio*0.55;
  const side = shelterDemo ? 1 : -1;
  const gap = Math.min(108*devicePixelRatio,x*0.46);
  return slot === 0 ? {x:x-gap*side, y, yaw:side*Math.PI/2, ball:{x:x*(1-side*0.48), y:y*1.34}} :
    {x:x+gap*side, y:y-gap*0.84, yaw:0, goal:{x:x+gap*side,y:y+gap*2.4}};
}

let elapsed = 0, paused = false, stepping = false, wake, music = false, mouseClick, serial = 0;
let x = 0, y = 0, strokes = [], target = 0, lastDraw = -1, snapshot, previous = '';
const events = [];
const names = new Map();
window.addEventListener('storage',()=>names.clear());
function petName(id) {
  if (!names.has(id)) {
    try { names.set(id,JSON.parse(storage.getItem(profileKey(id)))?.petName || ''); }
    catch { names.set(id,''); }
  }
  return names.get(id);
}
const dialog = $('configuration');
const iframe = dialog.querySelector('iframe');
const panel = $('inspector');
const phases = {windup:'蓄势', chase:'追赶', escape:'逃跑', freeze:'僵住', withdraw:'拉开距离', wary:'警戒观察', lookBack:'回头确认', feint:'急转折返', stalk:'潜行',daze:'晃脑袋', pounce:'猛扑', roll:'后滚', rollForward:'前滚',
  search:'寻找', hide:'躲进纸箱', watch:'盯着看', ambush:'埋伏', cutoff:'拦截', pawLeft:'左爪拍', pawRight:'右爪拍',
  idle:'休息', rest:'休息', observe:'观察', pursue:'追赶', retreat:'撤离', explore:'探索', accompany:'陪伴',
  intercept:'迎击', evade:'闪避', trail:'跟随', settle:'靠近', beg:'讨食', social:'打招呼', antic:'趣事'};
const endings = {escaped:'脱身', safe:'安全', hidden:'躲藏', lost:'跟丢', distant:'距离过远', still:'静止',
  tired:'体力不足', bored:'兴趣消退', missed:'连续扑空', cornered:'无路可走', limit:'拍击上限',
  timeout:'时间到', gone:'目标离开', distracted:'转移注意', yield:'让给同伴',interrupted:'被打断', switched:'切换目标'};
const percent = value => Math.round(value*100)+'%';

const monitor = location.protocol === 'http:' && typeof BroadcastChannel === 'function'
  ? new BroadcastChannel('terrypet.behavior') : null;
let nextSample = 0;
function inspect(pets,points,dt) {
  elapsed += dt;
  const rows = pets.map(pet => {
    const point = points.get(pet.slot);
    return {id:pet.petId,name:petName(pet.petId),species:point?.species, x:point?.x, y:point?.y, yaw:point?.yaw, clip:point?.clip,
      intent:pet.decision.intent, scores:{...pet.decision.scores}, ecology:pet.ecology,
      stamina:1-(pet.actor.runFatigue ?? 0), ball:pet.actor.ballInterest, typing:pet.typing};
  });
  const changes = rows.map(r=>r.ecology.round?.phase ?? r.intent).join(' / ');
  if (changes !== previous) {
    events.push({time:elapsed,actions:changes});
    if (events.length > 100) events.shift();
    previous = changes;
  }
  snapshot = {time:elapsed,pets:rows,events};
  if (monitor && performance.now() >= nextSample) {
    nextSample = performance.now() + 400;
    monitor.postMessage(pets.map((pet,i) => ({id:pet.petId,name:rows[i].name,intent:rows[i].intent,scores:rows[i].scores,values:pet.parameters(),triggers:pet.triggerState()})));
  }
  renderInspector();
}
function renderInspector() {
  if (!snapshot) return;
  const rows = snapshot.pets;
  if (panel.hidden || (!paused && elapsed-lastDraw < 0.12)) return;
  lastDraw = elapsed;
  const bounds = panel.getBoundingClientRect();
  panel.classList.toggle('overlap',rows.some(p=>p.x/devicePixelRatio > bounds.left-55 &&
    p.y/devicePixelRatio < bounds.bottom+85 && p.y/devicePixelRatio > bounds.top-8));
  $('labClock').value = elapsed.toFixed(2)+' s';
  $('readings').replaceChildren(...rows.map((r,i)=>{
    const node = document.createElement('article');
    const round = r.ecology.round;
    const state = round?.phase ?? r.intent;
    const title = document.createElement('div');
    const action = document.createElement('span');
    action.textContent = r.typing ? '陪打' : phases[state] ?? state;
    title.append((r.name || (i+1))+' · '+r.species,action);
    node.append(title);
    const meter = (name,value) => {
      const line = document.createElement('div'), bar = document.createElement('meter');
      bar.value = value;
      const label = document.createElement('label');
      label.textContent = name;
      label.title = name+' · '+percent(value);
      line.append(label,bar,percent(value));
      node.append(line);
    };
    meter('体力',r.stamina);
    meter('玩球',r.ball ?? 0);
    if (r.species === '猫') {
      for (const [idx,other] of rows.entries()) if (other.species === '仓鼠') {
        meter(other.name || '鼠 '+(idx+1),round.interest[other.id] ?? 0);
      }
    }
    const end = round.lastRound?.reason ?? r.ecology.lastResult?.reason;
    if (round.cautiousOf) node.append('仍在提防 · '+(petName(round.cautiousOf) || '刚才的猫'));
    else if (round.phase) node.append(r.species === '仓鼠' ? '被拍 '+round.hits+' 次' : '命中 '+round.hits+' 次 · 扑空 '+round.misses+' 次');
    else if (end) node.append('上次结束 · '+(endings[end] ?? end));
    return node;
  }));
}

function resumeFrame() {
  if (wake) { const next = wake; wake = null; requestAnimationFrame(next); }
}
function pause(value) {
  paused = value;
  const b = $('pauseLab');
  b.title = value ? '继续' : '暂停';
  b.setAttribute('aria-label',b.title);
  b.querySelector('path').setAttribute('d',value ? 'M5 3l11 7-11 7z' : 'M7 4v12m6-12v12');
  if (!paused) resumeFrame();
}
$('pauseLab').onclick = () => pause(!paused);
$('stepLab').onclick = () => { pause(true); stepping = true; resumeFrame(); };
$('inspectLab').onclick = () => {
  panel.hidden = !panel.hidden;
  $('inspectLab').setAttribute('aria-expanded',String(!panel.hidden));
  lastDraw = -1;
  renderInspector();
};
$('musicLab').onclick = () => {
  music = !music;
  $('musicLab').setAttribute('aria-pressed',String(music));
};
$('exportLab').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));
  a.download = 'TerryPet-'+Date.now()+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};
$('hideLab').onclick = () => {
  if (!panel.hidden) $('inspectLab').click();
  $('toolbar').hidden = true;
  $('showLab').hidden = false;
};
$('showLab').onclick = () => { $('showLab').hidden = true; $('toolbar').hidden = false; };
$('chaseDemo').onclick = () => { if (demo) location.reload(); else location.hash = 'chase'; };
if (demo) {
  $('chaseDemo').textContent = shelterDemo ? '重放躲藏' : '重放追逐';
  const alternate = document.createElement('button');
  alternate.id = 'alternateLab';
  alternate.textContent = shelterDemo ? '试演追逐' : '试演躲藏';
  alternate.onclick = () => { location.hash = shelterDemo ? 'chase' : 'hide'; };
  $('musicLab').parentElement.prepend(alternate);
  $('labHint').textContent = '试演使用临时档案，返回桌宠后自动丢弃';
  if (innerWidth >= 920 && innerHeight >= 610) $('inspectLab').click();
  const back = document.createElement('button');
  back.textContent = '返回桌宠';
  back.onclick = () => { location.hash = ''; };
  $('chaseDemo').before(back);
}
window.addEventListener('hashchange',()=>location.reload());
window.addEventListener('pointermove',e=>{ x=e.clientX*devicePixelRatio; y=e.clientY*devicePixelRatio; });
window.addEventListener('pointerdown',e=>{
  x=e.clientX*devicePixelRatio; y=e.clientY*devicePixelRatio;
  if (e.target === $('pet')) mouseClick = {x,y,serial:++serial};
});
window.addEventListener('keydown',e=>{
  if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || ['Enter','Backspace'].includes(e.key))) {
    strokes.push(performance.now());
  }
});
function configure(slot) {
  target = slot;
  iframe.srcdoc = JSON.parse($('settingsDocument').textContent);
  dialog.showModal();
}
$('configureLab').onclick = () => configure(0);
dialog.querySelector('button').onclick = () => dialog.close();
dialog.onclose = () => { iframe.removeAttribute('srcdoc'); };

function display() {
  const scale = devicePixelRatio, right = Math.round(innerWidth*scale), bottom = Math.round(innerHeight*scale);
  return {scale,left:0,top:0,right,bottom,workLeft:0,workTop:0,workRight:right,workBottom:bottom};
}
function frame(args) {
  const screen = display();
  const hit = a => a && ((x-a.x)/a.rx)**2 + ((y-a.y)/a.ry)**2 <= 1;
  strokes = strokes.filter(t => performance.now()-t < 950);
  const typing = strokes.length > 0;
  return {ready:true,visible:true,paused:false,displays:[screen],overlay:screen,cursor_x:x,cursor_y:y,
    mouse_click:mouseClick,typing_active:typing,typing_rate:strokes.length,music_playing:music,
    text_input:typing ? {caret:{x,y},bounds:{left:x-60,right:x+60,top:y-16,bottom:y+16}} : null,
    grabbable:args.pets.some(p=>hit(p.grab)),configurable:args.pets.some(p=>hit(p.context)),
    over_yarn:hit(args.yarnArea),dismiss_menu:false,peers:[],yarn_events:[]};
}

async function invoke(command,args) {
  switch (command) {
    case 'overlay_frame': return frame(args);
    case 'show_pet': return;
    case 'open_settings': return configure(args.slot);
    case 'settings_target': return target;
    case 'settings_visible': return dialog.open;
    case 'close_settings':
      dialog.close();
      // srcdoc file URLs do not consistently dispatch storage events in all browsers.
      window.dispatchEvent(new StorageEvent('storage',{key:rosterKey}));
      return;
    case 'desktop_density': {
      // The browser lab only knows its own controls. Never ask for a screen stream.
      if (demo || dialog.open) return [];
      const {right:width,bottom:height,scale}=display();
      const cols=Math.ceil(innerWidth/32),rows=Math.ceil(innerHeight/32);
      const controls=[...document.querySelectorAll('#toolbar strong,#toolbar nav,#inspector,#showLab')]
        .map(node=>node.getBoundingClientRect()).filter(r=>r.width && r.height);
      const cells=Array.from({length:rows*cols},(_,i)=>{
        const x=(i%cols)*width/cols/scale,y=Math.floor(i/cols)*height/rows/scale;
        return controls.some(r=>x<r.right && x+32>r.left && y<r.bottom && y+32>r.top)?100:0;
      });
      const rgb=getComputedStyle(document.body).backgroundColor.match(/\d+/g).slice(0,3).map(Number);
      const tones=(args?.chameleons??[]).map(([x,y])=>[x,y,rgb]);
      return [{left:0,top:0,width,height,cols,rows,cells,tones}];
    }
    case 'find_screen_circle': {
      const r = args.request;
      return {x:r.x + (r.x > innerWidth*devicePixelRatio/2 ? -85 : 85)*r.scale, y:r.y,
        radius:Math.min(r.maxRadius,16*r.scale), texture_size:16,
        texture:btoa(String.fromCharCode(250,166,89).repeat(256))};
    }
    case 'quit_desktop':
      pause(true);
      $('showLab').click();
      return;
    default: throw Error('Unknown browser command '+command);
  }
}
window.terryLab = {storage, sounds:TERRY_OFFLINE_SFX, core:{invoke}, event:{listen:async()=>{}}, inspect, placement,
  snapshot:()=>snapshot, paused:()=>paused, pause, wait:next=>{wake=next;},
  step:()=>{
    if (stepping) {stepping=false; return 1/60;}
    if (paused) return 0;
  }};
