import test from 'node:test';
import assert from 'node:assert/strict';
import {activityRate} from '../src/ecology/rhythm.js';
import {preferredCorner} from '../src/ecology/territory.js';
import {createHabitat} from '../src/ecology/resources.js';
import {animals} from '../src/animals/catalog.js';
import {createPlayground} from '../src/playground/scene.js';
import {createCompanionship} from '../src/behavior/companionship.js';
import {createBrain} from '../src/behavior/brain.js';
import {createRelationships} from '../src/ecology/relationships.js';
import {socialCandidate, createPetSocial} from '../src/playground/social.js';

const step = 1 / 60;
const traits = {curiosity:0.9, playful:0.95, lazy:0.15, talkative:0.6, shyness:0.4};
const bounds = (x,y) => ({x,y});
function peer(species, id, x, y, extra) {
  return {species, pet_id:id, slot:id, x, y, scale:1, yaw:0, moving:false, speed:0, available:true, ...extra};
}

function simulate(species, id = 'observer', storage) {
  const mind = createCompanionship(id, {storage});
  const brain = createBrain();
  const actor = {x:0,y:0,yaw:0,speed:0};
  function tick(time, peers, params = {}) {
    const facts = {species, time, peers, actor, scale:1, traits, bounds, available:true, ...params};
    const companions = mind.prepare(facts);
    const choice = brain.decide({...facts, companions});
    const guide = mind.advance(choice.intent, actor, facts.available);
    return {guide, choice, snapshot:mind.snapshot()};
  }
  return {tick, actor};
}

test('Duck preview and execution prefer only an explicitly identified cat, independent of iteration order', () => {
  const actor = {x:0,y:0};
  const peers = [peer('青蛙','frog',0,200), peer('仓鼠','hamster',0,200), peer(null,'unknown',0,200,{is_duck:false})];
  const opts = {scale:1, preferCat:true, curiosity:0.8, available:true, ready:true};
  assert.equal(socialCandidate(actor, peers, opts).candidate, null);
  peers.push(peer('猫','b',0,200), peer('猫','a',200,0), peer('鸭','duck',0,150,{moving:true}));
  for (const list of [peers, peers.toReversed()]) {
    const social = createPetSocial(1, () => 0);
    assert.equal(social.peek(actor, list, opts).preferred, true);
    assert.equal(social.advance(3, actor, list, opts).approaching, 'a');
  }
});

test('A stationary pair rolls once at 80% and only one pet needs to face the other', () => {
  const actor = {x:0,y:0,yaw:Math.PI/2,speed:0};
  const other = peer('犬',0,200,0,{yaw:-Math.PI/2,curiosity:0.2});
  const options = {scale:0.7, curiosity:0.75, available:true, ready:true};
  let rolls = 0;
  const first = createPetSocial(1, () => (++rolls === 1 ? 0.8 : 0.799));
  const second = createPetSocial(0, () => assert.fail('The less curious pet should not initiate'));
  const firstPeer = peer('兔子',1,0,0,{yaw:actor.yaw,curiosity:0.75});

  assert.equal(first.peek(actor, [{...other,x:201}], options).meeting, false);
  assert.equal(first.peek({...actor,yaw:-Math.PI/2}, [{...other,yaw:actor.yaw}], options).meeting, false);
  assert.equal(first.peek(actor, [{...other,yaw:actor.yaw}], options).meeting, true);
  assert.equal(first.peek({...actor,yaw:0}, [{...other,yaw:actor.yaw}], options).meeting, true);
  assert.equal(first.peek(actor, [other], options).meeting, true);
  assert.equal(first.advance(step, actor, [other], options).greet, undefined);
  for (let i = 0; i < 600; i++) {
    assert.equal(first.advance(step, actor, [other], options).greet, undefined);
    assert.equal(second.advance(step, other, [firstPeer], {...options,curiosity:0.2}).greet, undefined);
  }
  assert.equal(rolls, 1);
  first.advance(step, actor, [{...other,x:225}], {...options, available:false});
  assert.equal(first.advance(step, {...actor,yaw:-Math.PI/2}, [other], options).greetingTo, 0);
  assert.equal(rolls, 2);

  const tied = createPetSocial(0, () => 0.65);
  assert.equal(tied.advance(step, other, [firstPeer], options).greet, true);
});

test('The recipient rolls once per invitation using its own interest', () => {
  const actor = {x:115,y:0};
  const invitation = peer('犬',0,0,0,{available:false,greeting_to:1});
  for (const interest of [0.6, 0.7]) {
    let rolls = 0;
    const social = createPetSocial(1, () => { rolls++; return 0.6; });
    const options = {scale:1, curiosity:1, interest, available:true, ready:true};
    assert.equal(social.advance(step, actor, [invitation], options).greet, undefined);
    const response = social.advance(0.8, actor, [invitation], options);
    assert.equal(Boolean(response.greet), interest > 0.6);
    assert.equal(response.greetingTo, undefined);
    social.advance(2, actor, [invitation], options);
    assert.equal(social.peek(actor, [invitation], options).invited, false);
    social.advance(step, actor, [invitation], options);
    assert.equal(rolls, 1);
  }
});

test('Playground pets can exchange greetings without being eligible to play ball', () => {
  const scenes = ['goldenHamster', 'frog'].map((id, slot) => {
    const scene = createPlayground({autonomous:true, observerId:id, random:() => 0.2});
    const animal = animals.find(entry => entry.id === id);
    scene.switchAnimal(animal);
    scene.resize(1000, 800, 1, 80, 700);
    scene.setPersonality({...animal.personality, ballDrive:0.8});
    scene.selectMode('follow');
    Object.assign(scene.actor,{x:400 + slot * 115,y:400});
    return scene;
  });
  const greetings = [];
  for (let frame = 0; frame < 180; frame++) {
    const snapshots = scenes.map((scene, slot) => scene.peerSnapshot(slot));
    if (frame === 0) snapshots[1].moving = true;
    scenes.forEach((scene,slot) => {
      scene.advance(step,{slot,companions:[snapshots[1-slot]],socializing:true,allowBallPlay:false});
      if (scene.encounter.greet) greetings.push({slot,to:scene.encounter.greetingTo});
    });
  }
  assert.deepEqual(greetings,[{slot:0,to:1},{slot:1,to:undefined}]);
});

test('Vision excludes distant objects behind the pet and remembers only the last visible position', () => {
  const {tick} = simulate('猫');
  const mouse = peer('仓鼠','h',0,-240,{moving:true,speed:150});
  assert.deepEqual(tick(0,[mouse]).snapshot.visible, []);
  mouse.y = 235;
  assert.equal(tick(0.3,[mouse]).guide.intent,'pursue');
  mouse.hidden = true;
  mouse.y = 391;
  const lost = tick(0.6,[mouse]);
  assert.deepEqual(lost.snapshot.visible, []);
  assert.equal(lost.guide.face.y,235);
  assert.equal(lost.guide.target,undefined);
  assert.equal(tick(1.2,[mouse]).guide,null);
});

test('Sweat follows an explicit pursuit through the escape, fades, and never appears on a bystander', () => {
  const mouse = createPlayground({autonomous:true,observerId:'mouse',random:() => 0.5});
  mouse.switchAnimal(animals.find(a => a.id === 'goldenHamster'));
  mouse.resize(1100,800,1,80,740);
  mouse.selectMode('follow');
  const cat = peer('猫','hunter',mouse.actor.x,mouse.actor.y - 220,{yaw:0, moving:true, speed:120});
  const advance = frames => {
    for (let i=0; i<frames; i++) mouse.advance(step,{socializing:true,companions:[cat],allowBallPlay:false});
    return mouse.pose.fx.sweat ?? 0;
  };
  cat.following = 'mouse';
  cat.pursuing = 'other';
  assert.equal(advance(12),0);
  cat.following = null;
  cat.pursuing = 'mouse';
  assert.equal(advance(8),1,'A pursuer behind the pet still triggers the visual cue');
  cat.y = mouse.actor.y + 130;
  cat.yaw = Math.PI;
  advance(1);
  assert.equal(mouse.ecology.intent,'retreat');
  cat.pursuing = null;
  assert.equal(advance(22),1,'Protection ends pursuit before the escape finishes');
  while (mouse.ecology.intent === 'retreat' && mouse.world.simTime < 3) advance(1);
  const fade = advance(10);
  assert.ok(fade > 0 && fade < 1);
  assert.equal(advance(14),0);
  cat.pursuing = 'mouse';
  assert.equal(advance(8),1);
  mouse.world.grabId = 1;
  assert.equal(advance(1),0);
});

test('Pursuit depends on energy, stops at a safe distance and cannot immediately restart', () => {
  const mouse = peer('仓鼠','h',0,260,{speed:120,moving:true});
  assert.equal(simulate('猫').tick(0,[mouse],{energy:0.2}).guide.intent,'observe');
  const {tick} = simulate('猫');
  assert.equal(tick(0,[mouse]).guide.intent,'pursue');
  assert.equal(tick(0.7,[{...mouse,y:118}]).guide,null);
  assert.equal(tick(2,[mouse]).guide,null);
  assert.equal(tick(26,[mouse]).guide.intent,'pursue');
  assert.equal(tick(26.1,[],{available:false}).snapshot.lastResult.result,null);
});

test('Approach and a tangential pass differ. Escape is bounded and protection covers another predator', () => {
  const cat = peer('猫','c',0,149,{speed:130,moving:true,yaw:Math.PI / 2});
  const {tick} = simulate('青蛙');
  assert.equal(tick(0,[cat]).guide.intent,'observe');
  cat.yaw = Math.PI;
  const dodge = tick(0.02,[cat]).guide;
  assert.equal(dodge.intent,'retreat');
  assert.ok(Math.abs(dodge.target.x) > 65 && dodge.target.y < 0);
  const stopped = tick(1.5,[cat]);
  assert.equal(stopped.snapshot.lastResult.result,'fled');
  assert.notEqual(tick(2,[{...cat,pet_id:'another'}]).guide?.intent,'retreat');
});

test('Directional relationships persist without slot identity and never award interrupted encounters', () => {
  const data = new Map();
  const storage = {getItem:key => data.get(key), setItem:(key,v) => data.set(key,v)};
  const cat = peer('猫','cat',0,155,{moving:true,speed:110,yaw:Math.PI});
  const hamster = simulate('仓鼠','h',storage);
  hamster.tick(0,[cat]);
  hamster.tick(1.5,[cat]);
  const fromHamster = createRelationships('h',storage);
  const fear = fromHamster.read('cat').fear;
  assert.ok(fear > 0 && fromHamster.remaining() > 0);
  assert.equal(createRelationships('cat',storage).read('h').fear,0);
  const {tick} = simulate('仓鼠','h',storage);
  const passing = {...cat,slot:8,yaw:Math.PI/2};
  tick(0,[passing]);
  tick(0.9,[passing],{available:false});
  assert.equal(createRelationships('h',storage).read('cat').fear,fear);
  tick(16,[passing]);
  tick(17.7,[passing]);
  const after = createRelationships('h',storage).read('cat');
  assert.ok(after.fear < fear && after.familiarity > 0);
  tick(18,[passing]);
  assert.deepEqual(createRelationships('h',storage).read('cat'),after);
});

test('Ducks form an acyclic queue and follow the bend instead of taking a shortcut', () => {
  const ducks = ['a','b','c'].map((id,i) => peer('鸭',id,0,360 - i * 180,{moving:true,speed:90}));
  for (const [index,expected] of [[0,undefined],[1,'a'],[2,'b']]) {
    const {tick,actor} = simulate('鸭',ducks[index].pet_id);
    actor.y = ducks[index].y;
    const others = ducks.filter((_,i) => i !== index);
    const first = tick(0,others);
    assert.equal(first.guide?.id,expected);
    if (index !== 2) continue;
    const curved = tick(0.3,[ducks[0],{...ducks[1],x:70}]);
    assert.equal(curved.guide.target.x,0);
    assert.ok(curved.guide.target.y > first.guide.target.y);
    assert.equal(tick(0.6,[ducks[0]]).guide,null);
  }
});

test('A frog answers a call from behind only once, after the caller stops', () => {
  const {tick} = simulate('青蛙');
  const frog = peer('青蛙','other',0,-250,{vocal:true});
  assert.equal(tick(0,[frog]).guide,null);
  frog.vocal = false;
  assert.equal(tick(1,[frog]).guide,null);
  assert.equal(tick(1.35,[frog]).guide.intent,'answer');
  assert.equal(tick(2.8,[frog]).guide,null);
  frog.vocal = true;
  tick(8,[frog]);
  frog.vocal = false;
  tick(9,[frog]);
  assert.equal(tick(9.4,[frog]).guide,null);
});

for (const [id, intent, clip] of [['goldenHamster','retreat','run'],['frog','retreat','run'],
  ['siamese','pursue','run'],['duckling','trail','walk']]) {
  test(id + ' executes a real companion reaction in the playground and releases control', () => {
    const scene = createPlayground({autonomous:true, random:() => 0.5});
    scene.switchAnimal(animals.find(a => a.id === id));
    scene.resize(1200,820,1,60,760);
    scene.selectMode('follow');
    scene.setPersonality({...animals[0].personality,...traits});
    Object.assign(scene.world.toy,{x:50,y:50});
    const {x,y} = scene.actor;
    const away = intent === 'retreat';
    const other = peer(intent === 'pursue' ? '仓鼠' : '猫','peer',x,y + (away ? 140 : 320),
      {moving:true,speed:150,yaw:away ? Math.PI : 0});
    const clips = new Set(), intents = new Set();
    for (let i = 0; i < 100; i++) {
      scene.advance(step,{socializing:true, companions:[other],allowBallPlay:false});
      clips.add(scene.actor.clip);
      intents.add(scene.decision.intent);
      assert.ok(Number.isFinite(scene.pose.head.yaw));
    }
    assert.ok(intents.has(intent),JSON.stringify([...intents]));
    assert.ok(clips.has(clip),JSON.stringify([...clips]));
    assert.ok(!clips.has('pounce'));
    assert.ok(Math.hypot(scene.actor.x-x,scene.actor.y-y) > 30);
    scene.advance(step,{socializing:false, companions:[],allowBallPlay:false});
    assert.equal(scene.ecology.intent,undefined);
    assert.equal(scene.world.pointer,null);
  });
}

test('Contested food has one winner independent of update order. Carrying and storage consume only one seed', () => {
  for (const reverse of [false,true]) {
    const yard = createHabitat('cache');
    const world = {width:800,topY:0,bottomY:520,simTime:0,bounds};
    yard.layout(world);
    const p = yard.items[0];
    const offers = [['lab-self','仓鼠',13], ['lab-peer','鸭',18]];
    if (reverse) offers.reverse();
    for (const [id,species,distance] of offers) yard.submit(id,species,yard.inspect(id,species,p,1),distance);
    const result = yard.resolve();
    assert.equal(result.length,1);
    assert.equal(result[0].state,'carried');
    const returning = yard.inspect('lab-self','仓鼠',p,1);
    assert.equal(returning.goal.kind,'home');
    yard.submit('lab-self','仓鼠',returning,11);
    assert.equal(yard.resolve()[0].state,'stored');
    assert.equal(yard.items.filter(item => item.state === 'ground').length,3);
    assert.equal(yard.resolve().length,0);
  }
});

test('Playground hamster takes a seed to shelter, peeks out, exits and releases a removed habitat', () => {
  const scene = createPlayground({autonomous:true,random:() => 0.5});
  scene.switchAnimal(animals.find(a => a.id === 'goldenHamster'));
  scene.resize(960,680,1.2,80,620);
  scene.selectMode('follow');
  const yard = createHabitat('cache');
  let entered = false, exited = false;
  for (let i=0; i<750; i++) {
    yard.layout(scene.world);
    scene.advance(step,{habitat:yard,socializing:true,allowBallPlay:false});
    yard.resolve();
    if (scene.peerSnapshot(0).hidden) entered = true;
    else if (entered) {exited = true; break;}
  }
  assert.ok(entered && exited);
  assert.deepEqual(yard.snapshot().events.map(e => e.state),['carried','stored']);
  scene.advance(step,{socializing:true,allowBallPlay:false});
  assert.equal(scene.world.pointer,null);
  assert.equal(scene.encounter.hidden,undefined);
});

test('Frog reaches a fly using its tongue and returns to a lily pad', () => {
  const scene = createPlayground({autonomous:true,random:() => 0.5});
  scene.switchAnimal(animals.find(a => a.id === 'frog'));
  scene.resize(810,520,1.5,125,475);
  scene.selectMode('follow');
  const yard = createHabitat('pond');
  let extended = false;
  for (let i=0; i<410; i++) {
    yard.layout(scene.world);
    scene.advance(step,{habitat:yard,socializing:true,allowBallPlay:false,climate:{hour:12,raining:true}});
    extended ||= scene.pose.tongue.extend > 0.8;
    yard.resolve();
  }
  assert.equal(extended,true);
  assert.equal(yard.snapshot().events.length,1);
  assert.equal(yard.items[0].state,'taken');
  const leaf = yard.leaves[0];
  assert.ok(Math.hypot(scene.actor.x-leaf.x,scene.actor.y-leaf.y) < 45);
});

test('Time of day and weather bias activity, preferred hamster corners survive slot changes', () => {
  assert.ok(activityRate('仓鼠',23) > activityRate('仓鼠',12));
  assert.ok(activityRate('鸭',23) < activityRate('鸭',12));
  assert.ok(activityRate('猫',6) > activityRate('猫',12));
  assert.ok(activityRate('青蛙',12,true) > activityRate('青蛙',12));
  const screen = {workLeft:0,workRight:900,workTop:0,workBottom:600};
  const a = preferredCorner('a',['a','b'],screen,1);
  assert.deepEqual(preferredCorner('a',['b','a'],screen,1),a);
  assert.notDeepEqual(preferredCorner('b',['b','a'],screen,1),a);
});

test('Two cats settle voluntarily. Only reciprocal company builds affection', () => {
  for (const consent of [true,false]) {
    const {tick} = simulate('猫','a');
    const other = peer('猫','b',0,150,{following:consent ? 'a' : null});
    assert.equal(tick(0,[other]).guide.intent,'settle');
    tick(2,[other]);
    const {snapshot} = tick(3.6,[other]);
    assert.equal(snapshot.lastResult.relationship.affection > 0,consent);
  }
});
