import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {defaultGraph} from '../src/behavior/graph-catalog.js';
import {speciesGraphs,validateGraph,expandInherited,compactGraph} from '../src/behavior/graph.js';
import {eventNames,eventTrigger,interactionFor} from '../src/behavior/interactions.js';
import {layoutRoute} from '../src/lab/behavior-canvas.js';

const cat=animals.find(a=>a.species==='猫');
function add(graph,event,clip,interaction){
  const id='x'+graph.nodes.length;
  graph.nodes.push({type:'trigger',id,from:null,x:0,y:0,...eventTrigger(event)},
    {type:'motion',id:id+'step',from:id,x:100,y:0,clip,percent:100,start:'after',delay:0,...(interaction?{interaction}:{})});
  return graph.nodes.at(-1);
}
const pet=(id,x=0)=>({pet_id:id,x,y:0,scale:1});
const paint=(gate,time)=>gate.player.apply(cat,cat.sample('idle',.2,0),time);

test('Native social contact forks directly into greet and an ordinary probability node',()=>{
  const global=defaultGraph('全局'),doc=defaultGraph('小恐龙');
  const expanded=expandInherited(doc,global);
  const index=validateGraph(expanded);
  const layout=layoutRoute(index,'action_social');
  assert.equal(layout.points.get('action_social').from,'event_social');
  assert.equal(layout.points.get('chance_greetingSequence').from,'event_social');
  assert.equal(layout.points.get('motion_fire').from,'chance_greetingSequence');
  assert.equal(index.has('motion_social'),false);
  assert.deepEqual(compactGraph(expanded),doc);
  assert.equal(interactionFor(index.get('motion_fire')).target,'hit');
  for(const percent of [0,100]){
    doc.nodes.find(n=>n.id==='chance_greetingSequence').percent=percent;
    const actions=[];
    const gate=speciesGraphs({小恐龙:doc})('小恐龙').createGate(()=>.3,0,(node,item)=>actions.push([node.clip,item.start]));
    assert.ok(gate.test('social',{candidates:{social:1}},.1));
    assert.deepEqual(actions,[]);
    gate.emit('social',2);
    assert.deepEqual(actions,percent?[['fire',2]]:[]);
  }
});

test('A new event propagates once and replies only to its sender across species',()=>{
  const doc=defaultGraph('猫'),dino=defaultGraph('小恐龙');
  add(doc,'收到同伴问候','meow',{event:'听到猫叫',target:'nearby',when:'start'});
  add(dino,'听到猫叫','greet',{event:'回了一声',target:'sender',when:'start'});
  add(doc,'回了一声','wash');
  assert.ok(eventNames([doc]).includes('听到猫叫'));
  const graph=speciesGraphs({猫:doc,小恐龙:dino});
  const a=graph('猫').createGate(),b=graph('小恐龙').createGate(),other=graph('猫').createGate();
  const dinosaur=animals.find(p=>p.species==='小恐龙');
  a.receive({event:'收到同伴问候',from:'b'},0,{});
  paint(a,.1);
  const sender={...pet('a',20),interactions:a.packets(.1)};
  for(const t of [.1,.2])b.observe([sender],pet('b'),t,{});
  assert.equal(b.inspect().history.length,1);
  assert.equal(b.inspect().history[0].context.from,'a');
  b.player.apply(dinosaur,dinosaur.sample('idle',.2,0),.2);
  const reply={...pet('b'),interactions:b.packets(.2)};
  other.observe([reply],pet('c'),.3,{});
  assert.equal(other.inspect().history.length,0);
  a.observe([reply],pet('a'),.3,{});
  assert.deepEqual(a.inspect().history[0].targets,['洗脸']);
  assert.equal(a.packets(1).length,0);
});

test('No event on a miss, during a delay, outside range or before the selected end',()=>{
  const doc=defaultGraph('猫');
  const m=add(doc,'听见声音','meow',{event:'靠近我',target:'nearby',when:'end'});
  m.delay=.7;
  const make=()=>speciesGraphs({猫:doc})('猫').createGate();
  const a=make();
  a.receive({event:'听见声音',from:'b'},0,{});
  for(const t of [.1,.8,1.4]){paint(a,t);assert.deepEqual(a.packets(t),[]);}
  paint(a,2);
  const packet=a.packets(2);
  assert.equal(packet.length,1);
  add(doc,'靠近我','wash');
  const b=make();
  b.observe([{...pet('a',550),interactions:packet}],pet('b'),2,{});
  assert.equal(b.inspect().history.length,0);
  m.percent=0;
  const miss=make();
  miss.receive({event:'听见声音'},0,{});
  paint(miss,.9);paint(miss,2);
  assert.deepEqual(miss.packets(2),[]);
});

test('Malformed bindings are rejected and an interaction chain cannot recurse forever',()=>{
  const doc=defaultGraph('猫');
  const step=add(doc,'来玩','meow',{event:'',target:'nearby',when:'start'});
  assert.throws(()=>validateGraph(doc),/互动/);
  step.interaction.event='来玩';
  step.interaction.when='hit';
  assert.throws(()=>validateGraph(doc),/互动/);
  step.interaction.when='start';
  const gate=speciesGraphs({猫:doc})('猫').createGate();
  gate.receive({event:'来玩',depth:8},0,{});
  paint(gate,.1);
  assert.deepEqual(gate.packets(.1),[]);
});
