import {createTraining} from './training.js';
import {eventNames,eventTrigger} from '../behavior/interactions.js';
import {eventPicker} from './interaction-fields.js';
import {createNetwork} from './behavior-network.js';
import {eventOrigin} from './event-origin.js';
import {motionTrack,linkStep,expandSyncLinks} from './motion-links.js';
import {chooseMotion,motionPanel,oddsControl} from './motion-editor.js';
import {el} from '../app/dom.js';
import {motions,defaultGraph, rules, signals, types, fields, operators, species, scopes, globalScope, sharedEvents, commonRules, colWidth, rowHeight, triggers, metrics, isSource} from '../behavior/graph-catalog.js';
import {upgradeGraph,validateGraph, matches, compactGraph, expandInherited, simplifyConditions} from '../behavior/graph.js';
import saved from '../behavior/saved-graph.json' with {type:'json'};
import {defaultChanceMultiplier} from '../behavior/antics/catalog.js';
import {createRouteEditor} from './behavior-canvas.js';

const api = '/api/behavior-graph';
const panel = el('properties');
const drafts = new Map(), baselines = new Map();
let undo, redo, scope, graph, positions, nodes, selected, focus, chain, revisions, saving = false;
const shared = () => scope === globalScope ? graph : drafts.get(globalScope).graph;
const allGraphs=()=>Object.fromEntries([...drafts].map(([kind,d])=>[kind,kind===scope?currentDocument():d.graph]));
const interactionNames=()=>eventNames(Object.values(allGraphs()));
const publicEvents = () => shared().nodes.filter(n => n.name);
const currentDocument = () => compactGraph(graph);
const serialize = g => JSON.stringify(g);
function changes() {
  const changed = {};
  for (const [kind,draft] of drafts) {
    const doc = kind === scope ? currentDocument() : draft.graph;
    if (serialize(doc) !== baselines.get(kind)) changed[kind] = doc;
  }
  return changed;
}
// Node placement belongs to this browser. Moving inherited nodes never overrides a rule.
const layoutKey=()=> 'terrypet.layout.v2.'+scope;
function rememberLayout(){
  try { localStorage.setItem(layoutKey(),JSON.stringify(positions)); } catch {}
}
function openCanvas(kind) {
  if (scope) {
    Object.assign(drafts.get(scope),{graph:currentDocument(),selected,focus});
  }
  scope = kind;
  positions={};
  try {
    const saved=JSON.parse(localStorage.getItem(layoutKey()));
    for(const [id,p] of Object.entries(saved??{})){
      if(Number.isFinite(p?.x)&&Number.isFinite(p?.y)&&p.x>0&&p.y>0&&p.x<=100000&&p.y<=100000)positions[id]=p;
    }
  } catch {}
  const draft = drafts.get(kind);
  ({undo,redo,focus,selected} = draft);
  graph = expandInherited(draft.graph,shared());
  nodes = validateGraph(graph);
  el('species').value = scope;
  el('reset').textContent = '重置'+scope+'画布';
  el('inspector').scrollTop = 0;
  select(nodes.has(selected) ? selected : output(focus).id);
  updateSamples();
}
let noticeTimeout, samples = [], lastSample = 0;
const origin = event => eventOrigin(event,owner(event.id),shared(),nodes,summary);
const editor = createRouteEditor({select:id=>{network.inspect();select(id,true);},stop:()=>network.stop(),change,add,notify,summary,origin,appendMotion,insertMotion,preview:()=>network.preview()});
const network = createNetwork({select,summary,origin,pathTo,editor,bind:bindSignal});
createTraining({allGraphs,interactionNames,bind:bindSignal});
const output = id => nodes.get('action_'+id);
const unit = field => ({speed:'单位/秒',restTime:'秒',species:''})[field] ?? '%';
function notify(message) {
  el('notice').hidden = false;
  el('notice').textContent = message;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => el('notice').hidden = true,4100);
}
function make(parent,tag,text,cls) {
  const item = document.createElement(tag);
  if (text != null) item.textContent = text;
  if (cls) item.className = cls;
  parent.append(item);
  return item;
}
function pathTo(node) {
  const path = [];
  while (node) {
    path.unshift(node);
    node = nodes.get(node.from);
  }
  return path;
}
function owner(id) {
  const parent = pathTo(nodes.get(id)).find(n => n.type === 'action');
  if (parent) return rules[parent.rule];
  if (pathTo(output(focus)).some(n => n.id === id)) return rules[focus];
  return Object.values(rules).find(r => pathTo(output(r.id)).some(n => n.id === id));
}
function summary(n) {
  switch (n.type) {
    case 'draw':return '空闲抽取';
    case 'event':
      if (n.from && n.signal.startsWith('clip_')) return '空闲动作机会';
      if (n.name) return n.name;
      if (n.signal.startsWith('shared_')) return publicEvents().find(e => e.id === 'source_'+n.signal.slice(7)).name;
      return n.signal === 'ready' ? owner(n.id)?.trigger ?? signals.ready : signals[n.signal];
    case 'condition':
      if (n.field === 'working') return n.value ? '主人工作中？' : '主人空闲？';
      if (n.value === '*') return '始终为是';
      return fields[n.field]+' '+n.op+' '+n.value+unit(n.field);
    case 'timer': return n.max === null ? '每 '+n.min+' 秒' : '随机 '+n.min+'–'+n.max+' 秒';
    case 'trigger': return n.trigger === 'message' ? n.event : n.trigger === 'metric' ? fields[n.field]+' '+n.op+' '+n.value+'%' : triggers[n.trigger][0];
    case 'cooldown': return n.seconds+' 秒';
    case 'motion': return motions[scope][n.clip].name+(n.percent === 100 ? '' : ' '+n.percent+'%');
    case 'chance': return n.percent+' %';
    case 'action': return rules[n.rule].name + (n.enabled ? '' : ' · 关');
  }
}
function updateStatus() {
  const changed = changes(), count = Object.keys(changed).length;
  for (const option of el('species').options) {
    option.textContent = option.value + (changed[option.value] ? ' •' : '');
  }
  el('status').textContent = saving ? '正在构建…' : !revisions ? '离线预览' : count ? count+' 张待保存' : '已同步';
  el('status').classList.toggle('dirty',Boolean(count));
  el('save').textContent = count > 1 ? '保存全部改动' : '保存并应用';
  el('save').disabled = saving || !revisions || !count;
  el('undo').disabled = !undo.length;
  el('redo').disabled = !redo.length;
}
function select(id,center = false) {
  selected = id;
  const published = scope === globalScope && publicEvents().find(n => n.id === id || n.from === id);
  const rule = published||nodes.get(id).type==='draw' ? null : owner(id);
  if (rule) focus = rule.id;
  chain = pathTo(published || (rule && pathTo(output(focus)).some(n => n.id === id) ? output(focus) : nodes.get(id)));
  if (!published&&nodes.get(id).type!=='draw') {
    // Follow the selected branch. Choosing a different wire's destination switches tracks.
    while (true) {
      const next = graph.nodes.filter(n => n.from === chain.at(-1).id);
      if (!next.length || (!rule && next.length > 1)) break;
      chain.push(next[0]);
    }
  }
  chain = motionTrack(chain,graph.nodes);
  network.render({scope,nodes,selected:id,chain,graph,global:shared(),positions});
  showProperties(rule);
  updateStatus();
  if (center) network.center();
}
const snapshot = () => ({graph:structuredClone(graph),positions:structuredClone(positions),selected,focus});
function restore(state) {
  ({graph,positions,selected,focus} = state);
  rememberLayout();
  graph = expandInherited(compactGraph(graph),shared());
  nodes = validateGraph(graph);
  select(nodes.has(selected) ? selected : output(focus).id);
}
function change(mutate,id = selected,center = false,reset = false) {
  const before = snapshot();
  const inherited = new Map(graph.nodes.filter(n => n.inherit).map(n => [n.id,serialize(pathTo(n))]));
  try {
    mutate();
    nodes = validateGraph(graph);
    if (!reset) {
      for (const [key,previous] of inherited) {
        const action = nodes.get(key), path = pathTo(action);
        if (previous !== serialize(path)) delete action.inherit;
      }
    }
  } catch (error) {
    restore(before);
    notify(error.message);
    return;
  }
  rememberLayout();
  undo.push(before);
  if (undo.length > 50) undo.shift();
  redo.length = 0;
  select(id,center);
}
function travel(from,to) {
  if (!from.length) return;
  to.push(snapshot());
  restore(from.pop());
  network.center();
}
function bindSignal(trigger) {
  const timer = trigger === 'interval';
  const spec=typeof trigger==='object'?trigger:{trigger};
  chooseMotion(scope,timer ? '每隔一段时间' : spec.event??triggers[spec.trigger][0],clip => {
    const id = 'n'+crypto.randomUUID(), from = 'n'+crypto.randomUUID();
    change(() => {
      const y = Math.max(...graph.nodes.map(n => n.y))+rowHeight;
      const source = timer ? {type:'timer',min:5,max:15} : {type:'trigger',...spec};
      if (trigger === 'metric') Object.assign(source,{field:'stamina',op:'<',value:30});
      graph.nodes.push({id:from,x:30,y,from:null,...source},
        {id,type:'motion',clip,percent:100,delay:0,start:'after',x:30+colWidth,y,from});
    },id,true);
    network.reveal();
    if(timer||spec.trigger==='metric')select(from,true);

  });
}
function appendMotion(parent,port) {
  chooseMotion(scope,summary(parent),clip=>{
    const id='n'+crypto.randomUUID();
    change(()=>graph.nodes.push({id,type:'motion',clip,percent:100,delay:0,start:'after',
      x:parent.x+colWidth,y:parent.y,from:parent.id,...(port==='no'?{branch:'no'}:{})}),id,true);
  });
}
function insertMotion(point,parent,dx) {
  const target=point.n;
  chooseMotion(scope,summary(target),clip=>{
    const id='n'+crypto.randomUUID();
    network.inspect();
    change(()=>{
      // Split just this input. Preserve a hidden probability gate and either condition outlet.
      const step={id,type:'motion',clip,percent:100,delay:0,start:'after',
        x:target.x,y:target.y,from:target.from};
      if(target.branch){step.branch=target.branch;delete target.branch;}
      target.from=id;
      if(target.type==='motion')target.start='after';
      graph.nodes.splice(graph.nodes.indexOf(target),0,step);
      // Make room when either endpoint was previously dragged by hand.
      const gap=point.x-parent.x;
      const offset=Math.max(0,2*dx-gap);
      if(positions[target.id]?.fixed||positions[parent.n.id]?.fixed){
        const view=positions[target.id]??positions[parent.n.id];
        positions[id]={...view,x:parent.x+(gap+offset)/2,y:(point.y+parent.y)/2,fixed:true};
        for(const node of graph.nodes){
          if(node===target||positions[node.id]?.fixed&&pathTo(node).includes(target)){
            const old=positions[node.id]??{...view,x:point.x,y:point.y};
            positions[node.id]={...old,x:old.x+offset,fixed:true};
          }
        }
      }
    },id,true);
  },{insert:true});
}
function addMotion() {
  const picked = nodes.get(selected);
  const anchor = picked.type === 'motion' && !graph.nodes.some(n => n.from === picked.id) ? picked : chain.at(-1);
  chooseMotion(scope,summary(anchor),(clip,standalone) => {
    const id = 'n'+crypto.randomUUID();
    change(() => {
      const node = {id,type:'motion',clip,from:standalone ? null : anchor.id,percent:100,
        x:anchor.x+colWidth,y:anchor.y,delay:0,start:'after'};
      while (graph.nodes.some(n => Math.abs(n.x-node.x)<160 && Math.abs(n.y-node.y)<95)) node.x += colWidth;
      graph.nodes.push(node);
      if (!standalone && anchor.type === 'motion' && anchor.from && motions[scope][clip].effect) {
        linkStep(graph.nodes,node,anchor,true);
      }
    },id,true);
  },{standalone:true});
}
function add(type) {
  if (!nodes) return;
  if (type === 'motion') return nodes.get(selected).type==='draw'?appendMotion(nodes.get(selected),'out'):addMotion();
  const id = 'n'+crypto.randomUUID();
  const current = nodes.get(selected);
  const defaults = {
    condition:{field:'energy',op:'>=',value:50},trigger:{trigger:'typingEnd'},timer:{min:5,max:15},cooldown:{seconds:10},chance:{percent:50},event:{signal:'ready'}
  };
  change(() => {
    const node = {id,type,x:current.x,y:current.y,from:null,...defaults[type]};
    if (type === 'timer' || type === 'trigger') {
      const start = chain[0].type==='draw'?chain[1]:chain[0];
      if(!start)throw Error('请先选择要单独计时的动作。');
      if (['trigger','timer'].includes(start.type)) {
        const {x,y,id:previous} = start;
        const replacement = {...node,x,y};
        graph.nodes = graph.nodes.filter(n => n !== start);
        for (const n of graph.nodes) if (n.from === previous) n.from = id;
        graph.nodes.push(replacement);
        return;
      }
      node.x = start.x - colWidth;
      node.y = start.y;
      while (graph.nodes.some(n => Math.abs(n.x-node.x)<160 && Math.abs(n.y-node.y)<95)) node.x -= colWidth;
      start.from = id;
    } else if (type === 'event') {
      const start = chain[0];
      const previous = chain.find(n => n.type === 'event');
      if (previous) throw Error('已有事件，请点事件节点修改触发事件。');
      const source = isSource(start);
      node.from = source ? start.id : null;
      const next = source ? chain[1] : start;
      if (next) next.from = id;
    } else if (isSource(current) && chain.length === 1) {
      node.from = current.id;
    } else {
      const target = isSource(current) ? chain.find(n => !isSource(n)) : current;
      if (!target) throw Error('请先连到一个行为输出。');
      node.from = target.from;
      if (target.branch) { node.branch = target.branch; delete target.branch; }
      node.x = target.x;
      node.y = target.y;
      target.from = id;
      for (const n of chain) if (pathTo(n).includes(target)) n.x += colWidth;
    }
    graph.nodes.push(node);
  },id,true);
}
function remove(node) {
  if (node.type === 'action' || node.type==='draw' || node.name) return;
  const next = graph.nodes.filter(n => n.from === node.id);
  change(() => {
    for (const n of next) {
      n.from = node.from;
      if (node.branch) n.branch = node.branch;
      else delete n.branch;
    }
    graph.nodes = graph.nodes.filter(n => n !== node);
  },next[0]?.id ?? output(focus).id);
}
function dropdown(parent,name,options,value,update) {
  const control = make(parent,'select');
  control.setAttribute('aria-label',name);
  for (const [v,text] of Object.entries(options)) control.add(new Option(text,v));
  control.value = value;
  control.onchange = () => update(control.value);
  return control;
}
function number(parent,name,n,key,max,suffix) {
  const input = make(parent,'input');
  input.type = 'number';
  input.min = 0;
  input.max = max;
  input.step = 'any';
  input.value = n[key] ?? (key === 'rate' ? 1 : '');
  if (key === 'rate') input.min = 0.1;
  input.setAttribute('aria-label',name);
  input.onchange = () => change(() => {
    n[key] = input.valueAsNumber;
    if (n.type === 'timer' && key === 'min' && n.max !== null && n.max < n.min) n.max = n.min;
  },n.id);
  input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
  make(parent,'span',suffix);
}
function showSource(event) {
  const info = origin(event);
  const box = make(panel,'div',null,'sourceInfo');
  make(box,'b','触发来源 · '+info.label);
  make(box,'p',info.detail);
  if (info.candidate) make(box,'small').dataset.candidate = info.candidate;
  if (info.target) make(box,'button','定位触发节点').onclick = () => select(info.target,true);
  if (info.global) make(box,'button','查看全局事件').onclick = () => {
    history.replaceState(null,'','#'+encodeURIComponent(globalScope));
    openCanvas(globalScope);
    select(info.global,true);
    network.reveal();
  };
  if (info.rule) make(box,'button','定位「'+rules[info.rule].name+'」').onclick = () => {
    select(output(info.rule).id,true);
  };
}
function showProperties(rule) {
  const chosen=nodes.get(selected);
  panel.dataset.kind=chosen.type;
  el('inspector').classList.remove('showLive');
  el('inspector').dataset.kind=chosen.type;
  el('editTab').textContent=summary(chosen);
  const previousRule = panel.dataset.rule;
  panel.dataset.rule = rule?.id ?? '';
  if (previousRule !== panel.dataset.rule) el('inspector').scrollTop = 0;
  panel.replaceChildren();
  if(chosen.type==='draw'){
    const box=make(panel,'div',null,'block draw selected');
    make(box,'h2','空闲时随机抽一个动作');
    for(const [key,text] of [['initial','首次等待'],['repeat','之后间隔']]){
      const row=make(box,'label',null,'row');
      make(row,'span',text);
      number(row,text,chosen,key,86400,'秒');
      row.querySelector('input').min=.1;
    }
    make(box,'div','每轮每个动作只抽一次。抽中后再检查条件和概率，没通过就跳过。','sourceInfo');
    make(box,'button','＋ 加入动作').onclick=()=>appendMotion(chosen,'out');
    showValues();
    return;
  }
  const title = make(panel,'div',null,'title');
  make(title,'h2',rule?.name ?? chain.at(-1).name ?? (chain.some(n => n.type === 'motion') ? '自定义动作' : '未接入行为'));
  if (rule) {
    const action = output(rule.id);
    const label = make(title,'label');
    const enabled = make(label,'input');
    enabled.type = 'checkbox';
    enabled.checked = action.enabled;
    enabled.onchange = () => change(() => {action.enabled = enabled.checked;});
    label.append(' 启用');
    make(panel,'p',scope+' · '+rule.group+' · '+rule.trigger);
    if (scope === globalScope) make(panel,'p','改动会同步到仍在继承这条行为的物种。');
    else if (action.inherit) make(panel,'p','行为继承自全局，动作编排只对'+scope+'生效。','inheritNote');
    else if (commonRules.has(rule.id)) {
      const row = make(panel,'div',null,'row');
      make(row,'span',scope+'独立规则');
      make(row,'button','恢复继承').onclick = () => change(() => {
        const path = pathTo(action);
        const extra = new Set(path.slice(0,-1).map(n => n.id));
        for (const n of graph.nodes) {
          if (!extra.has(n.id) && n !== action) for (const used of pathTo(n)) extra.delete(used.id);
        }
        graph.nodes = graph.nodes.filter(n => !extra.has(n.id));
        action.inherit = true;
        action.from = null;
        delete action.branch;
        graph = expandInherited(compactGraph(graph),shared());
      },action.id,true,true);
    }
  }
  const event = chain.find(n => n.type === 'event');
  const timedClip = rule?.sequence && (chain.some(n => n.type === 'timer' || n.type === 'trigger' && n.trigger !== 'update') ||
    event && origin(event).driver && origin(event).driver.trigger !== 'update');
  if (event && (selected === event.id || !chain.some(n => n.type === 'motion'))) showSource(event);
  if (scope !== globalScope) {
    motionPanel({area:panel,names:interactionNames(),scope,chain,selected,make,number,dropdown,change,select,add,remove,
      rewire:(n,previous,value) => change(() => linkStep(graph.nodes,n,previous,value === 'with'),n.id,true)});
    make(panel,'h2',rule?.intent ? '行为决策' : '触发设置');
  }
  if (event && selected !== event.id && chain.some(n => n.type === 'motion')) showSource(event);
  if (!isSource(chain[0])) make(panel,'p','连线已断开。请接入事件或行为。');
  let afterAction = false;
  for (const n of chain) {
    if (n.type==='draw') continue;
    if (n.type === 'action') afterAction = true;
    if (n.type === 'motion' || (n.type === 'chance' && afterAction && chain.some(t => t.type === 'motion'))) continue;
    if (n.type === 'action' && !rule?.intent) continue;
    const block = make(panel,'div',null,'block '+n.type+(selected === n.id ? ' selected' : ''));
    block.onclick = e => { if (!e.target.closest('input,select,button')) select(n.id); };
    const heading = make(block,'div',null,'heading');
    make(heading,'span',({action:'优先程度',chance:'出招概率',cooldown:'再次出招前要等',condition:'如果',event:'当',trigger:'当',timer:'每隔多久'})[n.type]);
    const set = (key,v) => change(() => {n[key] = v;},n.id);
    if (n.type === 'event') {
      if (n.name) {
        const input = make(block,'input');
        input.setAttribute('aria-label','公共事件名称');
        input.maxLength = 24;
        input.value = n.name;
        input.onchange = () => set('name',input.value.trim());
        const choices = Object.fromEntries(sharedEvents.map(key => [key,signals[key]]));
        dropdown(make(block,'div',null,'row'),'事件来源',choices,n.signal,v => set('signal',v));
        make(block,'p','公共事件由上游触发，也要满足此处选择的状态。其他画布可在事件列表中引用。');
      } else {
        const choices = Object.fromEntries(publicEvents().map(e => ['shared_'+e.id.slice(7),'全局 · '+e.name]));
        for (const [key,label] of Object.entries(signals)) {
          if (key.startsWith('clip_') && (!output(key) || !rule?.sequence && key !== n.signal)) continue;
          if (key.startsWith('candidate_') && !output(key.slice(10))) continue;
          choices[key] = label;
        }
        if (rule && !rule.intent) choices.ready = rule.sequence ? '每次空闲抽取' : rule.trigger;
        if (n.from && n.signal.startsWith('clip_')) choices[n.signal] = '空闲动作机会（取代抽签）';
        dropdown(block,'触发事件',choices,n.signal,v => set('signal',v));
      }
    } else if (n.type === 'condition') {
      make(heading,'small',null,'reading').dataset.id = n.id;
      dropdown(block,'读取参数',fields,n.field,v => change(() => {
        Object.assign(n,{field:v,op:['species','working'].includes(v) ? '=' : '>=',value:v === 'species' ? (scope === globalScope ? species[0] : scope) : v === 'working' ? 1 : 50});
      },n.id));
      const row = make(block,'div',null,'row');
      const kind = n.field === 'species';
      const ops = n.field === 'working' ? ['='] : kind ? (n.value === '*' ? ['='] : ['=','!=']) : operators;
      dropdown(row,'比较方式',Object.fromEntries(ops.map(op => [op,op])),n.op,v => set('op',v));
      if (n.field === 'working') {
        dropdown(row,'工作状态',{'0':'空闲','1':'工作中'},n.value,v => set('value',Number(v)));
      } else if (kind) {
        const choices = Object.fromEntries(species.map(s => [s,s]));
        if (rule?.species && n.op === '=' && n.value !== '*' && !rule.species.includes(n.value)) {
          make(block,'p','该物种不支持此行为，这条路径不会触发。');
        }
        if (n.value === '*') {
          choices['*'] = '始终为是';
          make(block,'p','旧条件始终为是，「否」路线不会触发。请选择具体物种或其他参数。');
        }
        dropdown(row,'选择物种',choices,n.value,v => set('value',v));
      } else number(row,'条件阈值',n,'value',unit(n.field) === '%' ? 100 : 100000,unit(n.field));
      const routes = make(block,'div',null,'routes');
      for (const no of [false,true]) {
        const targets = graph.nodes.filter(t => t.from === n.id && Boolean(t.branch) === no);
        const label = (no ? '否则 → ' : '满足 → ')+(targets.map(summary).join('、') || '＋ 选动作');
        const route = make(routes,'button',label);
        route.title = '拖动画布上的'+(no ? '否' : '是')+'端口连接其他节点';
        route.onclick = () => {
          if (!targets.length) { if(scope!==globalScope)appendMotion(n,no?'no':'out');else notify(route.title); return; }
          select(targets[0].id,true);
        };
      }
    } else if (n.type === 'timer') {
      make(heading,'small',null,'remaining').dataset.id = n.id;
      dropdown(block,'计时方式',{range:'随机间隔',fixed:'固定间隔'},n.max === null ? 'fixed' : 'range',
        v => set('max',v === 'fixed' ? null : Math.min(86400,n.min*2)));
      const timerRow = make(block,'div',null,'row');
      number(timerRow,n.max === null ? '间隔秒数' : '最短秒数',n,'min',86400,n.max === null ? '秒' : '至');
      if (n.max !== null) number(timerRow,'最长秒数',n,'max',86400,'秒');
      make(block,'p',n.max === null ? '每隔固定秒数触发一次。' : '首次启动和每次到点后都重新抽取间隔。');
    } else if (n.type === 'trigger') {
      dropdown(block,'运行时信号',Object.fromEntries(Object.entries(triggers).map(([key,[name]]) => [key,name])),n.trigger,v => change(() => {
        n.trigger = v;
        if(v==='message')n.event=interactionNames()[0];else delete n.event;
        if (v === 'metric') Object.assign(n,{field:'stamina',op:'<',value:30});
        else { delete n.field; delete n.op; delete n.value; }
      },n.id));
      if(n.trigger==='message'||['greeted','pursued','scorched','invitation'].includes(n.trigger))eventPicker(block,interactionNames(),n.event??triggers[n.trigger][0],event=>change(()=>{
        delete n.event;
        Object.assign(n,eventTrigger(event));
      },n.id),{label:'接收的事件'});
      if (n.trigger === 'metric') {
        dropdown(make(block,'div',null,'row'),'自身指标',Object.fromEntries(metrics.map(k=>[k,fields[k]])),n.field,v=>set('field',v));
        const row = make(block,'div',null,'row');
        dropdown(row,'指标比较方式',Object.fromEntries(operators.map(op=>[op,op])),n.op,v=>set('op',v));
        number(row,'指标阈值',n,'value',100,'%');
        make(block,'p','首次满足时触发一次。离开范围后再次满足，才会重新触发。');
      } else make(block,'p',n.trigger === 'update' ? '随行为决策持续检查。' : '状态变化时触发一次。');
    } else if (n.type === 'cooldown') {
      number(make(block,'div',null,'row'),'冷却秒数',n,'seconds',86400,'秒');
      make(block,'p','只限制两次成功的最短间隔。');
    } else if (n.type === 'chance') {
      if (rule?.intent && !afterAction) heading.firstChild.textContent = '选择这招的概率';
      if (rule?.sequence && !timedClip && !afterAction) heading.firstChild.textContent = '抽中后出招概率';
      if(selected===n.id)oddsControl(block,n,change);
      number(make(block,'div',null,'row'),'概率',n,'percent',100,rule?.spec ? '% 基础概率' : '%');
    } else {
      number(make(block,'div',null,'row'),'决策权重',n,'weight',10,'倍');
    }
  }
  const current = nodes.get(selected);
  const actions = make(panel,'div',null,'row nodeActions');
  if (current.from) make(actions,'button','断开输入').onclick = () => editor.disconnect(current);
  if (current.type !== 'action' && !current.name) make(actions,'button','删除'+types[current.type]).onclick = () => remove(current);
  if (chain.at(-1).name) { showValues(); return; }
  const detail = !rule ? '独立动作可直接连接定时器或运行时触发器。' : timedClip ? '触发信号取代默认抽签，宠物空闲时尝试执行动作。' : rule?.spec ? '基础概率受原有 10 倍系数、设置倍率和组合记录影响。全局冷却 60 秒，手动邀请不受影响。' :
    rule?.intent ? '先检查原有场景和物种资格，再按条件与概率参与评分。持续符合时只抽一次。' :
    rule?.sequence ? '空闲抽签后，按物种动作表顺序执行首个通过的动作。' : '在原有场景允许时检查条件。冷却从成功触发开始。';
  make(panel,'p',detail);
  if (graph.nodes.filter(n => n.from === current.id).length > 1) make(panel,'p','此节点有多个输出，改动会影响所有下游行为。');
  if (rule?.id === 'idle') make(panel,'p','未选中其他行为时仍会回到自由活动。');
  if (rule?.spec) {
    const chance = chain.slice(0,chain.indexOf(output(rule.id))).filter(n => n.type === 'chance').reduce((p,n) => p*n.percent/100,1);
    if (output(rule.id).enabled && isSource(chain[0])) {
      make(panel,'p','默认倍率下首次通过率约 '+Number(Math.min(100,chance*defaultChanceMultiplier*100).toFixed(2))+'%。');
    }
  }
  showValues();
}
function showValues() {
  const sample = samples.find(r => r.id === el('pet').value);
  network.live(sample);
  el('offline').hidden = Boolean(sample);
  el('stream').hidden = !sample;
  el('live').textContent = !sample ? '未连接' : performance.now()-lastSample < 2000 ? '● 实时' : '上次采样';
  for (const label of panel.querySelectorAll('[data-candidate]')) {
    const key = label.dataset.candidate;
    const score = sample?.values.candidates?.[key];
    label.textContent = score == null ? '' : (score > 0 ? '可参与决策' : '暂未满足')+' · 候选分数 '+score.toFixed(2);
  }
  for (const label of panel.querySelectorAll('.reading')) {
    const node = nodes.get(label.dataset.id);
    const value = sample?.values[node.field];
    label.textContent = value == null ? '' : (matches(node,sample.values) ? '通过 · ' : '未通过 · ')+format(value,node.field);
  }
  for (const label of panel.querySelectorAll('.remaining')) {
    const timer = sample?.triggers.timers.find(t => t.id === label.dataset.id);
    label.textContent = timer ? '剩余 '+timer.remaining.toFixed(1)+' 秒' : '';
  }
  if (!sample) return;
  const trace = el('trace');
  trace.replaceChildren();
  const idle = sample.triggers.idle;
  if (idle?.last) {
    const {time,ticket,output} = idle.last;
    make(trace,'p',time.toFixed(1)+'s · 抽到'+(idle.last.name??rules[ticket].name)+' → '+(output ? '执行'+(idle.last.name??rules[output].name) : '本次跳过')+
      ' · 第 '+idle.round+' 轮还剩 '+idle.remaining+' 张');
  }
  for (const t of sample.triggers.timers) make(trace,'p',t.targets.join('、')+' · '+t.remaining.toFixed(1)+' 秒后触发');
  for (const h of sample.triggers.history) make(trace,'p',h.time.toFixed(1)+'s · '+h.label+' → '+(h.targets.join('、') || '条件未通过'));
  el('now').textContent = sample.values.species+' · 当前决策 '+(rules[sample.intent]?.name ?? '—');
  el('values').replaceChildren();
  for (const [key,name] of Object.entries(fields)) {
    const v = sample.values[key];
    if (!Number.isFinite(v)) continue;
    const cell = make(el('values'),'div',name);
    make(cell,'b',format(v,key));
  }
}
function format(value,key) {
  if (key === 'working') return value ? '工作中' : '空闲';
  return typeof value === 'number' ? +value.toFixed(1)+(key === 'speed' ? '' : unit(key)) : value;
}
if (location.protocol === 'http:' && typeof BroadcastChannel === 'function') {
  const monitor = new BroadcastChannel('terrypet.behavior');
  monitor.onmessage = ({data}) => {
    if (!Array.isArray(data)) return;
    observed = data;
    lastSample = performance.now();
    if (scope) updateSamples();
  };
  el('pet').onchange = showValues;
  setInterval(() => {
    if (samples.length && performance.now()-lastSample > 2000) {
      el('live').textContent = '上次采样';
      network.live(null);
    }
  },1000);
}
let observed = [];
function updateSamples() {
    samples = observed.filter(s => scope === globalScope || s.values.species === scope);
    el('offline').firstChild.textContent = observed.length ? '当前桌面没有'+scope+'。请在' : '在同一浏览器打开';
    const picker = el('pet'), previous = picker.value;
    if (picker.length !== samples.length || samples.some((s,i) =>
        picker.options[i].value !== s.id || picker.options[i].text !== (s.name || s.id))) {
      picker.replaceChildren(...samples.map(s => new Option(s.name || s.id,s.id)));
      if (samples.some(s => s.id === previous)) picker.value = previous;
    }
    showValues();
}

async function save() {
  if (!revisions || saving) return;
  const graphs = structuredClone(changes());
  saving = true;
  updateStatus();
  try {
    const response = await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revisions,graphs})});
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    Object.assign(revisions,result.revisions);
    for (const [kind,doc] of Object.entries(graphs)) baselines.set(kind,serialize(doc));
    notify('已保存并构建。刷新网页桌面查看效果，原生桌宠需重新构建。');
  } catch (error) { notify(error.message); }
  finally { saving = false; updateStatus(); }
}

async function init() {
  let graphs = saved;
  if (location.protocol === 'http:') {
    try {
      const response = await fetch(api);
      if (!response.ok) throw Error();
      const data = await response.json();
      for (const doc of Object.values(data.graphs)) validateGraph(upgradeGraph(doc));
      ({revisions,graphs} = data);
    } catch { notify('未连接调试服务，无法保存。请通过 start-debug.ps1 打开编辑器。'); }
  }
  for (const kind of scopes) {
    const doc = graphs[kind] ? expandSyncLinks(simplifyConditions(upgradeGraph(graphs[kind]))) : defaultGraph(kind);
    baselines.set(kind,serialize(doc));
    drafts.set(kind,{graph:doc,undo:[],redo:[],focus:'accompany',
      selected:kind === globalScope ? 'source_working' : 'condition_accompany'});
    el('species').add(new Option(kind,kind));
  }
  el('species').disabled = false;
  el('species').onchange = () => {
    const kind = el('species').value;
    history.replaceState(null,'','#'+encodeURIComponent(kind));
    openCanvas(kind);
  };
  function followLink() {
    const [kindHash,requested] = location.hash.slice(1).split('/');
    const initial = scopes.find(kind => encodeURIComponent(kind) === kindHash) ?? '猫';
    const tabs=['needs','status','daily','owner','screen','peer','timers'];
    if (scope !== initial) openCanvas(initial);
    if (requested && output(requested)) {
      select(output(requested).id,true);
      network.reveal();
    } else {
      const tab = tabs.indexOf(requested??kindHash);
      if(tab>=0) network.open(tab);
      else network.home();
    }
  }
  followLink();
  window.addEventListener('hashchange',followLink);
  el('undo').onclick = () => travel(undo,redo);
  el('redo').onclick = () => travel(redo,undo);
  el('save').onclick = save;
  el('reset').onclick = () => {
    if (confirm('重置「'+scope+'」画布？'+(scope === globalScope ? '继承公共行为的物种也会同步更新。' : '此物种将恢复继承公共行为。'))) {
      change(() => {positions={};graph = expandInherited(defaultGraph(scope),shared());},'action_beg',true,true);
    }
  };
  window.onbeforeunload = e => {
    if (Object.keys(changes()).length) { e.preventDefault(); e.returnValue = true; }
  };
  window.onkeydown = e => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (editor.active()) editor.cancel();
      else network.back();
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); el('save').click(); }
    if (e.target.matches('input,select')) return;
    if ((e.ctrlKey || e.metaKey) && ['KeyZ','KeyY'].includes(e.code)) {
      e.preventDefault();
      el(e.shiftKey || e.code === 'KeyY' ? 'redo' : 'undo').click();
    }
    if (network.editing() && e.key === 'Delete') remove(nodes.get(selected));
  };
}
init();
