import {layerChoices} from './motion-player.js';
import {runningFireDuration} from './antics/surprises.js';
import {animals} from '../animals/catalog.js';
import {antics} from './antics/catalog.js';
import {furniture,canUseFurniture} from './antics/furniture.js';
import {instincts} from '../ecology/species.js';
import {playsBall} from '../animals/ball-play.js';
import {desktopActionSequences,greetingFirePercent,idleTiming} from './sequences.js';

export const species = [...new Set(['猫','犬','鸭','青蛙','仓鼠',...Object.keys(desktopActionSequences)])];
// The same clips and labels used by the motion debugger. Only expose clips
// shared by every coat of a species.
export const layers = Object.fromEntries(species.map(kind => [kind,layerChoices(animals.find(a => a.species === kind))]));
export const motions = Object.fromEntries(species.map(kind => {
  const variants = animals.filter(a => a.species === kind);
  const options = Object.fromEntries(Object.entries(variants[0].clips)
    .filter(([key]) => variants.every(a => Object.hasOwn(a.clips,key)))
    .map(([key,clip]) => [key,{name:clip.label,duration:clip.duration}]));
  const rest = variants[0].pose.rest();
  if (rest.mouth?.open != null || rest.face?.open != null) options.openJaw = {name:'张嘴',duration:runningFireDuration,part:'嘴部'};
  if (kind === '小恐龙') {
    options.yawn.name = '打哈欠';
    options.fire = {name:'喷火',duration:runningFireDuration,effect:true};
  }
  return [kind,options];
}));
export const globalScope = '全局';
export const scopes = [globalScope,...species];
export const fields = {
  hunger:'饱腹度', energy:'精力', affinity:'亲密度', stamina:'体力', ballInterest:'玩球意愿',
  curiosity:'好奇心', talkative:'话痨', playful:'贪玩', lazy:'爱睡', ballDrive:'玩球兴趣',
  clingy:'黏人', agility:'敏捷', endurance:'耐力', shyness:'胆小',
  speed:'移动速度', restTime:'静止秒数', working:'主人工作中', species:'物种'
};
export const operators = ['<','<=','=','!=','>=','>'];
export const signals = {
  ready:'行为机会出现', music:'听到音乐', working:'主人打字时', nearby:'球在附近', invited:'同伴邀约时',
  tired:'奔跑疲劳时', moving:'移动中', still:'停止移动时', sleeping:'睡眠中', awake:'清醒时'
};
export const sharedEvents = Object.keys(signals).filter(key => key !== 'ready');
signals.decision = '决策更新';
export const metrics = ['stamina','energy','hunger','affinity','ballInterest'];
export const triggers = {
  metric:['自身指标变化'], message:['收到互动事件'],
  update:['每次决策检查'], start:['宠物进入桌面'], typingStart:['开始打字','working',true], typingEnd:['停止打字','working',false],
  musicStart:['音乐开始','music',true], musicEnd:['音乐停止','music',false],
  ballNear:['球进入附近','nearby',true], ballAway:['球离开附近','nearby',false],
  greeted:['收到同伴问候','greeted',true], pursued:['被同伴追逐','pursued',true],
  scorched:['被熏黑','singed',true], sootGone:['熏黑效果消退','singed',false],
  invitation:['收到同伴邀约','invited',true], tired:['开始疲劳','tired',true], rested:['恢复体力','tired',false],
  runFive:['连续奔跑 5 秒','runningLong',true],
  move:['开始移动','moving',true], stop:['停下脚步','moving',false],
  sleep:['进入睡眠','sleeping',true], wake:['醒来','sleeping',false], click:['点击桌面','click',true]
};
export const types = {draw:'空闲抽取',trigger:'运行时触发器',event:'事件', condition:'条件分支', timer:'定时器', cooldown:'冷却', chance:'概率', action:'行为', motion:'动作'};
export const isSource = node => ['draw','event','trigger','timer'].includes(node.type);
export const rules = {};
function add(id, group, name, trigger, options = {}) {
  rules[id] = {id, group, name, trigger, ...options};
}

const intents = {
  beg:['讨食','可向主人讨食'], rest:['休息','疲劳或困倦'], accompany:['陪伴主人','主人正在工作'],
  explore:['探索环境','发现兴趣点'], forage:['觅食','发现可用资源'], idle:['自由活动','常规决策'],
  social:['打招呼','与同伴碰面'], observe:['观察同伴','注意到同伴'], pursue:['追逐同伴','发现追逐目标'],
  retreat:['躲避同伴','同伴逼近'], trail:['结伴跟随','发现带队同伴'], settle:['相邻休息','同伴停下'],
  answer:['回应蛙鸣','听到蛙鸣'], antic:['青蛙捕猎','发现晃动目标'],
  watch:['观察球路','滚动的球靠近'], chase:['追球','有兴趣且可追'], intercept:['迎击来球','来球在可及范围'], evade:['避开来球','球路存在威胁']
};
for (const [id,[name,trigger]] of Object.entries(intents)) {
  add(id,'行为决策',name,trigger,{intent:true});
  signals['candidate_'+id] = trigger;
}
for (const [id,name,trigger] of [
  ['wander','自主散步','可自由散步'],['mouse','跟随鼠标','独处计时结束'],
  ['type','陪打键盘','到达键盘附近'],['doze','抚摸入睡','连续抚摸 2.1 秒'],
  ['purr','转圈呼噜','猫咪抚摸蓄满'],['quickWag','快速摇尾','起身或睡醒'],
  ['tap','点击回应','跟随时点击地面'],['food','走向食物','发现可吃的食物'],['music','随音乐摇摆','听到音乐'],
  ['fly','鸭子起飞','向远处边缘奔跑'],['look','转头观察','发现观察目标'],
  ['circle','自动找圆形','圆形玩具可扫描'],['greet','出声问候','与同伴见面']
]) add(id,'桌面日常',name,trigger);
const clips = {
  loading:'忙碌', wash:'洗脸', knead:'踩奶', lieDown:'趴下入睡再醒来', stretch:'伸懒腰', trick:'招牌动作',
  groom:'梳理', sit:'坐下', sleep:'睡觉', peck:'啄地', wag:'摇尾', roll:'后滚', tilt:'歪头', croak:'鼓腮',
  jump:'跳跃', stuff:'塞腮', squeak:'吱叫', flap:'拍翅', march:'踏步', dance:'摇摆舞'
};
for (const [kind,sequences] of Object.entries(desktopActionSequences)) {
  for (const sequence of sequences) {
    const clip = sequence[0], id = 'clip_' + clip;
    if (!rules[id]) {
      const trigger = '抽到' + clips[clip];
      signals[id] = trigger;
      add(id,'空闲动作',clips[clip],trigger,{sequence, species:[]});
    }
    rules[id].species.push(kind);
  }
}
const anticTriggers = {
  cheekPouch:'小动物靠近', fireYawn:'小恐龙停下', typingOverload:'连续高速打字', rebound:'击球后反弹',
  yarnSnag:'近距离击毛线球', airBump:'同时扑向球', frogPerch:'跃向鸭子', tongueKnot:'双蛙争球',
  duckDomino:'鸭群急停', bowling:'仓鼠冲入群体', duckRide:'猫扑球遇鸭子', catRide:'仓鼠靠近猫',
  frogBoost:'双蛙相向起跳', catBalance:'猫咪扑中球', stickyBall:'蛙舌粘球', skid:'猫咪扑空',
  rollingHamster:'仓鼠滚过', tailHunt:'猫尾巴晃动'
};
for (const [id,spec] of Object.entries(antics)) {
  if (spec.retired) continue;
  const item = Object.hasOwn(furniture,id) && furniture[id];
  add(id,item ? '家具互动' : '随机趣事',spec.name,item ? '靠近' + item.label : anticTriggers[id],{spec});
}

// Display the same native capabilities that the desktop enforces after an edit.
for (const id of ['chase','intercept']) rules[id].species = species.filter(playsBall);
for (const id of ['antic','answer']) rules[id].species = ['青蛙'];
rules.fly.species = ['鸭'];
rules.purr.species = ['猫'];
rules.fireYawn.species = ['小恐龙'];
rules.forage.species = ['猫','鸭','仓鼠','青蛙'];
rules.pursue.species = species.filter(kind => instincts[kind].hunting > 0);
rules.trail.species = species.filter(kind => instincts[kind].flock > 0.5);
rules.settle.species = ['猫'];
rules.cheekPouch.species = ['猫','犬','青蛙'];
rules.catRide.species = rules.bowling.species = ['仓鼠'];
rules.duckRide.species = rules.skid.species = ['猫'];
rules.frogPerch.species = rules.frogBoost.species = rules.tongueKnot.species = ['青蛙'];
rules.duckDomino.species = ['鸭'];
for (const id of ['rebound','yarnSnag','airBump']) rules[id].species = species.filter(playsBall);
for (const rule of Object.values(rules)) {
  if (rule.spec?.species) rule.species = [rule.spec.species];
  if (Object.hasOwn(furniture,rule.id)) {
    const allowed = species.filter(s => canUseFurniture(rule.id,s));
    if (allowed.length !== species.length) rule.species = allowed;
  }
}

export const rowHeight = 122;
export const colWidth = 189;
export function rulesFor(kind) {
  const list = Object.values(rules).filter(rule => !kind || !rule.species ||
    (kind === globalScope ? rule.species.length === species.length : rule.species.includes(kind)));
  if (kind) {
    list.splice(list.indexOf(rules.wander),1);
    list.splice(1,0,rules.wander);
    list.unshift(...list.splice(list.indexOf(rules.accompany),1));
  }
  return list;
}

export const commonRules = new Set(rulesFor(globalScope).map(r => r.id));

export const idleDrawNode = () => ({id:'idleDraw',type:'draw',x:30,y:30,from:null,...idleTiming});

export function defaultGraph(kind) {
  const nodes = [];
  if (kind === globalScope) {
    const edges = {working:'typingStart',music:'musicStart',nearby:'ballNear',invited:'invitation',
      tired:'tired',moving:'move',still:'stop',sleeping:'sleep',awake:'wake'};
    sharedEvents.forEach((key,i) => {
      const x = 30+i%3*colWidth*2, y = 30+Math.floor(i/3)*rowHeight;
      const from = 'public_'+key;
      nodes.push({id:from,type:'trigger',trigger:edges[key],from:null,x,y});
      nodes.push({id:'source_'+key,type:'event',from,signal:key,name:signals[key],x:x+colWidth,y});
    });
  }
  if(species.includes(kind))nodes.push(idleDrawNode());
  let rowOffset = kind === globalScope ? 3 : 0;
  rulesFor(kind).forEach(({id,spec,intent,sequence},row) => {
    const fork = kind === '小恐龙' && id === 'social';
    const y = 30 + (row+rowOffset+(fork ? 0.5 : 0))*rowHeight;
    let from = null;
    function push(type, col, extra, key = type + '_' + id) {
      nodes.push({id:key, type, x:30 + col*colWidth, y, from, ...extra});
      from = key;
    }
    if (kind && kind !== globalScope && commonRules.has(id)) {
      // Keep the local branch connected to the same event as the public action.
      if(fork)push('event',0,{signal:'candidate_social'});
      push('action',4,{rule:id, enabled:true, ...(intent ? {weight:1} : {}),inherit:true,from:null});
      if (fork) {
        // The decision is inherited. Its local sequence starts on actual contact.
        push('chance',3,{percent:greetingFirePercent,from:'event_social'},'chance_greetingSequence');
        push('motion',4,{clip:'fire',percent:100,delay:0,start:'after',y:y+rowHeight/2},'motion_fire');
        rowOffset++;
      }
      return;
    }
    let col = 0;
    if (id === 'wander') push('timer',col++,{min:3,max:8});
    if (id === 'accompany') push('trigger',col++,{trigger:'update'});
    if(sequence&&species.includes(kind)){
      from='idleDraw';
      col++;
    }else push('event',col++,{signal:sequence ? id : intent ? 'candidate_'+id : id === 'music' && kind ? 'shared_music' : 'ready'});
    if (id === 'beg') push('condition',col++,{field:'hunger',op:'<',value:36});
    else if (id === 'fly') push('condition',col++,{field:'curiosity',op:'>',value:47});
    else if (id === 'accompany' && kind === globalScope) push('condition',col++,{field:'working',op:'=',value:1});
    const cooldown = spec ? spec.minutes*60 : id === 'purr' ? 20 : id === 'fly' ? 18 : 0;
    if (cooldown) push('cooldown',col++,{seconds:cooldown});
    push('chance',col++,{percent:spec ? Number((spec.chance*100).toFixed(6)) : id === 'quickWag' ? 50 : id === 'look' ? 82 : 100});
    push('action',col,{rule:id, enabled:true, ...(intent ? {weight:1} : {})});
  });
  if (kind === globalScope) {
    // A single decision event splits owner work from the free-time food request.
    const byId = id => nodes.find(n => n.id === id);
    const branch = byId('condition_accompany');
    byId('event_accompany').signal = 'decision';
    nodes.splice(nodes.indexOf(byId('event_beg')),1);
    Object.assign(byId('condition_beg'),{from:branch.id,branch:'no'});
    for (const n of nodes) {
      if (n.id.endsWith('_beg')) n.x += colWidth*2;
      if (['trigger_accompany','event_accompany'].includes(n.id) || n === branch) n.y += rowHeight/2;
    }
  }
  if (kind === '小恐龙') {
    const y = 30+(rulesFor(kind).length+rowOffset)*rowHeight;
    nodes.push(
      {id:'trigger_runFive',type:'trigger',trigger:'runFive',from:null,x:30,y},
      {id:'chance_runFive',type:'chance',percent:50,from:'trigger_runFive',x:30+colWidth,y:y+rowHeight/2},
      {id:'jaw_runFive',type:'motion',clip:'openJaw',percent:100,start:'after',delay:0,from:'chance_runFive',x:30+2*colWidth,y},
      {id:'fire_runFive',type:'motion',clip:'fire',percent:100,start:'after',delay:0,from:'chance_runFive',x:30+2*colWidth,y:y+rowHeight}
    );
  }
  return {version:2,...(kind ? {species:kind} : {}),nodes};
}
