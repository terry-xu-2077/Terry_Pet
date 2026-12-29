import {installAnticsPreview} from './antics-preview.js';
import {antics} from '../behavior/antics/journal.js';
import {createChaseSweat} from '../engine/render/chase-sweat.js';
import {createHabitat} from '../ecology/resources.js';
import {createTypePicker} from './type-picker.js';
import {animals} from '../animals/catalog.js';
import {clamp, DEG, mix} from '../engine/math.js';
import {createPlayground} from '../playground/scene.js';
import {el} from './dom.js';

export const labStep = 1 / 60;
const duckBaseline = {talkative: 0.62, playful: 0.68, lazy: 0.38, ballDrive: 0.65};

const presets = {
  free: {ball: false, peer: false},
  ball: {ball: true, peer: false, route: 'direct'},
  peer: {ball: false, peer: true, motion: 'still'},
  mixed: {ball: true, peer: true, route: 'cross', motion: 'pass'}
};

const labels = {
  idle: '观察', follow: '跟随', walk: '走路', run: '奔跑', jog: '小跑',
  sit: '坐下', lieDown: '趴下', sleep: '睡觉', wake: '起床', fly: '飞行',
  paw: '拍爪', pawLeft: '左爪', pawRight: '右爪', pawBoth: '双爪',
  pounce: '扑跃', roll: '翻滚', tap: '拍地', tilt: '歪头', croak: '鼓腮', peck: '啄', meow: '喵叫', quack: '嘎嘎叫',
  loading: '活动', dance: '摇摆', stretch: '伸懒腰', wash: '洗脸', knead: '踩奶',
  flap: '拍翅', wag: '摆尾', march: '踏步', pet: '被抚摸', eat: '吃粮', drink: '喝水', beg: '讨食'
};

const intents = {
  antic:'趣味互动',
  idle:'自由活动', watch:'看球', chase:'追球', intercept:'迎击', evade:'让开',
  forage:'探索环境', observe:'观察同伴', pursue:'短追', retreat:'撤离', trail:'结伴跟随', settle:'相邻休息', answer:'回应蛙鸣',
  accompany:'陪伴', rest:'休息', explore:'探索', social:'社交', beg:'讨食'
};
const reasons = {
  antic:'注意到近处晃动的目标',
  idle:'等待机会', watch:'观察球路', chase:'有兴趣继续玩', intercept:'来球在可及范围内',
  evade:'避开来球路径', accompany:'留在主人身边', rest:'体力恢复中', sleep:'安稳小憩',
  explore:'巡视好奇目标', social:'主动靠近同伴', greet:'回应同伴打招呼', hungry:'肚子饿了想吃粮',
  forage:'寻找食物或落脚点', observe:'留意附近的同伴', pursue:'小动物快速跑过', retreat:'避开正在逼近的同伴',
  trail:'沿着同伴的路线走', settle:'在同伴身边放松', answer:'错开同伴的鸣叫',
  blocked:'当前动作优先', committed:'动作进行中', reacting:'察觉来球'
};
const phases = {pounce:'扑球', swat:'准备击球', recover:'收势', lift:'叼起', carry:'带回', drop:'放下', offer:'等待'};

const budgetGroups = [
  {label: '性格', limit: 42, fields: [
    ['talkative', '话痨'], ['playful', '贪玩'], ['lazy', '爱睡'], ['ballDrive', '兴趣'],
    ['clingy', '粘人'], ['curiosity', '好奇'], ['shyness', '胆小']
  ]},
  {label: '能力', limit: 14, fields: [['agility', '敏捷'], ['endurance', '耐力']]}
];

function seededRandom() {
  let seed = 0x54455252;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function initialAttributes(animal) {
  const base = animal.personality ?? duckBaseline;
  const attributes = {};
  for (const {fields, limit} of budgetGroups) {
    const values = fields.map(([key]) => [key, clamp(Math.round((base[key] ??
      (key === 'shyness' ? (animal.species === '鸭' ? 0.7 : 0.3) : 0.5)) * 10), 1, 10)]);
    let excess = values.reduce((sum, [, points]) => sum + points, 0) - limit;
    while (excess > 0) {
      const largest = values.reduce((best, value) => value[1] > best[1] ? value : best);
      largest[1]--;
      excess--;
    }
    for (const [key, value] of values) attributes[key] = value;
  }
  return attributes;
}

function setAttributes(scene, points) {
  const values = Object.fromEntries(Object.entries(points).map(([key, amount]) => [key, amount / 10]));
  const {ballDrive, lazy} = values;
  const personality = {
    rollChance: 0.04,
    ...scene.animal.personality,
    ...values,
    ballDecay: mix(0.18, 0.045, ballDrive),
    ballThreshold: mix(0.40, 0.14, ballDrive),
    idleMin: mix(2.2, 6.2, lazy),
    idleMax: mix(4.8, 10.5, lazy)
  };
  scene.setPersonality(personality);
}

function companionPose(scene, role, animal) {
  const {world} = scene;
  const {scale, width, simTime} = world;
  const point = entry => world.bounds(entry.x * width, mix(world.topY, world.bottomY, entry.y));
  const start = point(role.origin), end = point(role.target);
  const t = clamp(simTime / role.duration);
  const moving = role.motion !== 'still' && t < 1;
  const bounds = {x:mix(start.x, end.x, t), y:mix(start.y, end.y, t)};
  const clip = moving ? (role.motion === 'pass' ? 'run' : 'walk') : 'sit';
  const yaw = moving ? Math.atan2(end.x - start.x, end.y - start.y) : -45 * DEG;
  return {
    animal,
    actor: {...bounds, yaw, scale, slot: 1, moving, available: true, airborne: false,
      pet_id:'lab-peer', species:animal.species, speed:moving ? Math.hypot(end.x - start.x, end.y - start.y) / role.duration : 0,
      is_duck: animal.species === '鸭', play_available: false},
    clip,
    phase: moving ? (simTime / animal.clips[clip].duration) % 1 : 0.18
  };
}

function launchBall(scene, route, speed) {
  const {world, actor} = scene;
  const {width, topY, bottomY, scale, toy} = world;
  const direct = route === 'direct';
  // Give the same reaction window on short and tall stages when space permits.
  const ahead = Math.min(115 * scale, (bottomY - topY) * (direct ? 0.8 : 0.30));
  if (direct && actor.y + ahead > bottomY) {
    actor.y = bottomY - ahead;
    scene.resize(width, world.height, scale, topY, bottomY);
  }
  const behind = Math.min(110 * scale, (bottomY - topY) * 0.32);
  const sideways = Math.min(164 * scale, width * 0.28);
  const still = route === 'still';
  Object.assign(toy, {
    x: actor.x - (direct ? 0 : sideways),
    y: actor.y + (route === 'rear' ? -behind : ahead),
    vx: direct || still ? 0 : speed * scale,
    vy: direct ? -speed * scale : 0,
    spin: 0
  });
  if (!still) scene.noticeBall();
}

export function createBehaviorLab() {
  installAnticsPreview();
  let scene = createPlayground({random: seededRandom(), autonomous:true});
  let scenario = 'free';
  let role = null;
  let companion = null;
  let partner = null, habitat = null, climate = null;
  const habitats = el('habitat'), climates = el('climate');
  function livePose() {
    return {animal:partner.animal, actor:partner.peerSnapshot(1), pose:partner.pose,
      shelter:partner.encounter, clip:partner.actor.clip, intent:partner.decision.intent};
  }
  let events = [];
  let applied = {};
  let last = {};
  let sampleAt = 0;
  const attributes = new Map();
  const log = el('behaviorLog');
  const speed = el('ballSpeed');
  const route = el('ballRoute');
  const motion = el('companionRoute');
  const companionAnimal = el('companionAnimal');
  const panels = [];
  const personality = budgetGroups[0];
  const picker = createTypePicker(personality.fields.map(([key]) => key), allocation => {
    const points = pointsFor(scene.animal);
    Object.assign(points, allocation);
    setAttributes(scene, points);
    syncInputs();
  });
  el('labTraitInputs').append(picker.badge);

  function pointsFor(animal) {
    if (!attributes.has(animal.id)) attributes.set(animal.id, initialAttributes(animal));
    return attributes.get(animal.id);
  }

  function record(message) {
    events.push({time: Number(scene.world.simTime.toFixed(2)), message});
    if (events.length > 80) events.shift();
    const entry = document.createElement('li');
    const time = document.createElement('time');
    time.textContent = scene.world.simTime.toFixed(1) + ' 秒';
    entry.append(time, message);
    log.prepend(entry);
    if (log.children.length > 5) log.lastElementChild.remove();
  }

  function inputs() {
    const preset = presets[scenario];
    return {
      ballRoute:preset.ball ? route.value : null,
      ballSpeed:preset.ball && route.value !== 'still' ? Number(speed.value) : 0,
      habitat:preset.peer ? habitats.value : 'none', climate:climates.value,
      companion:preset.peer ? companionAnimal.value : null,
      companionRoute:preset.peer ? motion.value : null
    };
  }

  function syncInputs() {
    const preset = presets[scenario];
    const points = pointsFor(scene.animal);
    picker.sync(points, personality.limit);
    route.disabled = !preset.ball;
    speed.disabled = !preset.ball || route.value === 'still';
    habitats.disabled = motion.disabled = companionAnimal.disabled = !preset.peer;
    el('ballSpeedValue').value = speed.value;
    el('replayHint').hidden = Object.entries(inputs()).every(([key, value]) => applied[key] === value);
    for (const {fields, limit, balance, controls} of panels) {
      const total = fields.reduce((sum, [key]) => sum + points[key], 0);
      balance.value = `剩余 ${limit - total} / ${limit} 点`;
      for (const [key, input, value] of controls) {
        input.value = points[key];
        value.value = points[key];
      }
    }
  }

  for (const group of budgetGroups) {
    const groupEl = document.createElement('fieldset');
    const legend = document.createElement('legend');
    const balance = document.createElement('output');
    legend.append(group.label, balance);
    groupEl.append(legend);
    const controls = [];
    for (const [key, label] of group.fields) {
      const row = document.createElement('label');
      const caption = document.createElement('span');
      const value = document.createElement('output');
      caption.append(label, value);
      const input = document.createElement('input');
      input.type = 'range';
      input.min = 1;
      input.max = 10;
      input.setAttribute('aria-label', label);
      input.oninput = () => {
        const points = pointsFor(scene.animal);
        const spent = group.fields.reduce((sum, [other]) => sum + (other === key ? 0 : points[other]), 0);
        points[key] = Math.min(Number(input.value), group.limit - spent);
        setAttributes(scene, points);
        syncInputs();
      };
      row.append(caption, input);
      groupEl.append(row);
      controls.push([key, input, value]);
    }
    el('labTraitInputs').append(groupEl);
    panels.push({...group, balance, controls});
  }
  const hint = document.createElement('p');
  hint.className = 'lab-note';
  hint.textContent = '选择类型可套用性格配点，敏捷和耐力保持不变。';
  el('labTraitInputs').append(hint);

  function updateReadout(force = false) {
    const {world, actor, encounter} = scene;
    const ballSpeed = Math.hypot(world.toy.vx, world.toy.vy) / world.scale;
    const {intent, scores, reason, eta} = scene.decision;
    const frog = scene.animal.species === '青蛙';
    const event = antics[scene.play?.antic_id ?? encounter.kind];
    const phase = event ? event.name : (frog && scene.play?.phase === 'lift') ? '卷舌捡球' :
      (frog && scene.play?.phase === 'swat') ? '弹舌击球' : phases[scene.play?.phase];
    const action = scene.play?.phase === 'pounce' && scene.animal.species === '鸭' ? '飞扑' :
      phase ?? (frog || scene.animal.species === '仓鼠' ? scene.animal.clips[actor.clip]?.label : labels[actor.clip]) ?? actor.clip;
    if (intent !== last.intent || scene.play?.phase !== last.phase) {
      force = true;
      record((phase ?? intents[intent]) + ' · ' + reasons[reason]);
    }
    const greeting = Boolean(encounter?.greet);
    if (encounter.intent && last.intent !== encounter.intent && companion) record(intents[encounter.intent] + ' · ' + companion.animal.label);
    if (last.clip !== actor.clip && !phases[scene.play?.phase]) record('宠物 · ' + action);
    if (greeting && !last.greeting) record('宠物朝同伴打招呼');
    if (scene.playedBall && !last.played) record(frog ? '舌尖击中球' : '球被拍动');
    if (last.rolling && ballSpeed < 4) record('球停下');
    if (last.moving && !companion?.actor.moving) record('同伴停下');
    last = {intent, hidden:encounter.hidden, peerHidden:partner?.encounter.hidden, phase:scene.play?.phase, clip:actor.clip, greeting, played:scene.playedBall, rolling:ballSpeed >= 4, moving:companion?.actor.moving};
    if (!force && world.simTime < sampleAt) return;
    sampleAt = world.simTime + 0.12;
    el('playgroundClock').value = world.simTime.toFixed(1) + ' 秒';
    el('observedAction').textContent = encounter.hidden ? '躲进纸箱' : encounter.carrying ? '搬运瓜子' : action;
    el('intent').textContent = intents[intent];
    el('interest').textContent = Math.round(actor.ballInterest * 100) + '%';
    el('energy').textContent = Math.round((1 - actor.runFatigue) * 100) + '%';
    el('decisionReason').textContent = reasons[reason] + (eta == null ? '' : ' · 预计 ' + eta.toFixed(2) + ' 秒后经过');
    const candidates = Object.entries(scores).filter(([,score]) => score > 0)
      .map(([name, score]) => intents[name] + ' ' + Math.round(score * 100)).join('　');
    el('decisionScores').textContent = candidates ? '评分　' + candidates : '';
    el('observedBall').textContent = Math.round(ballSpeed) + ' px/s';
    el('observedPeer').textContent = companion?.actor.hidden ? '躲进纸箱' : partner ? intents[partner.decision.intent] : companion ? (companion.actor.moving ? '移动中' : '静止') : '未放置';
  }

  function reset() {
    const {animal, world} = scene;
    const view = {width: world.width, height: world.height, scale: world.scale,
      topY: world.topY, bottomY: world.bottomY, speedFactor: world.speedFactor};
    scene = createPlayground({random: seededRandom(), autonomous:true});
    scene.switchAnimal(animal);
    scene.resize(view.width, view.height, view.scale, view.topY, view.bottomY);
    scene.world.speedFactor = view.speedFactor;
    scene.selectMode('follow');
    setAttributes(scene, pointsFor(animal));
    events = [];
    last = {};
    partner = role = companion = null;
    sampleAt = 0;
    log.replaceChildren();
    const preset = presets[scenario];
    applied = inputs();
    habitat = applied.habitat === 'none' ? null : createHabitat(applied.habitat);
    habitat?.layout(scene.world);
    climate = {morning:{hour:6},night:{hour:23},rain:{hour:12,raining:true}}[applied.climate] ?? null;
    if (preset.ball) {
      launchBall(scene, applied.ballRoute, applied.ballSpeed);
      record(route.value === 'still' ? '放置静止球' : '放出' + route.selectedOptions[0].textContent);
    }
    if (preset.peer) {
      const approach = motion.value === 'approach';
      const still = motion.value === 'still';
      role = {motion:motion.value, sweat:createChaseSweat(),
        origin: still ? {x:0.7,y:0.64} : {x:0.8,y:approach ? 0.72 : 0.47},
        target: still ? {x:0.7,y:0.64} : {x:approach ? 0.60 : 0.22, y:approach ? 0.58 : 0.47},
        duration: still ? 1 : approach ? 2.8 : 1.15};
      const entry = animals.find(animal => animal.id === companionAnimal.value);
      if (motion.value === 'live') {
        role = null;
        partner = createPlayground({autonomous:true, random:seededRandom(), observerId:'lab-peer'});
        partner.switchAnimal(entry);
        partner.resize(view.width,view.height,view.scale,view.topY,view.bottomY);
        partner.world.speedFactor = view.speedFactor;
        partner.selectMode('follow');
        setAttributes(partner, pointsFor(entry));
        const gap = Math.min(view.width - 194 * view.scale, 262 * view.scale);
        const center = view.width / 2;
        Object.assign(scene.actor, scene.world.bounds(center - gap / 2,scene.actor.y), {yaw:Math.PI / 2});
        Object.assign(partner.actor, partner.world.bounds(center + gap / 2,scene.actor.y), {yaw:-Math.PI / 2});
        // Give only the initial walk a destination. Both brains control the encounter.
        if (!habitat) partner.world.pointer = partner.world.bounds(center - gap,view.bottomY);
        companion = livePose();
      } else companion = companionPose(scene, role, entry);
      record('预设同伴 · ' + motion.selectedOptions[0].textContent);
    }
    if (!preset.ball && !preset.peer) record('开始自由观察');
    syncInputs();
    updateReadout(true);
  }

  function selectScenario(id) {
    scenario = id;
    const preset = presets[id];
    if (preset.route) route.value = preset.route;
    if (preset.motion) motion.value = preset.motion;
    for (const button of el('scenarioList').children) {
      button.setAttribute('aria-pressed', String(button.dataset.scenario === id));
    }
    reset();
  }

  function advance(dt, stepping = false) {
    if (role) companion = companionPose(scene, role, companion.animal);
    const {width, scale, topY, bottomY} = scene.world;
    habitat?.layout(scene.world);
    const before = partner && scene.peerSnapshot(0);
    scene.advance(dt, {habitat, climate, allowBallPlay:(!partner && !habitat) || presets[scenario].ball, companions: companion ? [companion.actor] : [], socializing: Boolean(companion),
      landmarks:[
        {x:width * 0.22,y:bottomY - 28 * scale,kind:'edge',interest:0.62},
        {x:width * 0.78,y:bottomY - 28 * scale,kind:'edge',interest:0.58},
        {x:width * 0.55,y:topY + 32 * scale,kind:'edge',interest:0.52}
      ]});
    if (partner) {
      partner.world.speedFactor = scene.world.speedFactor;
      const previous = partner.decision.intent;
      partner.advance(dt, {slot:1, habitat, climate, companions:[before], socializing:true, allowBallPlay:false,
        landmarks:[{x:width * 0.76,y:topY + 28 * scale,kind:'edge',interest:0.7}]});
      companion = livePose();
      if (previous !== companion.intent) record('同伴 · ' + intents[companion.intent]);
    }
    if (role) {
      const {animal, clip, phase, actor} = companion;
      companion.pose = animal.sample(clip, phase, actor.yaw);
      const pursued = scene.encounter.intent === 'pursue' && scene.encounter.id === actor.pet_id;
      role.sweat(companion.pose, scene.world.simTime, pursued ? 'lab-self' : null);
    }
    for (const event of habitat?.resolve() ?? []) {
      const who = event.id === 'lab-peer' ? '同伴' : '宠物';
      const what = event.state === 'stored' ? '把瓜子藏回纸箱' :
        event.state === 'carried' ? '把瓜子装进颊囊' : event.resource === 'fly' ? '捉到飞虫' : '吃掉瓜子';
      record(who + ' · ' + what);
    }
    if (partner?.encounter.hidden && !last.peerHidden) record('同伴 · 躲进纸箱');
    if (scene.encounter.hidden && !last.hidden) record('宠物 · 躲进纸箱');
    updateReadout(stepping);
  }

  function snapshot() {
    const {actor, world, animal, encounter} = scene;
    const {toy} = world;
    return {
      scenario, antics:scene.anticsHistory, seed:0x54455252, habitat:habitat?.snapshot(), ecology:scene.ecology,
      inputs: {...applied},
      decision: {...scene.decision, scores:{...scene.decision.scores}, phase:scene.play?.phase ?? null,
        interest:actor.ballInterest, energy:1 - actor.runFatigue, tired:actor.runTired},
      time: world.simTime,
      room: {width:world.width, height:world.height, scale:world.scale, topY:world.topY, bottomY:world.bottomY, speedFactor:world.speedFactor},
      pet: {id:animal.id, x:actor.x, y:actor.y, yaw:actor.yaw, speed:actor.speed, clip:actor.clip, mode:actor.mode,
        attributes: {...pointsFor(animal)}, greetingTo:encounter?.greetingTo ?? null},
      ball: {x:toy.x, y:toy.y, vx:toy.vx, vy:toy.vy},
      companion: companion ? {id:companion.animal.id, ...companion.actor, ecology:partner?.ecology} : null,
      events: events.map(event => ({...event}))
    };
  }

  for (const control of [route, speed, motion, companionAnimal, habitats, climates]) control.oninput = syncInputs;
  el('saveSnapshot').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot(), null, 2)], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'terrypet-' + scenario + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return {
    get habitat() { return habitat; }, get climate() { return climate; },
    get scene() { return scene; }, get companion() { return companion; }, advance, reset, selectScenario, snapshot, record,
    selectAnimal(animal) {
      scene.switchAnimal(animal);
      setAttributes(scene, pointsFor(animal));
      syncInputs();
      updateReadout(true);
    },
    resize(...args) {
      scene.resize(...args);
      habitat?.layout(scene.world);
      if (partner) {
        partner.resize(...args);
        companion = livePose();
      }
      if (role) companion = companionPose(scene, role, companion.animal);
    }
  };
}
