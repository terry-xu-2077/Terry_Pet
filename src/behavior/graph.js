import {createInteractions,validInteraction,validName,eventName,senses} from './interactions.js';
import {createMotionPlayer} from './motion-player.js';
import saved from './saved-graph.json' with {type:'json'};
import {defaultGraph, idleDrawNode, rules, rulesFor, fields, operators, signals, species, scopes, globalScope, commonRules, sharedEvents, colWidth, rowHeight, motions, layers, triggers, metrics, isSource} from './graph-catalog.js';

const commonNodeKeys = ['id','type','x','y','from','branch'];
const nodeKeys = {draw:['initial','repeat'],motion:['clip','interaction','percent','delay','start','layer','rate'], action:['rule','enabled','weight','inherit'], event:['signal','name'], timer:['min','max'], trigger:['trigger','event','field','op','value'], cooldown:['seconds'], chance:['percent'], condition:['field','op','value']};
const inRange = (n,min,max) => Number.isFinite(n) && n >= min && n <= max;
const fail = message => { throw new Error(message); };

function validCondition({field,value,op}) {
  if (field === 'working') return op === '=' && [0,1].includes(value);
  if (field !== 'species') return inRange(value,0,['speed','restTime'].includes(field) ? 100000 : 100);
  if (value === '*') return op === '=';
  return ['=','!='].includes(op) && species.includes(value);
}

export function validateGraph(graph) {
  if (graph?.species !== undefined && !scopes.includes(graph.species)) fail('未知物种。');
  if (![1,2].includes(graph?.version) || !Array.isArray(graph.nodes) || graph.nodes.length > 800 ||
      Object.keys(graph).some(k => !['version','nodes','species'].includes(k))) fail('行为图格式错误或超过 800 个节点。');
  const nodes = new Map(), outputs = new Set();
  for (const node of graph.nodes) {
    if (!node || typeof node.id !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(node.id) ||
        nodes.has(node.id) || typeof node.type !== 'string' || !Object.hasOwn(nodeKeys,node.type) ||
        Object.keys(node).some(k => !commonNodeKeys.includes(k) && !nodeKeys[node.type].includes(k)) ||
        !inRange(node.x,-100000,100000) || !inRange(node.y,-100000,100000)) fail('节点名称、类型或位置无效。');
    nodes.set(node.id,node);
    switch (node.type) {
      case 'draw':
        if(node.id!=='idleDraw'||!species.includes(graph.species)||node.from!==null||
          !inRange(node.initial,.1,86400)||!inRange(node.repeat,.1,86400))fail('空闲抽取的等待时间应在 0.1 到 86400 秒之间。');
        break;
      case 'action':
        if (typeof node.rule !== 'string' || !Object.hasOwn(rules,node.rule) || outputs.has(node.rule) ||
            node.id !== 'action_' + node.rule || typeof node.enabled !== 'boolean' ||
            (rules[node.rule].intent ? !inRange(node.weight,0,10) : node.weight !== undefined)) fail('行为输出或权重无效。');
        if (node.inherit !== undefined && (typeof node.inherit !== 'boolean' || !species.includes(graph.species) ||
            !commonRules.has(node.rule))) fail('只能继承全局画布中的公共行为。');
        outputs.add(node.rule);
        break;
      case 'event':
        if (typeof node.signal !== 'string' || !(Object.hasOwn(signals,node.signal) ||
            sharedEvents.some(key => node.signal === 'shared_'+key))) fail('事件无效。');
        if (node.name !== undefined && (graph.species !== globalScope || !sharedEvents.some(key => node.id === 'source_'+key) ||
            typeof node.name !== 'string' || !node.name.trim() || node.name.length > 24 ||
            !sharedEvents.includes(node.signal))) fail('公共事件名称或来源无效。');
        break;
      case 'trigger':
        if (node.from !== null || typeof node.trigger !== 'string' || !Object.hasOwn(triggers,node.trigger)) fail('运行时触发器无效。');
        if(node.trigger==='message'?!validName(node.event):'event' in node)fail('互动事件需要 1 至 24 字的名称。');
        if (node.trigger === 'metric') {
          if (!metrics.includes(node.field) || !operators.includes(node.op) || !inRange(node.value,0,100)) fail('指标或阈值无效。');
        } else if (['field','op','value'].some(key => key in node)) fail('只有自身指标变化可设置阈值。');
        break;
      case 'timer':
        if (node.from !== null || !inRange(node.min,0.1,86400) || (node.max !== null && !inRange(node.max,node.min,86400))) {
          fail('间隔必须在 0.1 至 86400 秒内，最大值不能小于最小值。');
        }
        break;
      case 'cooldown':
        if (!inRange(node.seconds,0.1,86400)) fail('冷却时间应在 0.1 到 86400 秒之间。');
        break;
      case 'motion':
        if(!validInteraction(node))fail('互动动作需要有效的事件、接收对象和触发时机。');
        if (!Object.hasOwn(motions,graph.species) || typeof node.clip !== 'string' ||
            !Object.hasOwn(motions[graph.species],node.clip) || !inRange(node.percent,0,100) ||
            (node.layer !== undefined && (typeof node.layer !== 'string' || !Object.hasOwn(layers[graph.species],node.layer))) ||
            (node.rate !== undefined && !inRange(node.rate,0.1,5)) ||
            !['after','with'].includes(node.start) || !inRange(node.delay,0,3600)) fail('动作不适用于此物种，或动作参数无效。');
        break;
      case 'chance':
        if (!inRange(node.percent,0,100)) fail('概率应在 0 到 100 之间。');
        break;
      case 'condition':
        if (typeof node.field !== 'string' || !Object.hasOwn(fields,node.field) || !operators.includes(node.op) ||
            !validCondition(node)) fail('条件参数无效。');
    }
  }
  if (graph.species === globalScope && sharedEvents.some(key => !nodes.get('source_'+key)?.name)) fail('全局事件源不完整。');
  const allowed = rulesFor(graph.species);
  if (outputs.size !== allowed.length || allowed.some(rule => !outputs.has(rule.id))) {
    fail('行为输出与当前物种不匹配，请刷新后重试。');
  }
  const checked = new Set();
  for (let node of nodes.values()) {
    if (node.type === 'event' && node.from !== null && !['trigger','timer'].includes(nodes.get(node.from)?.type)) {
      fail('事件的输入只能连接定时器或运行时触发器。');
    }
    if (node.branch !== undefined && (node.branch !== 'no' || nodes.get(node.from)?.type !== 'condition')) fail('否分支必须从条件节点引出。');
    const path = new Set();
    while (node && !checked.has(node)) {
      if (path.has(node)) fail('不能形成循环连线。');
      path.add(node);
      if (node.from === null) break;
      node = nodes.get(node.from);
      if (!node) fail('连线起点无效。');
    }
    for (const n of path) checked.add(n);
  }
  for (const id of outputs) {
    let n = nodes.get('action_'+id);
    while (n) {
      if (n.type === 'action' && n.rule !== id) fail('行为输出可以接动作，不能直接驱动另一项行为。');
      if (n.signal?.startsWith('clip_') && !outputs.has(n.signal)) fail('该物种不支持此空闲动作。');
      if (n.signal?.startsWith('candidate_') && !outputs.has(n.signal.slice(10))) fail('该物种不支持此事件。');
      if (n.type==='draw'&&!rules[id].sequence)fail('空闲抽取只能连接空闲动作或自选动作。');
      if (n.signal?.startsWith('clip_') && !rules[id].sequence) fail('抽签事件只能连接空闲动作。');
      n = nodes.get(n.from);
    }
  }
  return nodes;
}

export function passiveSignals(peers,slot,petId,singed) {
  const greeted=slot!=null && peers.find(p=>!p.hidden && p.greeting_to===slot);
  const pursued=petId!=null && peers.find(p=>!p.hidden && p.pursuing===petId);
  const context=p=>p?{from:p.pet_id,to:petId,x:p.x,y:p.y,depth:0}:undefined;
  return {greeted:!!greeted,pursued:!!pursued,singed:Boolean(singed),
    incoming:{greeted:context(greeted),pursued:context(pursued),scorched:singed?.contact}};
}

// Conditions use the same units as the editor. Missing facts never pass a comparison.
export function readParameters({actor, care, traits, species, scale = 1, working, nearby, social, music}) {
  const values = {species, running:actor.clip === 'run' && actor.speed > 0 && (actor.gaitMix ?? 1) > 0.45, moving:actor.speed / scale >= 5, speed:actor.speed / scale, restTime:actor.restTime ?? 0, working:Number(Boolean(working)), nearby, music,
    invited:social?.invited, tired:actor.runTired, sleeping:actor.clip === 'sleep'};
  for (const key of Object.keys(fields)) {
    if (key in values) continue;
    const v = key === 'stamina' ? 1 - (actor.runFatigue ?? 0) :
      key === 'ballInterest' ? actor.ballInterest ?? 0 : care?.[key] ?? traits?.[key] ?? (key === 'shyness' ? 0.35 : undefined);
    if (Number.isFinite(v)) values[key] = Math.round(v*1e8)/1e6;
  }
  return values;
}

export function matches(node, values) {
  if (node.field === 'species' && node.value === '*') return true;
  const a = values[node.field], b = node.value;
  if (a == null || (node.field !== 'species' && !Number.isFinite(a))) return false;
  switch (node.op) {
    case '<': return a < b;
    case '<=': return a <= b;
    case '=': return a === b;
    case '!=': return a !== b;
    case '>=': return a >= b;
    case '>': return a > b;
  }
}

function eventActive(signal, values, draw, id) {
  if (signal.startsWith('candidate_')) {
    const source = signal.slice(10);
    return source === id || Boolean(values.candidates?.[source]);
  }
  if (signal === 'ready' || signal === 'decision') return true;
  if (signal.startsWith('clip_')) return signal === draw;
  if (signal === 'still') return values.speed < 5;
  if (signal === 'moving') return values.speed >= 5;
  if (signal === 'awake') return values.sleeping === false;
  return Boolean(values[signal]);
}

// Version 1 chose the dinosaur's greeting variation in code. Migrate once,
// so deleting the sequence in the editor really removes it.
export function upgradeGraph(graph) {
  if(graph?.version===2 && species.includes(graph.species) && !graph.nodes.some(n=>n.type==='draw')){
    // Merge the old one-event-per-ticket defaults. Leave custom signals and timers intact.
    const index=validateGraph(graph);
    const old=new Set();
    for(const n of graph.nodes){
      if(!n.signal?.startsWith('clip_')||n.id!=='event_'+n.signal||n.from)continue;
      let parent=index.get('action_'+n.signal);
      while(parent?.from && parent.from!==n.id)parent=index.get(parent.from);
      if(parent?.from===n.id && !graph.nodes.some(t=>t.from===n.id && t!==parent))old.add(n.id);
    }
    const nodes=graph.nodes.filter(n=>!old.has(n.id)).map(n=>old.has(n.from)?{...n,from:'idleDraw'}:n);
    return {...graph,nodes:[...nodes,idleDrawNode()]};
  }
  if (graph?.version !== 1) return graph;
  validateGraph(graph);
  const nodes = [...graph.nodes];
  if (graph.species === '小恐龙') {
    const social = nodes.find(n => n.id === 'action_social');
    const defaults = defaultGraph('小恐龙').nodes;
    const extra = defaults.filter(n => ['motion_social','motion_fire','chance_greetingSequence'].includes(n.id));
    const y = Math.max(...nodes.map(n => n.y))+rowHeight;
    for (const n of defaults.filter(n => n.id.endsWith('_runFive'))) nodes.push({...n,y});
    const x = social.inherit ? 30+2*colWidth : social.x;
    extra.forEach((n,i) => nodes.push({...n,x:x+(i+1)*colWidth,y:social.y,
      ...(i===0?{from:social.id}:{})}));
  }
  return upgradeGraph({...graph,version:2,nodes});
}

// Older canvases put a wildcard condition on every path. Preserve a wired
// negative port so that loading a document never enables an unreachable action.
export function simplifyConditions(graph) {
  const nodes = validateGraph(graph);
  const negative = new Set(graph.nodes.filter(n => n.branch === 'no').map(n => n.from));
  const skip = n => n?.type === 'condition' && n.value === '*' && !negative.has(n.id);
  return {...graph,nodes:graph.nodes.filter(n => !skip(n)).map(node => {
    let edge = node;
    while (skip(nodes.get(edge.from))) edge = nodes.get(edge.from);
    if (edge === node) return node;
    return {...node,from:edge.from,...(edge.branch ? {branch:edge.branch} : {})};
  })};
}

// The saved species document contains only a placeholder for each inherited output.
// Expand private copies on load so changing one species can never alter another graph.
export function expandInherited(graph,global) {
  if (!species.includes(graph.species)) return graph;
  const source = validateGraph(global);
  const used = new Map(graph.nodes.map(n => [n.id,n]));
  const sharedCopies = new Map();
  const nodes = [];
  for (const local of graph.nodes) {
    if (!local.inherit) { nodes.push({...local}); continue; }
    const output = source.get(local.id);
    const path = [];
    for (let n = source.get(output.from); n; n = source.get(n.from)) path.unshift(n);
    let from = null, x = 30;
    for (const n of path) {
      if (sharedCopies.has(n.id)) {
        from = sharedCopies.get(n.id);
        x += colWidth;
        continue;
      }
      const {name,...copy} = n;
      const signal = name ? {signal:'shared_'+n.id.slice(7)} : {};
      const key = n.id;
      let id = key, i = 1;
      const existing = used.get(key);
      const inherited = {...copy,...signal,id,from,x,y:local.y+n.y-output.y};
      // A fork can have one local destination and one inherited destination.
      // Reuse an identical prefix until an edit makes its inputs differ.
      if (!existing || JSON.stringify(existing) !== JSON.stringify(inherited)) {
        while (used.has(id)) id = n.type+'_'+local.rule+'_'+i++;
        inherited.id = id;
        if (existing || Math.abs(inherited.y-local.y) > 100) inherited.y = local.y;
        while ([...used.values()].some(other => !other.inherit && Math.abs(other.x-inherited.x)<150 && Math.abs(other.y-inherited.y)<86)) {
          inherited.x -= colWidth;
        }
        used.set(id,inherited);
        nodes.push(inherited);
      }
      sharedCopies.set(n.id,id);
      from = id;
      x += colWidth;
    }
    nodes.push({...output,from,x,y:local.y,inherit:true});
  }
  return {...graph,nodes};
}

export function compactGraph(graph) {
  if (!species.includes(graph.species)) return graph;
  const defaults = new Map(defaultGraph(graph.species).nodes.map(n => [n.id,n]));
  const nodes = new Map(graph.nodes.map(n => [n.id,n]));
  const inherited = new Set();
  for (const output of graph.nodes) {
    if (!output.inherit) continue;
    for (let n = nodes.get(output.from); n; n = nodes.get(n.from)) inherited.add(n.id);
  }
  // If a local override still uses the same upstream nodes, keep its copy on disk.
  for (const node of graph.nodes) {
    if (node.inherit || inherited.has(node.id)) continue;
    for (let n = nodes.get(node.from); n && !n.inherit; n = nodes.get(n.from)) inherited.delete(n.id);
  }
  return {...graph,nodes:graph.nodes.filter(n => !inherited.has(n.id)).map(n => n.inherit ? defaults.get(n.id) : n)};
}

// A single input per node keeps each output's chain unambiguous. Sources may fan out.
// Cooldowns limit successes. Timers generate independent pulses at the start of a path.
export function compileGraph(graph, global = null) {
  const nodes = validateGraph(graph);
  const paths = new Map();
  const bound = new Set();
  for (const rule of rulesFor(graph.species)) {
    const output = nodes.get('action_' + rule.id);
    let child = output, n = nodes.get(output.from), seconds = 0, probability = 1;
    const conditions = [], inline = [];
    while (n && !isSource(n)) {
      bound.add(n.id);
      if (n.type === 'motion') inline.unshift(n);
      if (n.type === 'cooldown') seconds = Math.max(seconds,n.seconds);
      if (n.type === 'chance') probability *= n.percent/100;
      if (n.type === 'condition') conditions.push({...n,negate:child.branch === 'no'});
      child = n;
      n = nodes.get(n.from);
    }
    const draw=n?.type==='draw';
    let source = draw ? null : n?.type === 'event' ? nodes.get(n.from) : n;
    let signal = draw ? rule.id : n?.signal ?? (source && 'ready');
    if (signal?.startsWith('shared_')) {
      const key = signal.slice(7);
      const event = global?.nodes.find(item => item.id === 'source_'+key);
      signal = event?.signal ?? key;
      source ??= global?.nodes.find(item => item.id === event?.from);
    }
    const driver = source?.trigger === 'update' ? null : source;
    if (driver && signal.startsWith('clip_')) signal = 'ready';
    paths.set(rule.id,{output, seconds, driver, probability, conditions, signal, inline});
  }
  // A native opportunity is committed once. Any sibling tracks attached at
  // that event start with the behavior, not when a candidate first scores.
  const nativeStarts=new Set();
  for(const [id,{output,driver}] of paths){
    let source=nodes.get(output.from);
    while(source&&!isSource(source))source=nodes.get(source.from);
    if(!driver&&source?.type==='event'&&
       [`candidate_${id}`,'ready',id].includes(source.signal))nativeStarts.add(source.id);
  }
  // Compile the editable outputs after a behavior, including shared branches.
  // Independent chains can also start at an event, timer or runtime trigger.
  const children = new Map(), standalone = new Map(), extraDraws=new Map();
  for (const item of nodes.values()) {
    if (item.type !== 'motion' || bound.has(item.id)) continue;
    let child = item;
    for (let n = nodes.get(item.from); n; n = nodes.get(n.from)) {
      if (!children.has(n.id)) children.set(n.id,new Set());
      children.get(n.id).add(child);
      if (n.type === 'action' || bound.has(n.id)) break;
      if (isSource(n)) {
        if(n.type==='draw'){
          if(!extraDraws.has(child.id))extraDraws.set(child.id,{id:child.id,name:motions[graph.species][item.clip].name});
          break;
        }
        if(nativeStarts.has(n.id))break;
        let driver = n.type === 'event' ? nodes.get(n.from) : n;
        let signal = n.signal ?? 'ready';
        if (signal.startsWith('shared_')) {
          const shared = global?.nodes.find(e => e.id === 'source_'+signal.slice(7));
          driver ??= global?.nodes.find(t => t.id === shared?.from);
          signal = shared?.signal ?? signal.slice(7);
        }
        standalone.set(n.id,{node:n,signal,driver:driver?.trigger === 'update' ? null : driver});
        break;
      }
      child = n;
    }
  }
  function evaluate(id, values, draw) {
    const path = paths.get(id);
    if (!path?.output.enabled || !path.signal || !eventActive(path.signal,values,draw,id) ||
        !path.conditions.every(n => {
          if (n.value !== '*' && values[n.field] == null) return false;
          return matches(n,values) !== n.negate;
        })) return null;
    return path;
  }
  // One clock and one set of edge detectors per pet. Fan-out shares a single tick.
  const sources = new Map();
  for (const [id,path] of paths) {
    if (!path.driver || !path.output.enabled) continue;
    if (!sources.has(path.driver)) sources.set(path.driver,[]);
    sources.get(path.driver).push(id);
  }
  for (const root of standalone.values()) {
    if (!root.driver) continue;
    if (!sources.has(root.driver)) sources.set(root.driver,[]);
    sources.get(root.driver).push(root);
  }
  function createGate(random = Math.random, start = 0, onSchedule) {
    const last = new Map(), rolls = new Map(), pending = new Map();
    const history = [];
    const interactions=createInteractions(),contexts=new Map();
    const player = createMotionPlayer(motions[graph.species],onSchedule,interactions.publish);
    const active = new Set();
    let sampled = -Infinity, latest = {}, runningSince;
    const roll = percent => percent >= 100 || (percent > 0 && random()*100 < percent);
    function record(time,label,targets,context) {
      history.unshift({time,label,targets,...(context?{context}:{})});
      if (history.length > 6) history.pop();
    }
    function dispatch(id,time,values,previous,played,choice) {
      const parent = nodes.get(id);
      for (const n of children.get(id) ?? []) {
        if (parent.type==='draw'&&n.id!==choice)continue;
        if (parent.type === 'condition' && (values[parent.field] == null ||
            matches(parent,values) === (n.branch === 'no'))) continue;
        if (n.type === 'chance' && !roll(n.percent)) continue;
        if (n.type === 'cooldown' && time-last.get(n) < n.seconds) continue;
        let cursor = previous;
        if (n.type === 'motion' && roll(n.percent)) {
          cursor = player.schedule(n,time,previous,values.contact);
          played.push(motions[graph.species][n.clip].name);
        }
        const before = played.length;
        dispatch(n.id,time,values,cursor,played);
        if (n.type === 'cooldown' && played.length > before) last.set(n,time);
      }
    }
    function emit(id,time,values = latest) {
      const path = paths.get(id);
      if (!path?.output.enabled || !path.signal) return;
      if(contexts.has(id)){
        values={...values,contact:contexts.get(id)};
        contexts.delete(id);
      }
      if (!path.inline.length && !children.size) return;
      const played = [];
      let cursor;
      for (const motion of path.inline) {
        if (roll(motion.percent)) {
          cursor = player.schedule(motion,time,cursor,values.contact);
          played.push(motions[graph.species][motion.clip].name);
        }
      }
      dispatch(path.output.id,time,values,cursor,played);
      for (let n = nodes.get(path.output.from); n && children.size; n = nodes.get(n.from)) {
        if (children.has(n.id) && !standalone.has(n.id)) dispatch(n.id,time,values,cursor,played);
      }
      if (played.length) record(time,rules[id].name,played);
    }
    function runSource(root,time,values,played) {
      if (eventActive(root.signal,values,null,null)) dispatch(root.node.id,time,values,null,played);
    }
    const targetName = item => typeof item === 'string' ? rules[item].name : '动作编排';
    function interval(node) {
      return node.min + (node.max > node.min ? random()*(node.max-node.min) : 0);
    }
    const drivers = Array.from(sources,([node,ids]) => ({
      node,ids,previous:false,next:node.type === 'timer' ? start + interval(node) : null
    }));
    // The same dispatch handles authored messages, native edges and timers.
    // No receiver chooses or mutates another pet's response.
    function deliver(d,time,values,label,contact,passed=[]){
      const offset=passed.length;
      const params=contact?{...values,contact}:values;
      for(const id of d.ids){
        if(typeof id!=='string'){runSource(id,time,params,passed);continue;}
        pending.delete(id);
        contexts.delete(id);
        if(!evaluate(id,params))continue;
        pending.set(id,d.next??time+3);
        if(contact)contexts.set(id,contact);
        passed.push(rules[id].name);
      }
      record(time,label,passed.slice(offset),contact);
    }
    function receive(contact,time,values=latest){
      const played=[];
      if(!validName(contact.event)||contact.depth>8)return played;
      for(const d of drivers){
        if(eventName(d.node)===contact.event)deliver(d,time,values,contact.event,contact,played);
      }
      return played;
    }
    function observe(peers,self,time,values){
      advance(time,values);
      for(const msg of interactions.read(peers,self,time))receive(msg,time,values);
    }
    let lastContact;
    function advance(time,values) {
      latest = values;
      if (sampled === time) return;
      const initial = sampled === -Infinity;
      sampled = time;
      runningSince = values.running ? runningSince ?? time : undefined;
      for (const root of standalone.values()) {
        if (root.driver) continue;
        const {signal,node} = root;
        if (!eventActive(signal,values,null,null)) { active.delete(node); continue; }
        if (active.has(node)) continue;
        active.add(node);
        const played = [];
        runSource(root,time,values,played);
        if (played.length) record(time,signals[signal],played);
      }
      const contact=values.incoming?.scorched;
      if(contact&&contact!==lastContact)receive(contact,time,values);
      lastContact=contact;
      for (const d of drivers) {
        const {node} = d;
        if(node.trigger==='message')continue;
        let label;
        if (node.type === 'timer') {
          if (time < d.next) continue;
          d.next = time + interval(node);
          label = '定时器';
        } else if (node.trigger === 'metric') {
          const value = matches(node,values);
          const hit = value && !d.previous;
          d.previous = value;
          if (!hit) continue;
          label = fields[node.field]+' '+node.op+' '+node.value+'%';
        } else {
          const [name,field,edge] = triggers[node.trigger];
          const value = field === 'runningLong' ? time-runningSince >= 5-1e-9 : Boolean(values[field]);
          const hit = field ? value === edge && value !== d.previous : initial;
          d.previous = value;
          if (!hit || (node.trigger==='scorched'&&contact)) continue;
          label = name;
        }
        deliver(d,time,values,label,values.incoming?.[node.trigger]);
      }
    }
    function take(id,time) {
      if (!paths.get(id)?.driver) return true;
      const expiry = pending.get(id);
      pending.delete(id);
      return time <= expiry;
    }
    function commit(id,time) {
      last.set(id,time);
      // Social intent starts on approach. Choreography waits for actual contact.
      if (id !== 'social') emit(id,time);
    }
    function test(id,values,time,{draw,continuous=false,current=false} = {}) {
      advance(time,values);
      const path = evaluate(id,values,draw);
      if (!path || (!current && time - last.get(id) < path.seconds)) {
        rolls.delete(id);
        pending.delete(id);
        return 0;
      }
      if (path.driver && !current) {
        if (!take(id,time)) return 0;
        rolls.delete(id);
      }
      if (!continuous || !rolls.has(id)) {
        const pass = path.probability >= 1 || (path.probability > 0 && random() < path.probability);
        if (continuous) rolls.set(id,pass);
        if (!pass) return 0;
      } else if (!rolls.get(id)) return 0;
      if (!continuous) commit(id,time);
      return path.output.weight ?? 1;
    }
    function inspect() {
      return {history,timers:drivers.filter(d => d.next != null).map(d => ({
        id:d.node.id,targets:d.ids.map(targetName),remaining:Math.max(0,d.next-sampled)
      }))};
    }
    function drawMotion(id,time,values){
      const played=[];
      dispatch('idleDraw',time,values,null,played,id);
      record(time,'空闲抽取',played);
      return played.length>0;
    }
    return {test,commit,take,advance,receive,observe,drawMotion,packets:interactions.packets,inspect,emit,player,driven:id => Boolean(paths.get(id)?.driver),
      leave:id => rolls.delete(id),reset:() => rolls.clear()};
  }
  // Keep hunger urgency proportional to the edited threshold, including when the comparison is removed.
  const limits = paths.get('beg').conditions.filter(n => !n.negate && n.field === 'hunger' && ['<','<='].includes(n.op));
  const begLimit = Math.min(100,...limits.map(n => n.value))/100;
  const idleDraw=nodes.get('idleDraw');
  const inDraw=id=>{
    const path=paths.get(id);
    return !!(path?.output.enabled&&path.signal&&!path.driver);
  };
  return {evaluate,createGate,begLimit,idleDraw,inDraw,extraDraws,driver:id => paths.get(id)?.driver,driven:id => Boolean(paths.get(id)?.driver)};
}

export const behaviorGraph = compileGraph(defaultGraph());

// Only compiled paths are shared. Each animal has its own timers and sampled probabilities.
export function speciesGraphs(graphs) {
  const cache = new Map();
  const global = graphs[globalScope] ?? defaultGraph(globalScope);
  validateGraph(global);
  return kind => {
    if (!species.includes(kind)) return behaviorGraph;
    if (!cache.has(kind)) {
      const graph = upgradeGraph(graphs[kind]) ?? defaultGraph(kind);
      if (graph.species !== kind) fail('行为图与物种不匹配。');
      validateGraph(graph);
      cache.set(kind,compileGraph(expandInherited(graph,global),global));
    }
    return cache.get(kind);
  };
}

export const graphFor = speciesGraphs(saved);
