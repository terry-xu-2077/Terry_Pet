import {animals} from '../animals/catalog.js';
import {el} from '../app/dom.js';
import {rulesFor,triggers,isSource,globalScope} from '../behavior/graph-catalog.js';
import {motionTrack} from './motion-links.js';
import {idlePool} from '../behavior/sequences.js';
import {idleDrawHelp} from './event-origin.js';
import {compileGraph} from '../behavior/graph.js';
import {createBehaviorMap} from './behavior-map.js';
import {audition,createSimulation,tests} from './behavior-preview.js';

const clusters = [
  ['身体需要','#5dbdff'],['状态变化','#58e5d7'],['日常活动','#779bff'],
  ['主人在做什么','#bf97ff'],['周围有什么','#998dff'],['同伴之间','#f392ce'],['每隔一会儿','#79dcff']
];
function category(rule,root,event) {
  if (root.type==='draw'||rule?.sequence || ['mouse','wander'].includes(rule?.id)) return 2;
  if (root.type === 'timer') return 6;
  if (root.trigger === 'metric') return 0;
  const driver = root.trigger;
  if (['typingStart','typingEnd','click'].includes(driver)) return 3;
  if (['musicStart','musicEnd','ballNear','ballAway','start'].includes(driver)) return 4;
  if (['message','invitation','scorched','greeted','pursued'].includes(driver)) return 5;
  if (driver && driver !== 'update') return 1;
  const key = event?.signal && !['decision','ready'].includes(event.signal)
    ? event.signal.replace(/^(shared_|candidate_)/,'') : rule?.id;
  if (['beg','rest','idle','explore','forage'].includes(key)) return 0;
  if (['working','accompany','type','tap','doze','purr','typingOverload'].includes(key)) return 3;
  if (['invited','social','observe','pursue','retreat','settle','trail','answer','antic','greet',
    'cheekPouch','airBump','frogPerch','tongueKnot','duckDomino','bowling','duckRide','catRide','frogBoost','catBalance'].includes(key)) return 5;
  if (['moving','still','sleeping','awake','quickWag','fireYawn','tired','rollingHamster','tailHunt'].includes(key)) return 1;
  return 4;
}

// A family explains how its routes are evaluated. Only the idle draw and
// the brain actually compare alternatives. Other families group related inputs.
const decision = '全体候选一起比，不限本组。条件和概率通过后，按分数 × 权重择优。分数接近时优先保持当前行为。';
const independent = '各自检查，互不抽选。点一条路径查看来源、条件和概率。';
const edge = '每个信号分别触发。状态持续时不会重复触发，恢复后可再次触发。';
const policies = {
  mouse:['跟随鼠标','先检查','允许跟随时，先检查这条路。跟随期间不开始散步，也不抽空闲动作。'],
  wander:['自主散步','接着检查','没有跟随鼠标，宠物正在休息且没有表演时，才尝试散步。散步和抽签同时到点，先去散步。'],
  timed:['指定空闲动作','先于抽签','空闲时先检查已收到的信号。多个动作都能执行时，按下方顺序执行第一个通过的动作。'],
  draw:['空闲抽签','最后检查','还闲着才抽动作。'+idleDrawHelp],
  timer:['定时器','分别计时','每个定时器独立到点，同一输出可以驱动多条线。随机区间在每次到点后重新抽取。'],
  metric:['指标阈值','首次满足','指标进入设定范围时触发一次。离开后再次进入，才会再触发。'],
  needs:['日常需求','按分数选',decision],
  effects:['状态切换','变化触发',edge],
  reaction:['身体反应','各自检查',independent],
  work:['工作陪伴','按分数选',decision],
  touch:['点击与抚摸','各自检查',independent],
  keyboard:['键盘互动','各自检查',independent],
  screen:['桌面环境','各自检查',independent],
  furniture:['靠近家具','场景判定','靠近对应家具才检查互动机会，再检查冷却和概率。'],
  ball:['来球判断','按分数选',decision],
  play:['玩具互动','场景判定',independent],
  peers:['我对同伴','按分数选',decision],
  contact:['碰面时','场景判定',independent],
  received:['别人对我','被动触发',edge],
  signal:['实时信号','变化触发',edge],
  detached:['未连接','待接线','这条路径没有接到触发源，暂时不会执行。']
};
function family(group,rule,root) {
  if (group.index===2) {
    if(root.type==='draw')return 'draw';
    if (!rule) return 'detached';
    if (!rule.sequence) return rule.id;
    return root.type==='timer' || root.type==='trigger' && root.trigger!=='update' ? 'timed' : 'draw';
  }
  if (!isSource(root)) return 'detached';
  if (root.trigger === 'metric') return 'metric';
  if (root.type === 'timer') return 'timer';
  if (root.trigger && root.trigger !== 'update') return group.index===5 ? 'received' : group.index===1 ? 'effects' : 'signal';
  if (rule?.intent) return ['needs','needs','needs','work','ball','peers'][group.index];
  if (group.index === 1) return 'reaction';
  if (group.index === 5) return 'contact';
  if (group.index === 3) return ['type','typingOverload'].includes(rule?.id) ? 'keyboard' : 'touch';
  if (rule?.group === '家具互动') return 'furniture';
  if (rule?.spec) return 'play';
  return 'screen';
}
function branches(groups) {
  for (const group of groups) {
    group.branches = [];
    for (const item of group.items) {
      const key = item.family;
      let branch = group.branches.find(b=>b.key===key);
      if (!branch) {
        const [name,mode,help] = policies[key];
        branch = {key,name,mode,help,group,items:[]};
        group.branches.push(branch);
      }
      item.branch = branch;
      item.terms += ' '+branch.name+' '+branch.mode;
      branch.items.push(item);
    }
  }
  return groups.filter(g=>g.items.length);
}

// Read the same edges as the editor. A route summarizes a path without owning
// any of its values or positions, including species overrides of public paths.
export function networkRoutes({scope,nodes,summary,origin,pathTo,compiled,positions={}}) {
  const groups = clusters.map(([name,color],index) => ({name,color,index,side:index < 3 || index===6 ? -1 : 1,items:[]}));
  const all = [...nodes.values()], covered = new Set();
  function insert(end,rule) {
    const path = pathTo(end), root = path[0], event = path.find(n => n.type === 'event');
    const source = event && origin(event);
    const shared = source?.driver;
    // Keep loose ends beside their old connections, including orphaned event sources.
    const pinned = (!isSource(root)||!rule && end.type!=='motion') && (positions[end.id]??positions[root.id]);
    const group = groups[pinned?.group] ?? groups[category(rule,shared ?? root,event)];
    const route = [...path];
    while (true) {
      const next = all.find(n => n.from === route.at(-1).id);
      if (!next) break;
      route.push(next);
    }
    const track = motionTrack(route,all);
    for (const n of track) covered.add(n);
    let cause = event ? summary(event) : summary(root);
    if (root.type === 'timer' || root.type === 'trigger' && root.trigger !== 'update') cause = summary(root);
    if (event?.signal.startsWith('shared_') && !event.from) cause = source.label.replace('全局 · ','');
    const branches = path.filter(n => n.type === 'condition');
    if (branches.length) {
      const c = branches.at(-1);
      const no = path[path.indexOf(c)+1]?.branch === 'no';
      cause = (no ? '否 · ' : '')+summary(c).replace('？','');
    }
    const clips = track.filter(n => n.type === 'motion').map(summary);
    const name = rule?.name ?? end.name ?? (clips.length ? clips.join('、') : summary(end));
    const enabled = isSource(root) && end.enabled !== false;
    if (!enabled) cause = isSource(root) ? '已停用' : '未连接';
    const terms = [group.side < 0 ? '我自己' : '外界',group.name,source?.label,source?.detail,name,cause,...track.map(summary)].join(' ').toLowerCase();
    const driver = (rule && compiled.driver(rule.id)) || shared || root;
    const key = pinned && Object.hasOwn(policies,pinned.key) ? pinned.key : family(group,rule,driver);
    group.items.push({id:end.id,name,cause,group,enabled,terms,source,track,scope,rule:rule?.id,family:key,driver});
  }
  for (const rule of rulesFor(scope)) insert(nodes.get('action_'+rule.id),rule);
  for (const event of all.filter(n => n.name)) insert(event);
  const parents = new Set(all.map(n => n.from));
  for (const end of all) {
    if (covered.has(end) || parents.has(end.id)) continue;
    const path = pathTo(end);
    if (!path.some(n => n.type === 'action')) insert(end);
  }
  if (scope !== globalScope) {
    for (const trigger of ['metric','tired','rested','sootGone','greeted','scorched','pursued']) {
      if (all.some(n=>n.trigger===trigger)) continue;
      const cause = trigger === 'metric' ? '体力等指标变化' : triggers[trigger][0];
      const root = {type:'trigger',trigger};
      const group = groups[category(null,root)];
      group.items.push({id:'new_'+trigger,trigger,family:family(group,null,root),name:'＋ 配动作',cause,enabled:true,group,
        terms:[cause,group.name,group.side<0?'内部变化 buff':'外部变化'].join(' '),track:[]});
    }
  }
  const result = branches(groups);
  for(const group of result)group.branches.sort((a,b)=>Number(b.key==='received')-Number(a.key==='received'));
  const steps = groups[2].branches;
  const order = ['mouse','wander','timed','draw'];
  steps.sort((a,b)=>order.indexOf(a.key)-order.indexOf(b.key));
  const draw = steps.find(b=>b.key==='draw');
  if (draw && scope!==globalScope) {
    const {tickets} = idlePool(scope,compiled);
    draw.count=tickets.length;
    draw.items.sort((a,b)=>tickets.indexOf(a.rule)-tickets.indexOf(b.rule));
    draw.odds = !tickets.length?'暂无候选动作':'每轮 '+tickets.length+' 张 · 首抽每张 '+Number((100/tickets.length).toFixed(1))+'%';
  }
  return result;
}

export function createNetwork({select,summary,origin,pathTo,editor,bind}) {
  const inspector=el('inspector'), tabs=el('branchSwitch'), status=el('previewState');
  const map=createBehaviorMap({open,choose,editor});
  const editing=()=>!document.body.classList.contains('wideMap')&&!inspector.classList.contains('showLive');
  let state,groups=[],entries=[],group,branch,current,animal,sim,compiled,signature;
  let auto=true,animation,clock=0,delay=1,activeTime=0,last=0;
  function panel(show,live=false,redraw=true){
    document.body.classList.toggle('wideMap',!show);
    inspector.classList.toggle('showLive',live);
    el('editTab').setAttribute('aria-pressed',String(!live));
    el('liveTab').setAttribute('aria-pressed',String(live));
    inspector.scrollTop=0;
    if (redraw && state && groups.length) display();
  }
  function stop(){
    animation=null; map.reset();delay=3;
  }
  function display(){
    const global=state.scope===globalScope;
    el('flowTitle').textContent=group?(group.side<0?'内部变化':'外部变化')+'  /  '+group.name:state.scope+'的行为图';
    el('backMap').hidden=!group;
    el('newMoveButton').hidden=global;
    el('watch').hidden=global;
    el('autoRun').hidden=global||!!group;
    el('testToggle').hidden=global;
    if(global)el('testEvents').hidden=true;
    tabs.replaceChildren();
    tabs.hidden=!group || group.index===2 || group.branches.length<2;
    if(!tabs.hidden)for(const b of group.branches){
      const button=document.createElement('button');
      button.textContent=b.name;
      button.title=b.help;
      button.dataset.family=b.key;
      button.setAttribute('aria-pressed',String(branch===b));
      button.onclick=()=>open(group.index,b.key);
      tabs.append(button);
    }
    const daily=group?.index===2;
    const draw=daily && group.branches.find(b=>b.key==='draw');
    el('arrange').hidden=!group;
    if(animation)stop();
    const layout=editor.prepare({...state,entries,group:group?.index,key:branch?.key,draw},
      !!group&&current?.group===group&&(daily||current.branch===branch)&&editing());
    map.render(groups,group,branch,animal,state.scope,current,layout);
  }
  function open(index,key){
    stop();
    group=groups.find(g=>g.index===index);
    branch=group?.branches.find(b=>b.key===key)??group?.branches[0];
    status.textContent=group?'拖节点移动 · 拖圆点连线 · 点连线插入动作':'点击入口查看行为';
    el('findRoute').value='';
    panel(false);
    el('mapPane').scrollTo(0,0);
  }
  function render(next=state){
    const previousGraph=state?.graph;
    state=next;
    if(!state)return;
    const {scope,nodes,selected,chain,graph,global,positions}=state;
    const changed=scope!==(animal?.species??globalScope);
    const nextSignature=JSON.stringify([graph,global]);
    const rebuild=signature!==nextSignature || graph!==previousGraph;
    if(rebuild){
      stop();
      signature=nextSignature;
      animal=animals.find(p=>p.species===scope);
      compiled=compileGraph(graph,global);
      groups=networkRoutes({scope,nodes,summary,origin,pathTo,compiled,positions});
      entries=groups.flatMap(g=>g.items);
      sim=animal?createSimulation(animal,compiled,entries):null;
      activeTime=0;
      status.textContent=animal?(changed?'点击入口查看行为':'已更新预览'):'全局画布';
      if(changed){group=branch=current=null;panel(false,false,false);delay=1.2;}
      else {
        group=groups.find(g=>g.index===group?.index);
        branch=group?.branches.find(b=>b.key===branch?.key)??group?.branches[0];
      }
    }
    current=entries.find(r=>r.id===selected)??entries.find(r=>chain.includes(nodes.get(r.id)))??
      entries.find(r=>r.track.some(n=>n.id===selected));
    if(current && editing()) {group=current.group;branch=current.branch;status.textContent='拖圆点改线 · 点连线插入动作 · 点执行试播';}
    display();
  }
  function edit(item,n){
    if(item.trigger)return choose(item);
    stop();
    group=item.group;branch=item.branch;
    panel(true,false,false);
    select(item.id,true);
    if(n && state.nodes.has(n.id) && n.id!==item.id) select(n.id,true);
    requestAnimationFrame(()=>{
      const target=inspector.querySelector('#properties .selected');
      if(n && target)target.scrollIntoView({block:'nearest'});
    });
  }
  function play(result,id=result.route?.id){
    stop();
    status.textContent=result.label;
    clock=0;
    animation=map.animate(result,id);
  }
  function preview(){
    if(!animal||!current)return;
    if(state.nodes.get(state.selected)?.type==='draw')return drawTicket();
    if(!state.chain.some(n=>n.type==='motion'||n.type==='action')){
      status.textContent='请先连接一个动作或行为';
      return;
    }
    play(audition({...current,track:state.chain}));
  }
  function choose(item){
    if(!item)return;
    if(item.trigger){
      stop();bind(item.trigger);return;
    }
    edit(item);
  }
  function drawTicket(){
    if(!animal)return;
    const result=sim.draw();
    if(!result){status.textContent='从抽取节点连到一个动作再试';return;}
    if(result.skip){stop();status.textContent=result.label;}
    else play(result);
  }
  function external(key){
    if(!sim)return;
    const result=sim.inject(key);
    const route=result.route??entries.find(e=>e.trigger===key || e.driver?.trigger===key);
    if(route){
      result.route=route;
      open(route.group.index,route.family);
    }
    play(result);
    delay=6;
  }
  for(const [key,[label]] of Object.entries(tests)){
    const btn=document.createElement('button');
    btn.textContent=label;
    btn.dataset.signal=key;
    btn.onclick=()=>external(key);
    el('testEvents').append(btn);
  }
  function loop(now){
    const dt=Math.min(.15,(now-last)/1000);
    if(dt<1/40)return;
    last=now;
    if(!sim||document.hidden||document.querySelector('dialog[open]'))return;
    if(animation){
      clock+=dt;
      if(!animation(clock)){animation=null;delay=2;}
      return;
    }
    if(!auto || group || editing() || editor.active() || document.activeElement.matches('input,select,textarea') || inspector.classList.contains('showLive'))return;
    activeTime+=dt;delay-=dt;
    if(delay>0 || activeTime<.12)return;
    const tick=activeTime;activeTime=0;
    const result=sim.advance(tick);
    if(result?.route)play(result);
  }
  function frame(now){requestAnimationFrame(frame);loop(now);}
  requestAnimationFrame(frame);
  function reveal(){
    if(current){
      group=current.group;branch=current.branch;
      status.textContent='拖节点移动 · 拖圆点连线 · 点连线插入动作';
      panel(group.index===2||state.nodes.get(state.selected)?.type!=='action');
      center();
    }
  }
  function center(){
    el('board').querySelector('.node.selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function search(){
    const q=el('findRoute').value.trim().toLowerCase();
    if(!q)return;
    const hit=entries.find(r=>r.name.toLowerCase()===q || r.rule?.toLowerCase()===q)??entries.find(r=>r.terms.includes(q));
    if(hit){el('findRoute').value='';el('findRoute').blur();choose(hit);}
    else status.textContent='没有找到匹配的行为';
  }
  el('findRoute').onkeydown=e=>{if(e.key==='Enter')search();};
  el('findRoute').oninput=()=>{el('findRoute').setCustomValidity('');};
  el('autoRun').onclick=()=>{
    auto=!auto;el('autoRun').setAttribute('aria-pressed',String(auto));
    el('autoRun').textContent=auto?'自动运行':'已暂停';
    if(auto)open(null);
    else stop();
    delay=0;status.textContent=auto?'自动运行中':'自动运行已暂停';
  };
  el('testToggle').onclick=()=>el('testEvents').hidden=!el('testEvents').hidden;
  el('moreSettings').onclick=()=>{
    const expanded=inspector.classList.toggle('expanded');
    el('moreSettings').textContent=expanded?'只看当前节点':'整条路线 ›';
  };
  el('backMap').onclick=()=>open(null);
  function inspect(){
    stop();
    inspector.classList.remove('expanded');
    el('moreSettings').textContent='整条路线 ›';
    panel(true,false,false);
  }
  el('liveTab').onclick=el('mapLive').onclick=()=>panel(true,true);
  el('hidePanel').onclick=()=>panel(false);
  function live(sample){el('mapLive').classList.toggle('online',!!sample);}
  function back(){if(document.body.classList.contains('wideMap'))open(null);else panel(false);}
  return {render,live,editing,center,preview,inspect,back,reveal,stop,home:()=>open(null),open};
}
