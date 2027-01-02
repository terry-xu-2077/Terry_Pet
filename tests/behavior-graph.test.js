import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultGraph,rules,species,globalScope} from '../src/behavior/graph-catalog.js';
import {compileGraph,readParameters,validateGraph,speciesGraphs,upgradeGraph,expandInherited,compactGraph,simplifyConditions} from '../src/behavior/graph.js';
import {createBrain} from '../src/behavior/brain.js';
import {antics,createJournal} from '../src/behavior/antics/journal.js';
import {desktopActionSequences,createDesktopActions} from '../src/desktop/actions.js';
import {companionIntents} from '../src/behavior/companionship.js';

function edit(changes) {
  const graph = defaultGraph();
  const index = validateGraph(graph);
  for (const [id,patch] of Object.entries(changes)) {
    if (index.has(id)) Object.assign(index.get(id),patch);
    else graph.nodes.push({id,x:0,y:0,from:null,...patch});
  }
  return compileGraph(graph);
}
const facts = {actor:{speed:0},traits:{},species:'猫',scale:1,time:0};

test('Unconditional events go straight to probability or cooldown on all canvases', () => {
  const global = defaultGraph(globalScope);
  for (const graph of [defaultGraph(),global,...species.map(kind => expandInherited(defaultGraph(kind),global))]) {
    const nodes = validateGraph(graph);
    assert.ok(!graph.nodes.some(n => n.type === 'condition' && n.value === '*'));
    assert.equal(nodes.get('chance_wander').from,'event_wander');
    assert.equal(nodes.get('chance_beg').from,'condition_beg');
    for (const n of graph.nodes.filter(n => n.type === 'cooldown' && n.id !== 'cooldown_fly')) {
      assert.equal(nodes.get(n.from).type,'event');
    }
  }
});

test('Legacy pass-through branches retain upstream polarity and leave wired false routes intact', () => {
  const graph = defaultGraph(globalScope);
  const nodes = validateGraph(graph);
  const stub = {id:'stub',type:'condition',field:'species',op:'=',value:'*',x:0,y:0,from:'condition_accompany',branch:'no'};
  graph.nodes.push(stub);
  const beg = nodes.get('condition_beg');
  beg.from = stub.id;
  delete beg.branch;
  const result = validateGraph(simplifyConditions(graph));
  assert.equal(result.has('stub'),false);
  assert.equal(result.get('condition_beg').from,'condition_accompany');
  assert.equal(result.get('condition_beg').branch,'no');
  beg.branch = 'no';
  assert.deepEqual(simplifyConditions(graph),graph);
});

test('Default outputs cover decisions, daily clips and every non-retired automatic journal entry', () => {
  const graph = edit({});
  for (const id of companionIntents) assert.ok(rules[id].intent);
  for (const [kind,seqs] of Object.entries(desktopActionSequences)) {
    for (const [clip] of seqs) assert.ok(rules['clip_'+clip].species.includes(kind));
  }
  for (const [id,spec] of Object.entries(antics)) {
    if (spec.retired) assert.equal(rules[id],undefined);
    else {
      const path = graph.evaluate(id,{});
      assert.equal(path.seconds,spec.minutes*60);
      assert.equal(path.probability,spec.chance);
    }
  }
  const brain = createBrain(null,graph);
  for (const id of Object.keys(brain.decide(facts).scores)) assert.ok(rules[id].intent);
});

test('Graph rejects invalid fields, cycles, dangling edges, incompatible triggers and invalid numbers', () => {
  for (const patch of [
    {condition_beg:{field:'constructor'}},{condition_beg:{from:'chance_beg'}},
    {chance_beg:{from:'absent'}},{timer_wander:{min:-1}},{chance_beg:{percent:101}},
    {action_beg:{weight:Infinity}},{action_beg:{from:'action_rest'}},
    {event_beg:{signal:'clip_wash'}},{event_beg:{from:'timer_rest'}},
    {timer_wander:{min:9,max:8}},{condition_beg:{value:NaN}}
  ]) assert.throws(() => edit(patch));
});

test('Pet values come from live care, traits and actor in editor units', () => {
  const params = readParameters({...facts,scale:2,traits:{agility:0.55},actor:{speed:50,runFatigue:0.3},
    care:{hunger:0.29,energy:0.38,affinity:0.2}});
  assert.deepEqual([params.speed,params.agility,params.stamina,params.hunger,params.energy,params.affinity],
    [25,55,70,29,38,20]);
  const graph = edit({condition_beg:{field:'agility',op:'>=',value:55}});
  assert.ok(graph.evaluate('beg',params));
  assert.equal(graph.evaluate('beg',{}),null);
});

test('Rewiring, thresholds, weight and disabling alter real selection without creating missing opportunities', () => {
  const hungry = {...facts,care:{canBeg:true,hunger:0.4,affinity:0.6}};
  const decide = (changes,inputs=hungry) => createBrain(null,edit(changes)).decide(inputs).intent;
  const threshold = {condition_beg:{value:80}};
  assert.equal(decide({}),'idle');
  assert.equal(decide(threshold),'beg');
  assert.equal(decide({...threshold,action_beg:{weight:0.01}}),'idle');
  assert.equal(decide({...threshold,action_beg:{enabled:false}}),'idle');
  assert.equal(decide({...threshold,action_beg:{from:null}}),'idle');
  assert.equal(decide({...threshold,chance_beg:{percent:0}}),'idle');
  assert.equal(decide({...threshold,chance_beg:{percent:0},action_beg:{from:'condition_beg'}}),'beg');
  assert.equal(decide({condition_beg:{from:'event_accompany'},action_beg:{weight:4}},
    {...hungry,care:{canBeg:true,hunger:0.1}}),'idle');
  assert.equal(decide({condition_beg:{from:'event_accompany'},action_beg:{weight:4}},
    {...hungry,working:true,care:{canBeg:true,hunger:0.1}}),'beg');
  assert.equal(decide({action_chase:{from:'event_idle',weight:10}},facts),'idle');
});

test('Chance is sampled once per continuous opportunity, clocks and rolls are private per pet', () => {
  let count = 0;
  const graph = edit({timer_wander:{max:null},cool:{type:'cooldown',from:'event_accompany',seconds:5},chance_accompany:{percent:40,from:'cool'}});
  const brain = createBrain(null,graph,() => ++count === 1 ? 0.6 : 0.2);
  const at = (time,working=true) => brain.decide({...facts,time,working,cling:1}).intent;
  assert.equal(at(0),'idle');
  assert.equal(at(2),'idle');
  assert.equal(count,1);
  at(3,false);
  assert.equal(at(4),'accompany');
  assert.equal(at(4.5),'accompany');
  at(5,false);
  assert.equal(at(6),'idle');
  assert.equal(at(9),'accompany');
  assert.equal(count,3);
  const other = createBrain(null,graph,() => 0);
  assert.equal(other.decide({...facts,time:6,working:true,cling:1}).intent,'accompany');
});

test('Idle draw skips failed tickets without rerolling and reshuffles after a full round',()=>{
  const graph = edit({chance_clip_loading:{percent:0}});
  const actions = createDesktopActions(()=>0.999,graph);
  const pet = {species:'螃蟹',clips:{sleep:{duration:0.1},sit:{duration:0.1},trick:{duration:0.1}}};
  assert.equal(actions.advance(7.9,pet,true),null);
  assert.equal(actions.advance(20,pet,false),null);
  assert.equal(actions.advance(0.11,pet,true),'sleep');
  assert.equal(actions.advance(1,pet,true),'follow');
  assert.equal(actions.advance(5,pet,true),'sit');
  assert.equal(actions.advance(1,pet,true),'follow');
  assert.equal(actions.advance(5,pet,true),null);
  const {last,round,remaining} = actions.inspect();
  assert.equal(last.ticket,'clip_loading');
  assert.equal(last.output,null);
  assert.equal(round,1);
  assert.equal(remaining,1);
  assert.equal(actions.advance(4.9,pet,true),null);
  assert.equal(actions.advance(0.11,pet,true),'trick');
  assert.equal(actions.advance(1,pet,true),'follow');
  assert.equal(actions.advance(5,pet,true),'sleep');
  assert.equal(actions.inspect().round,2);
});

test('Periodic idle actions start at the edited interval and only on supported species', () => {
  const graph = edit({timer_clip_knead:{type:'timer',min:2,max:null},event_clip_knead:{from:'timer_clip_knead'}});
  const actions = createDesktopActions(() => 0,graph);
  const cat = {species:'猫',clips:{knead:{duration:0.1}}};
  assert.equal(actions.advance(1.9,cat,true),null);
  assert.equal(actions.advance(0.11,cat,true),'knead');
  assert.equal(actions.advance(0.2,cat,true),'follow');
  assert.equal(actions.advance(1.7,cat,true),null);
  assert.equal(actions.advance(0.2,cat,true),'knead');
  assert.equal(actions.advance(2.1,{species:'仓鼠'},true),null);
});

test('Journal uses the initiating pet and edited probability and cooldown, preserving manual visits', () => {
  const graph = edit({chance_fireYawn:{percent:2},cooldown_fireYawn:{from:'condition_fireYawn',seconds:120},
    condition_fireYawn:{type:'condition',from:'event_fireYawn',field:'energy',op:'>=',value:50},action_cushion:{enabled:false}});
  let now = 0, roll = 0.21;
  const j = createJournal({graph,random:() => roll,now:() => now});
  const dino = {pet_id:'d',species:'小恐龙',energy:80};
  const begin = () => j.begin('fireYawn',[dino]);
  assert.equal(begin(),null);
  roll = 0.19;
  assert.ok(begin().complete());
  now = 119999;
  assert.equal(begin(),null);
  now++;
  dino.energy = 49;
  assert.equal(begin(),null);
  dino.energy = 50;
  assert.ok(begin().complete());
  assert.equal(j.begin('cushion',[dino]),null);
  assert.ok(j.begin('cushion',[dino],{invited:true}).complete());
});

test('Every species has an independent canvas with inherited public paths and native capabilities', () => {
  const global = defaultGraph(globalScope);
  const publicNodes = validateGraph(global);
  publicNodes.get('chance_beg').percent = 40;
  for (const kind of species) {
    const doc = defaultGraph(kind);
    const expanded = expandInherited(doc,global);
    const nodes = validateGraph(expanded);
    assert.equal(nodes.get('chance_beg').percent,40);
    assert.deepEqual(compactGraph(expanded),doc);
    for (const [clip] of desktopActionSequences[kind]) assert.ok(nodes.has('action_clip_'+clip));
  }
  const cat = expandInherited(defaultGraph('猫'),global);
  const nodes = validateGraph(cat);
  nodes.get('chance_beg').percent = 20;
  delete nodes.get('action_beg').inherit;
  const stored = compactGraph(cat);
  publicNodes.get('chance_beg').percent = 80;
  const resolve = speciesGraphs({猫:stored,全局:global});
  const params = {hunger:21,working:0};
  assert.equal(resolve('猫').evaluate('beg',params).probability,0.2);
  assert.equal(resolve('仓鼠').evaluate('beg',params).probability,0.8);
  assert.equal(resolve('仓鼠').evaluate('chase',params),null);
  assert.equal(resolve('猫').evaluate('runningWheel',params),null);
  assert.ok(resolve('仓鼠').evaluate('runningWheel',params));
});

test('Shared decision event splits into complementary branches and rejects invalid false edges', () => {
  const graph = speciesGraphs({})('猫');
  const work = {working:1,hunger:20}, free = {...work,working:0};
  assert.ok(graph.evaluate('accompany',work));
  assert.equal(graph.evaluate('beg',work),null);
  assert.ok(graph.evaluate('beg',free));
  assert.equal(graph.evaluate('accompany',free),null);
  assert.equal(graph.evaluate('beg',{...free,hunger:75}),null);
  assert.throws(() => edit({action_beg:{branch:'no'}}));
});

test('A timer draws once per interval, even when a condition fails, and shares its pulse across branches', () => {
  const graph = edit({timer_wander:{min:2,max:6},condition_wander:{type:'condition',from:'event_wander',field:'energy',op:'>',value:50},
    chance_wander:{from:'condition_wander'},
    chance_mouse:{from:'condition_wander',branch:'no'}});
  const samples = [0.25,0.75,0.5,0.1];
  const gate = graph.createGate(() => samples.shift());
  const active = {energy:60}, tired = {energy:10};
  assert.equal(gate.test('wander',active,2.99),0);
  assert.equal(gate.test('wander',active,3),1);
  assert.equal(gate.test('mouse',active,3),0);
  assert.equal(gate.test('wander',active,3.01),0);
  assert.equal(gate.test('wander',tired,7.99),0);
  assert.equal(gate.test('wander',tired,8),0);
  assert.equal(gate.test('mouse',tired,8),1);
  assert.equal(gate.inspect().timers[0].remaining,4);
  assert.equal(gate.inspect().history.length,2);
  assert.equal(samples.length,1);
});

test('Runtime edge triggers fire once, and a changed global event propagates to species references', () => {
  const graph = edit({edge:{type:'trigger',trigger:'typingEnd'},event_clip_wash:{from:'edge'}});
  const gate = graph.createGate(() => 0);
  const at = (time,working) => gate.test('clip_wash',{working},time);
  assert.equal(at(0,false),0);
  assert.equal(at(0.1,true),0);
  assert.equal(at(0.2,true),0);
  assert.equal(at(0.3,false),1);
  assert.equal(at(0.4,false),0);
  at(0.5,true);
  assert.equal(at(0.6,false),1);
  const global = defaultGraph(globalScope);
  const nodes = validateGraph(global);
  nodes.get('source_working').signal = 'nearby';
  nodes.get('event_rest').signal = 'shared_working';
  const duck = speciesGraphs({全局:global})('鸭');
  assert.equal(duck.evaluate('rest',{working:true,nearby:false}),null);
  assert.ok(duck.evaluate('rest',{working:false,nearby:true}));
});

test('An idle draw uses its own delays, connected enabled actions and authored motion branches',()=>{
  const doc=defaultGraph('猫');
  const nodes=validateGraph(doc);
  Object.assign(nodes.get('idleDraw'),{initial:2,repeat:3});
  for(const [clip] of desktopActionSequences.猫){
    if(clip!=='wash')nodes.get('action_clip_'+clip).enabled=false;
  }
  doc.nodes.push({id:'sound',type:'motion',clip:'meow',start:'after',delay:0,percent:100,from:'idleDraw',x:50,y:60});
  const graph=speciesGraphs({猫:doc})('猫');
  const played=[];
  const gate=graph.createGate(()=>.99,0,n=>played.push(n.clip));
  const actions=createDesktopActions(()=>.99,graph,gate);
  const pet={species:'猫',clips:{wash:{duration:.5}}};
  assert.equal(actions.advance(1.9,pet,true),null);
  assert.deepEqual(played,[]);
  actions.advance(.11,pet,true);
  assert.deepEqual(played,['meow']);
  assert.equal(actions.inspect().total,2);
  assert.equal(actions.inspect().last.name,'喵叫');
  assert.equal(actions.advance(2.9,pet,true),null);
  assert.equal(actions.advance(.11,pet,true),'wash');
  assert.deepEqual(played,['meow']);
  assert.equal(actions.inspect().remaining,0);
  nodes.get('action_clip_wash').from=null;
  const next=createDesktopActions(()=>.99,speciesGraphs({猫:doc})('猫'));
  next.advance(2,pet,true);
  assert.equal(next.inspect().total,1);
  nodes.get('idleDraw').initial=0;
  assert.throws(()=>validateGraph(doc),/等待时间/);
});

test('Legacy idle tickets share a draw node without repurposing independent timers',()=>{
  const graph=defaultGraph('猫');
  graph.nodes=graph.nodes.filter(n=>n.type!=='draw');
  for(const [clip] of desktopActionSequences.猫){
    const id='event_clip_'+clip;
    graph.nodes.push({id,type:'event',signal:'clip_'+clip,x:30,y:40,from:clip==='wash'?'clock':null});
    graph.nodes.find(n=>n.id==='chance_clip_'+clip).from=id;
  }
  graph.nodes.push({id:'clock',type:'timer',min:2,max:null,x:0,y:0,from:null});
  const migrated=upgradeGraph(graph);
  const nodes=validateGraph(migrated);
  assert.equal(nodes.get('chance_clip_knead').from,'idleDraw');
  assert.equal(nodes.get('event_clip_wash').from,'clock');
  assert.equal(upgradeGraph(migrated),migrated);
});
