import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {motions,layers,species,defaultGraph} from '../src/behavior/graph-catalog.js';
import {passiveSignals,speciesGraphs,upgradeGraph,validateGraph} from '../src/behavior/graph.js';
import {createMotionPlayer} from '../src/behavior/motion-player.js';
import {expandSyncLinks,linkStep,motionTrack} from '../src/lab/motion-links.js';
import {greetingFire} from '../src/behavior/antics/surprises.js';

const dino = animals.find(a => a.id === 'dino');
const motion = (id,clip,from,props={}) => ({id,clip,type:'motion',from,x:0,y:0,delay:0,start:'after',percent:100,...props});
const makeGate = (doc,roll=0) => speciesGraphs({[doc.species]:doc})(doc.species).createGate(()=>roll);
test('Incoming interactions only affect the target and fire once per transition',()=>{
  const doc = defaultGraph('小恐龙');
  const keys = ['greeted','pursued','scorched','sootGone','metric'];
  for (const trigger of keys) {
    doc.nodes.push({type:'trigger',id:'t_'+trigger,trigger,x:0,y:0,from:null,
      ...(trigger==='metric' ? {field:'stamina',op:'<',value:30} : {})},
      motion('m_'+trigger,'sit','t_'+trigger));
  }
  const gate = makeGate(doc);
  const peer = {greeting_to:0,pursuing:'mine'};
  const labels = () => gate.inspect().history.map(e=>e.label);
  const normal = {...passiveSignals([peer],1,'another',false),stamina:30};
  gate.advance(0,normal);
  gate.advance(0.1,{...passiveSignals([{...peer,hidden:true}],0,'mine',false),stamina:50});
  assert.deepEqual(labels(),[]);
  const hit = {...passiveSignals([peer],0,'mine',true),stamina:29};
  gate.advance(0.2,hit);
  gate.advance(0.3,hit);
  assert.deepEqual(labels(),['体力 < 30%','被熏黑','被同伴追逐','收到同伴问候']);
  gate.advance(0.4,normal);
  gate.advance(0.5,normal);
  gate.advance(0.6,{...normal,stamina:20});
  assert.deepEqual(labels().slice(0,3),['体力 < 30%','熏黑效果消退','体力 < 30%']);
  doc.nodes.at(-2).field='species';
  assert.throws(()=>validateGraph(doc),/指标/);
});

test('Every species offers its own clips and can sample every supported layer',()=>{
  for (const kind of species) {
    const a = animals.find(a => a.species === kind);
    assert.deepEqual(Object.keys(motions[kind]).filter(key=>!['fire','openJaw'].includes(key)),Object.keys(a.clips));
    const pose = a.sample('idle',0.35,0.65);
    for (const [key,clip] of Object.entries(motions[kind])) {
      const player = createMotionPlayer(motions[kind]);
      player.schedule(motion('m',key,null),0);
      const played = player.apply(a,pose,clip.duration*0.5);
      assert.ok(Number.isFinite(a.solve(played).pose.root.yaw),kind+' '+key);
    }
    for (const layer of Object.keys(layers[kind])) {
      const player = createMotionPlayer(motions[kind]);
      player.schedule(motion('m','walk',null,{layer}),0);
      const played = player.apply(a,pose,0.15);
      assert.ok(Number.isFinite(a.solve(played).pose.root.yaw));
    }
  }
  assert.ok(!layers.仓鼠.tail && layers.鸭.wings);
  const cat = defaultGraph('猫');
  cat.nodes.push(motion('no','fire','action_social'));
  assert.throws(()=>validateGraph(cat),/物种/);
  Object.assign(cat.nodes.at(-1),{clip:'meow',layer:'wings'});
  assert.throws(()=>validateGraph(cat),/物种/);
});

test('Parallel links share one probability roll and keep independent delays after rewiring',()=>{
  const graph = defaultGraph('小恐龙');
  const jaw=motion('motion_social','yawn','chance_greetingSequence',{layer:'head'});
  const fire=graph.nodes.find(n=>n.id==='motion_fire');
  graph.nodes.splice(graph.nodes.indexOf(fire),0,jaw);
  jaw.x=fire.x;
  fire.delay=.7;
  const nodes = validateGraph(graph);
  assert.equal(jaw.from,'chance_greetingSequence');
  assert.equal(fire.from,jaw.from);
  assert.equal(fire.x,jaw.x);
  assert.notEqual(fire.y,jaw.y);
  let rolls = 0;
  const gate = speciesGraphs({小恐龙:graph})('小恐龙').createGate(()=>++rolls === 1 ? 0.25 : 0.8);
  // Ignore initialization of the wander timer.
  rolls = 0;
  gate.emit('social',1);
  assert.equal(rolls,1);
  assert.deepEqual(gate.inspect().history[0].targets,['打哈欠','喷火']);
  linkStep(graph.nodes,fire,jaw,false);
  assert.equal(fire.from,jaw.id);
  const sequential = makeGate(graph);
  sequential.emit('social',0);
  const pose = dino.sample('idle',0);
  assert.ok(!sequential.player.apply(dino,pose,1).fx.jet);
  assert.ok(sequential.player.apply(dino,pose,3).fx.jet > 0);
  fire.start='with';
  expandSyncLinks(graph);
  assert.equal(fire.from,jaw.from);
  assert.equal(fire.delay,0.7);
  const track = motionTrack([nodes.get(jaw.from),fire],graph.nodes);
  assert.deepEqual(track.map(n=>n.id),[jaw.from,jaw.id,fire.id]);
});

test('Greeting is sampled on contact, and the independent fire effect follows a moving mouth without moving any bones',()=>{
  const graph = defaultGraph('小恐龙');
  const gate = makeGate(graph,0.49);
  gate.commit('social',0);
  assert.equal(gate.inspect().history.length,0);
  gate.advance(.5,{candidates:{social:1}});
  assert.equal(gate.inspect().history.length,0);
  gate.emit('social',1);
  assert.deepEqual(gate.inspect().history[0].targets,['喷火']);
  const base = dino.sample('greet',0.25,0.85);
  const fire = gate.player.apply(dino,base,1.3);
  assert.deepEqual(fire.mouth,base.mouth);
  assert.ok(fire.fx.jet > 0);
  assert.deepEqual(fire.legBL,base.legBL);
  const no = makeGate(graph,0.5);
  no.emit('social',0);
  assert.equal(no.inspect().history.length,0);
  const graphNodes = validateGraph(graph);
  graphNodes.get('chance_greetingSequence').percent = 100;
  graphNodes.get('motion_fire').percent = 0;
  const greetOnly = makeGate(graph,0.9);
  greetOnly.emit('social',1);
  assert.deepEqual(greetOnly.player.apply(dino,base,1.3),base);
  const player = createMotionPlayer(motions.小恐龙);
  player.schedule(motion('flame','fire',null),0);
  for (const t of [0.25,0.49]) {
    const before = dino.sample('run',t,t*4);
    before.head.yaw = 0.35;
    const origin = dino.solve(before).mouthOrigin;
    const result = player.apply(dino,before,t);
    assert.deepEqual({...result,fx:before.fx},before);
    assert.ok(result.fx.jet > 0 && !before.fx.jet);
    const hit = greetingFire(dino,{x:10,y:20},result,1,player.burst,'fire');
    assert.equal(hit.x,10+origin.x*dino.bodyScale);
    assert.equal(hit.y,20+origin.y*dino.bodyScale);
    assert.equal(hit.yaw,before.root.yaw+before.head.yaw);
  }
});

test('A timer can drive a conditional sequence, with independent synchronized layers and ordered repeats',()=>{
  const graph = defaultGraph('小恐龙');
  graph.nodes.push({id:'tick',type:'timer',min:8,max:null,x:0,y:0,from:null},
    {id:'check',type:'condition',from:'tick',field:'energy',op:'>',value:40,x:0,y:0},
    motion('a','run','check',{rate:0.5}),motion('b','yawn','a',{layer:'mouth',start:'with'}),
    motion('c','fire','b',{delay:0.7,start:'with'}),motion('d','fire','c'),
    motion('e','sit','check',{branch:'no'}));
  const gate = makeGate(graph);
  gate.advance(7.9,{energy:70});
  assert.equal(gate.player.apply(dino,dino.sample('idle',0),7.9).fx.jet,undefined);
  assert.equal(gate.player.clip,undefined);
  gate.advance(8,{energy:70});
  assert.deepEqual(gate.inspect().history[0].targets,['大步奔跑','打哈欠','喷火','喷火']);
  const base = dino.sample('idle',0);
  assert.ok(!gate.player.apply(dino,base,8.45).fx.jet);
  assert.ok(gate.player.apply(dino,base,9.1).fx.jet > 0);
  assert.equal(gate.player.burst,8.7);
  assert.ok(gate.player.apply(dino,base,10.1).fx.jet > 0);
  assert.ok(Math.abs(gate.player.burst-9.63)<1e-6);
  gate.advance(16,{energy:15});
  assert.deepEqual(gate.inspect().history[0].targets,['歇脚']);
});

test('Running for five seconds starts an independent mouth and flame effect only once per run',()=>{
  const gate = makeGate(defaultGraph('小恐龙'),0.25);
  const base = dino.sample('run',0.3);
  gate.advance(0,{running:true});
  gate.advance(4.99,{running:true});
  assert.ok(!gate.player.apply(dino,base,4.99).fx.jet);
  gate.advance(5,{running:true});
  const applied = gate.player.apply(dino,base,5.35);
  assert.ok(applied.fx.jet > 0 && applied.mouth.open >= 0.9);
  assert.deepEqual(applied.legBL,base.legBL);
  gate.advance(11,{running:true});
  assert.ok(!gate.player.apply(dino,base,11.3).fx.jet);
  gate.advance(12,{running:false});
  gate.advance(13,{running:true});
  gate.advance(18,{running:true});
  assert.ok(gate.player.apply(dino,base,18.35).fx.jet > 0);
});

test('A local sequence can be moved, inserted inline or deleted without changing inherited behavior',()=>{
  const graph = defaultGraph('小恐龙');
  const nodes = validateGraph(graph);
  nodes.get('chance_greetingSequence').from='action_rest';
  const gate = makeGate(graph);
  gate.emit('social',0);
  assert.equal(gate.inspect().history.length,0);
  gate.commit('rest',1);
  assert.deepEqual(gate.inspect().history[0].targets,['喷火']);
  const before = nodes.get('chance_clip_sit');
  graph.nodes.push(motion('between','stretch',before.from));
  before.from='between';
  const inline = makeGate(graph);
  assert.ok(inline.test('clip_sit',{},2,{draw:'clip_sit'}));
  assert.deepEqual(inline.inspect().history[0].targets,['昂首摆尾']);
  const old = {...graph,version:1,nodes:graph.nodes.filter(n=>!n.id.endsWith('_runFive') && !['motion_social','motion_fire','chance_greetingSequence'].includes(n.id))};
  const upgraded = upgradeGraph(old);
  validateGraph(upgraded);
  const deleted = {...upgraded,nodes:old.nodes};
  assert.equal(upgradeGraph(deleted).nodes.length,old.nodes.length);
});
