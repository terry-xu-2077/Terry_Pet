import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlayground} from '../src/playground/scene.js';
import {animals} from '../src/animals/catalog.js';
import {defaultGraph,globalScope,species} from '../src/behavior/graph-catalog.js';
import {compileGraph,expandInherited,validateGraph} from '../src/behavior/graph.js';
import {createSimulation,previewPose,audition} from '../src/lab/behavior-preview.js';
import {networkRoutes} from '../src/lab/behavior-network.js';
import {eventOrigin} from '../src/lab/event-origin.js';

function fixture(scope,change=()=>{},roll=0.2){
  const global=defaultGraph(globalScope);
  const graph=expandInherited(defaultGraph(scope),global);
  change(graph.nodes);
  const nodes=validateGraph(graph);
  const compiled=compileGraph(graph,global);
  const summary=n=>n.id;
  const origin=event=>eventOrigin(event,null,global,nodes,summary);
  function pathTo(n){
    const path=[];
    for(;n;n=nodes.get(n.from))path.unshift(n);
    return path;
  }
  const groups=networkRoutes({scope,nodes,origin,summary,pathTo,compiled});
  const entries=groups.flatMap(g=>g.items);
  const animal=animals.find(a=>a.species===scope);
  return {animal,entries,groups,sim:createSimulation(animal,compiled,entries,()=>roll)};
}

test('Behavior map resolves all species, idle decks and preview poses from the draft',()=>{
  for(const kind of species){
    const {groups,entries,animal,sim}=fixture(kind);
    const daily=groups.find(g=>g.index===2);
    assert.deepEqual(daily.branches.map(b=>b.key),['mouse','wander','draw']);
    const pool=daily.branches.at(-1).items;
    assert.equal(new Set(pool.map(()=>sim.draw().route.rule)).size,pool.length);
    for(const item of entries.filter(e=>!e.trigger)){
      const motion=previewPose(animal,audition(item));
      const pose=motion.sample(.48);
      assert.ok(Number.isFinite(animal.solve(pose).pose.root.yaw),kind+' '+item.name);
    }
  }
});

test('Simulation handles repeated incoming signals, custom probability and pose overlays',()=>{
  const reaction=percent=>fixture('猫',nodes=>{
    nodes.push({id:'t',from:null,x:0,y:0,type:'trigger',trigger:'pursued'},
      {id:'m',type:'motion',from:'t',x:10,y:0,clip:'wash',start:'after',delay:.3,percent});
  }).sim;
  const sim=reaction(100);
  for(let i=0;i<2;i++){
    const hit=sim.inject('pursued');
    assert.equal(hit.route.id,'m');
    assert.equal(hit.steps[0].node.clip,'wash');
    assert.ok(Math.abs(hit.steps[0].offset-.3)<1e-6);
  }
  assert.equal(reaction(0).inject('pursued').steps.length,0);
  const {animal,sim:other}=fixture('猫');
  assert.equal(other.inject('greeted').rule,'social');
  assert.equal(other.inject('greeted').rule,'social');
  assert.equal(other.inject('typingStart').rule,'accompany');
  assert.equal(other.inject('musicStart').rule,'music');
  assert.ok(previewPose(animal,other.inject('scorched')).sample(.4).fx.soot>0);
});

test('Dinosaur greeting and an independent fire channel start together',()=>{
  const {sim,animal}=fixture('小恐龙');
  const result=sim.inject('greeted');
  assert.deepEqual(result.steps.map(s=>s.node.clip),['fire']);
  assert.equal(result.rule,'social');
  assert.equal(result.steps[0].offset,0);
  const pose=previewPose(animal,result);
  assert.ok(pose.sample(.4).fx.jet>0);
  assert.ok(!pose.sample(1).fx.jet);
  assert.equal(fixture('小恐龙',undefined,.8).sim.inject('greeted').steps.length,0);
});

test('Automatic ticks use draft timers and the normal decision and idle engines',()=>{
  const {sim}=fixture('猫',nodes=>{
    Object.assign(nodes.find(n=>n.id==='timer_wander'),{min:4,max:null});
  });
  const log=[];
  for(let i=1;i<=460;i++){
    const r=sim.advance(.1);
    if(r)log.push([i,r.rule]);
  }
  assert.deepEqual(log[0],[40,'wander']);
  assert.ok(log.some(([,rule])=>rule.startsWith('clip_')));
  assert.ok(log.some(([,rule])=>rule==='rest'));
  assert.ok(log.some(([,rule])=>rule==='beg'));
});

test('Practice pets remain awake while idle, without disabling an authored sleep motion',()=>{
  for(const kind of ['猫','小恐龙','鸭']){
    const scene=createPlayground({autonomous:true,allowIdleSleep:false,random:()=>.44,
      care:{hunger:.8,energy:.8,affinity:.75}});
    scene.switchAnimal(animals.find(a=>a.species===kind));
    scene.resize(740,368,1.85,232,288,{petMargin:138});
    scene.selectMode('follow');
    const tick=()=>scene.advance(1/30,{slot:0,companions:[],allowBallPlay:false,socializing:true});
    for(let i=0;i<90*30;i++){
      tick();
      assert.ok(!scene.napping && !['lieDown','sleep'].includes(scene.actor.clip),kind+' at '+i/30);
    }
    scene.demonstrate({id:'sleepTest',clip:'sleep',start:'after',delay:0});
    tick();
    assert.equal(scene.peerSnapshot(0).clip,'sleep');
  }
});

test('An inline dinosaur yawn precedes the rest preview and never starts a fire jet',()=>{
  const {animal,entries,sim}=fixture('小恐龙',nodes=>{
    const rest=nodes.find(n=>n.id==='action_rest');
    delete rest.inherit;
    nodes.push({id:'beforeRest',from:rest.from,type:'motion',clip:'yawn',start:'after',delay:0,percent:100,x:150,y:180});
    rest.from='beforeRest';
  });
  const result=audition(entries.find(e=>e.rule==='rest'));
  assert.deepEqual(result.steps.map(s=>s.node.clip),['yawn']);
  const preview=previewPose(animal,result);
  const end=animal.clips.yawn.duration;
  assert.ok(preview.duration>end+.4);
  assert.deepEqual(preview.sample(0),animal.sample('idle',0,-.32));
  const yawn=preview.sample(end*.45);
  assert.ok(yawn.mouth.open>.5);
  assert.ok(!yawn.fx.jet);
  assert.deepEqual(preview.sample(end+.5),animal.sample('sleep',.5/animal.clips.sleep.duration,-.32));
  const automatic=sim.advance(22);
  assert.equal(automatic.rule,'rest');
  assert.deepEqual(automatic.steps.map(s=>s.node.clip),['yawn']);
});
