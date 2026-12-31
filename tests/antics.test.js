import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {fireExposure,swallowAt,sceneDuration} from '../src/behavior/antics/surprises.js';
import {roleMotion,rolePose} from '../src/behavior/antics/choreography.js';
import {createEnsemble} from '../src/behavior/antics/ensemble.js';
import {createTypingLoad} from '../src/behavior/antics/overload.js';
import {createPreview} from '../src/app/antics-preview.js';
import {antics, createJournal, historyForPet, journalKey} from '../src/behavior/antics/journal.js';
import {createHunt} from '../src/behavior/antics/hunt.js';
import {createBallPlay} from '../src/behavior/play.js';
import {furniture} from '../src/behavior/antics/furniture.js';
import {bedSettleTime,stationTime} from '../src/behavior/antics/bicycle.js';

const frog = {pet_id:'f', species:'青蛙', x:0,y:0,yaw:Math.PI/2,scale:1,speed:0};
const cat = {pet_id:'c', species:'猫', x:111,y:27,tip_x:69,tip_y:-34,clip:'idle',speed:0,scale:1,available:true};

test('Global percentage scales every event live, including zero, without bypassing cooldowns', () => {
  for (const [id,spec] of Object.entries(antics)) {
    let percent = 0, roll = 0;
    const journal = createJournal({percent:() => percent,random:() => roll});
    assert.equal(journal.begin(id,[frog]),null);
    percent = 100;
    const defaultChance = Math.min(1,spec.chance*10);
    roll = defaultChance;
    assert.equal(journal.begin(id,[frog]),null);
    percent = 200;
    roll = defaultChance===1 ? 0.999 : (defaultChance+Math.min(1,2*defaultChance))/2;
    if (spec.retired) {
      assert.equal(journal.begin(id,[frog]),null);
      continue;
    }
    assert.ok(journal.begin(id,[frog]).complete());
    percent = 500;
    assert.equal(journal.begin(id,[frog]),null);
  }
});

test('An eligible fire yawn starts below a 50% roll at default settings', () => {
  const dino = {pet_id:'d', species:'小恐龙'};
  for (const roll of [0.499,0.5]) {
    const journal = createJournal({random:() => roll});
    assert.equal(Boolean(journal.begin('fireYawn',[dino])),roll<0.5);
  }
});

function fixture() {
  const data = new Map();
  const storage = {getItem:k => data.get(k), setItem:(k,v) => data.set(k,v)};
  let at = 1000, roll = 0;
  const open = () => createJournal({storage,now:() => at,random:() => roll});
  return {open, data, wait:ms => at += ms, setRoll:value => roll = value};
}

test('Shared journal credits both participants exactly once, preserving aggregate history across restarts', () => {
  const {open,wait} = fixture();
  const a = open(), b = open();
  const ticket = a.begin('tailHunt',[frog,cat]);
  assert.equal(b.begin('stickyBall',[frog]),null);
  assert.deepEqual(b.snapshot().events,{});
  wait(1600);
  assert.ok(ticket.complete());
  assert.equal(ticket.complete(),false);
  assert.equal(b.begin('stickyBall',[frog]),null);
  for (let i=0; i<70; i++) {
    wait(8*60000);
    assert.ok(b.begin('stickyBall',[frog]).complete());
  }
  const history = open().snapshot();
  assert.equal(history.recent.length,64);
  assert.equal(history.events.stickyBall.count,70);
  assert.equal(history.events.tailHunt.firstAt,2600);
  assert.equal(historyForPet(history,'f').length,2);
  assert.deepEqual(historyForPet(history,'c')[0].partners,[{id:'f',species:'青蛙'}]);
  assert.deepEqual(historyForPet(history,'another'),[]);
});

test('Tail hunting rolls below 5% per encounter, cools down per pair for two hours and learns', () => {
  const {open,wait,setRoll} = fixture();
  const journal = open();
  const attempt = () => journal.begin('tailHunt',[frog,cat]);
  setRoll(0.05);
  assert.equal(attempt(),null);
  setRoll(0.04999);
  attempt().complete();
  wait(7199999);
  setRoll(0);
  assert.equal(attempt(),null);
  wait(1);
  setRoll(0.02);
  assert.equal(attempt(),null);
  setRoll(0.01);
  attempt().complete();
  assert.equal(journal.snapshot().events.tailHunt.count,2);
});

test('Aborts and stale reservations cannot earn credit or erase another window’s progress', () => {
  const {open,data,wait} = fixture();
  data.set(journalKey,'{broken');
  const journal = open();
  const a = journal.begin('tailHunt',[frog,cat]);
  a.cancel();
  assert.equal(a.complete(),false);
  const b = journal.begin('tailHunt',[frog,cat]);
  wait(6100);
  const c = open().begin('stickyBall',[frog]);
  assert.equal(b.complete(),false);
  c.complete();
  assert.deepEqual(Object.keys(journal.snapshot().events),['stickyBall']);
});

test('A stationary, hidden or distant tail never triggers. Nearby movement gets one roll until separation', () => {
  let rolls = 0;
  const hunt = createHunt('f',createJournal({random:() => { rolls++; return 1; }}));
  const watch = (t,p) => hunt.prepare(t,frog,[p],1,true);
  for (let i=0;i<900;i++) {
    const t = i/60;
    const motion = {tip_y:-34 + 10*Math.sin(t*6)};
    if (i < 120) watch(t,cat);
    else if (i < 240) watch(t,{...cat,...motion,hidden:true});
    else if (i < 360) watch(t,{...cat,...motion,x:300,tip_x:248});
    else watch(t,{...cat,...motion});
    assert.equal(rolls <= (i < 360 ? 0 : 1),true);
  }
  assert.equal(rolls,1);
  for (let i=0;i<240;i++) hunt.prepare(15 + i/60,frog,[cat],1,false);
  watch(19,cat);
  watch(19.2,{...cat,tip_x:73});
  assert.equal(rolls,1);
  watch(23,cat);
  watch(23.2,{...cat,tip_x:73});
  assert.equal(rolls,2);
});

test('Target disappears before contact or during recovery, no completion and no stale cue', () => {
  for (const lostAt of [0.3,0.9]) {
    const journal = createJournal({random:() => 0});
    const hunt = createHunt('f',journal);
    const moving = {...cat,tip_x:73};
    hunt.prepare(0,frog,[cat],1,true);
    assert.ok(hunt.prepare(0.2,frog,[moving],1,true));
    hunt.advance(true,frog,1);
    if (lostAt > 0.6) {
      hunt.prepare(0.67,frog,[moving],1,true);
      hunt.advance(true,frog,1);
      assert.equal(hunt.signal().antic_target,'c');
    }
    assert.equal(hunt.prepare(lostAt,frog,[],1,true),false);
    assert.deepEqual(hunt.signal(),{});
    assert.equal(journal.snapshot().recent.length,0);
  }
});

test('Taking the ball interrupts balance without a strike, reassignment or completion', () => {
  const journal = createJournal({random:() => 0});
  const play = createBallPlay(() => 0.5,journal);
  const pet = {...cat,x:0,y:0,slot:0,yaw:0,play_available:true,keeps_yarn:true,want_yarn:true,ball_interest:1,running:true};
  const input = {pets:[pet],toy:{x:0,y:100,vx:0,vy:0},land:(x,y)=>({x,y}),invited:'interested'};
  assert.equal(play.advance(0.01,input).job.phase,'pounce');
  input.toy.y = 35;
  const result = play.advance(1.14,input);
  assert.equal(result.job.antic_id,'catBalance');
  assert.equal(result.launched,false);
  assert.deepEqual(play.advance(0.1,{...input,held:true}),{});
  assert.deepEqual(play.advance(3,{...input,invited:null}),{});
  assert.deepEqual(journal.snapshot().events,{});
});

test('Typing fatigue uses real seconds, recovers during breaks and rolls once until rested', () => {
  for (const fps of [30,60,120]) {
    for (const stamina of [0,0.5,1]) {
      let trials = 0;
      const load = createTypingLoad(createJournal({random:() => {trials++; return 1;}}));
      const tick = rate => load.advance(1/fps,true,rate,stamina,frog);
      for (let n=0;n<30*fps;n++) tick(4);
      assert.equal(load.fatigue,0);
      for (let n=0;n<fps*3;n++) tick(7);
      assert.ok(Math.abs(load.fatigue-3/(5+11*stamina)) < 1e-6);
      for (let n=0;n<fps*4;n++) tick(0);
      assert.equal(load.fatigue,0);
      for (let n=0;n<fps*25;n++) tick(7);
      assert.equal(trials,1);
    }
  }
});

test('Leaving the keyboard cancels the typing overload before credit', () => {
  const j = createJournal({random:() => 0});
  const load = createTypingLoad(j);
  assert.equal(load.advance(6,true,7,0,cat),0);
  load.advance(0.5,true,7,0,cat);
  load.advance(0.01,false,0,0,cat);
  assert.deepEqual(j.snapshot().recent,[]);
  assert.ok(j.begin('rebound',[cat]));
});

test('A group needs an actual approach and acknowledgements from all participants', () => {
  const journal = createJournal({random:() => 0});
  const group = createEnsemble(journal);
  const a = {...frog,clip:'run',available:true};
  const b = {...cat,species:'鸭',available:true};
  const frame = {pets:[a,b],requireAck:true};
  a.yaw = -Math.PI/2;
  assert.equal(group.advance(0.1,frame),null);
  a.yaw = Math.PI/2;
  assert.equal(group.advance(0.1,frame).id,'frogPerch');
  group.advance(0.4,frame);
  assert.equal(group.advance(0.1,frame),null);
  assert.deepEqual(journal.snapshot().events,{});
});

test('Ball events require the same ball and striker, a real reversal or actual yarn', () => {
  const j = createJournal({random:() => 0});
  const group = createEnsemble(j);
  const p = {...cat,x:0,y:0};
  const ball = {id:4,ballType:'tennis',x:48,y:4,vx:190,vy:0};
  const frame = {pets:[p],balls:[ball]};
  group.struck(4,'someone-else',ball);
  assert.equal(group.advance(0.1,frame),null);
  group.struck(4,p.pet_id,ball);
  assert.equal(group.advance(0.1,frame),null);
  ball.vx = -110;
  assert.equal(group.advance(0.1,frame).id,'rebound');
  ball.held = true;
  assert.equal(group.advance(0.1,frame),null);
  assert.deepEqual(j.snapshot().recent,[]);
});

test('Canines match the feline roster and every new pet has working actions', () => {
  const count = species => animals.filter(a=>a.species===species).length;
  assert.equal(count('犬'),count('猫'));
  for (const id of ['shiba','corgi','dino','cornSnake','rabbit','lamb','cockatiel']) {
    const pet=animals.find(a=>a.id===id);
    assert.ok(pet.clips[pet.call] && pet.clips[pet.tap]);
  }
});

const participant = (species,x,y=0) => ({species,pet_id:species,x,y,yaw:Math.PI/2,
  scale:1,clip:'idle',speed:0,available:true});

test('Pouch pairs hide and release at both timer boundaries or immediately on request', () => {
  for (const host of ['猫','犬','青蛙']) for (const guest of host==='犬'?['仓鼠']:['仓鼠','兔子','小羊','玄凤鹦鹉']) {
    for (const delay of [0,1,'click']) {
      const pets=[participant(host,0),participant(guest,96)];
      const journal=createJournal({random:()=>0});
      const director=createEnsemble(journal,()=>delay==='click'?0.5:delay);
      const scene=director.advance(0,{pets});
      assert.equal(scene.id,'cheekPouch');
      director.advance(swallowAt+0.2,{pets});
      assert.ok(roleMotion(scene,0).holding && roleMotion(scene,1).hidden);
      const pet=animals.find(a=>a.species===host);
      const puff=rolePose(pet,roleMotion(scene,0),scene.t);
      assert.ok(puff.fx.cheeks>0.8);
      if (delay==='click') {
        pets[0].request_spit=true;
        director.advance(0.05,{pets});
        assert.ok(scene.spit_at<1);
      } else {
        const [start,range]=guest==='仓鼠'?[30,90]:[5,5];
        assert.equal(scene.spit_at,swallowAt+start+delay*range);
        director.advance(scene.spit_at-scene.t-0.05,{pets});
        assert.ok(roleMotion(scene,0).holding && roleMotion(scene,1).hidden);
        director.advance(scene.spit_at-scene.t+0.05,{pets});
      }
      assert.ok(!roleMotion(scene,1).hidden && !roleMotion(scene,0).holding);
      director.advance(0.81,{pets});
      if (guest==='仓鼠') {
        assert.ok(roleMotion(scene,1).turns>1);
        director.advance(1,{pets});
        assert.equal(roleMotion(scene,1).clip,'run');
      }
      assert.equal(director.advance(sceneDuration(scene)-scene.t+0.01,{pets}),null);
      assert.equal(journal.snapshot().events.cheekPouch.count,1);
    }
  }
});

test('All requested props summon the closest reachable pet even when it is busy', () => {
  const near={...participant('犬',175,250),scale:0.65,clip:'sleep',available:false,antics_blocked:true};
  const far={...participant('猫',270,250),scale:2,windup:'pounce',want_yarn:true,protected:true};
  const held={...participant('兔子',200,250),airborne:true};
  for (const id of Object.keys(furniture)) {
    const journal=createJournal({percent:()=>0});
    const director=createEnsemble(journal,()=>0.5);
    const props=[{id,x:200,y:250,scale:1,requested:5}];
    const closest=id==='runningWheel'?{...near,species:'仓鼠',pet_id:'hamster'}:near;
    const frame={pets:[far,closest,held],furnishings:props,blocked:true};
    const scene=director.advance(0,frame);
    assert.equal(scene?.cast[0].pet_id,closest.pet_id,id);
    assert.equal(scene.invited,true);
    assert.equal(director.advance(0.1,frame),scene,id);
  }
});

test('A summoned bed nap lasts 10–30 minutes without tying up other visits', () => {
  for (const roll of [0,1]) {
    const journal=createJournal({percent:()=>0});
    const director=createEnsemble(journal,()=>roll);
    const pets=[participant('猫',210,250),participant('犬',510,250)];
    const cushion={id:'cushion',x:250,y:250,scale:1,requested:5};
    const fountain={id:'fountain',x:500,y:250,scale:1};
    const furnishings=[cushion,fountain];
    const advance=dt=>director.advance(dt,{pets,furnishings});
    const scene=advance(0);
    const seconds=600+roll*1200;
    assert.equal(scene.station.sleepSeconds,seconds);
    cushion.requested=0;
    advance(scene.station.arrive+bedSettleTime);
    assert.equal(director.bedVisit,scene);
    assert.equal(roleMotion(scene,0).clip,'sleep');
    assert.equal(roleMotion(scene,0).weight,1);
    fountain.requested=5;
    assert.equal(advance(0).cast[0].species,'犬');
    fountain.requested=0;
    advance(seconds-1);
    assert.equal(roleMotion(scene,0).clip,'sleep');
    assert.ok(roleMotion(scene,0).weight>0.99);
    assert.equal(journal.snapshot().events.cushion,undefined);
    advance(1.05);
    assert.equal(roleMotion(scene,0).clip,'walk');
    assert.equal(stationTime(scene.station),bedSettleTime+seconds);
    advance(1);
    assert.equal(director.bedVisit,null);
    assert.equal(journal.snapshot().events.cushion.count,1);
    assert.equal(journal.snapshot().events.fountain.count,1);
  }
});

test('Summoning another pet lets the hamster finish its timed hold', () => {
  const journal=createJournal({random:()=>0});
  const director=createEnsemble(journal,()=>0.5);
  const pets=[participant('猫',100,250),participant('仓鼠',196,250),participant('犬',440,250)];
  const fountain={id:'fountain',x:450,y:250,scale:1,requested:5};
  const furnishings=[];
  const advance=dt=>director.advance(dt,{pets,furnishings});
  const pouch=advance(0);
  advance(1);
  furnishings.push(fountain);
  const visit=advance(0);
  assert.equal(visit?.cast[0].species,'犬');
  assert.equal(director.pouchVisit,pouch);
  assert.equal(pouch.spit_at,swallowAt+75);
  assert.ok(roleMotion(pouch,1).hidden);
  fountain.requested=0;
  advance(sceneDuration(visit));
  assert.ok(roleMotion(pouch,1).hidden);
  advance(sceneDuration(pouch)-pouch.t+0.01);
  assert.equal(director.pouchVisit,null);
  assert.equal(journal.snapshot().events.cheekPouch.count,1);
  assert.equal(journal.snapshot().events.fountain.count,1);
});

test('Fire hits multiple pets and rolls 30 to 60 seconds of soot independently for each', () => {
  const pets=[participant('小恐龙',0),participant('犬',84),participant('兔子',161,23),
    participant('青蛙',-80),participant('猫',110,95)];
  const rolls=[0,1];
  const director=createEnsemble(createJournal({random:()=>0}),()=>rolls.shift());
  const scene=director.advance(0,{pets});
  assert.equal(scene.id,'fireYawn');
  assert.equal(scene.cast.length,3);
  assert.deepEqual(scene.cast.slice(1).map(p=>p.sootDuration),[30,60]);
  assert.equal(rolls.length,0);
  const near=fireExposure(pets[0],pets[1]), far=fireExposure(pets[0],pets[2]);
  assert.ok(near.heat>far.heat && near.hit<far.hit);
  for (const [i,exposure] of [[1,near],[2,far]]) {
    const target=pets[i], animal=animals.find(a=>a.species===target.species);
    const before=roleMotion({...scene,t:exposure.hit-0.01},i);
    assert.deepEqual([before.x,before.y,before.clip,before.sweat],[target.x,target.y,'idle',0]);
    const t=exposure.hit+0.62;
    const escaping=roleMotion({...scene,t},i);
    const pose=rolePose(animal,escaping,t);
    assert.equal(escaping.clip,'run');
    assert.ok(escaping.x>target.x+20 && pose.fx.soot===1 && pose.fx.sweat>0.9);
    const settled=roleMotion({...scene,t:exposure.hit+2},i);
    assert.ok(settled.x>escaping.x && settled.clip==='idle' && settled.sweat===0 && settled.soot===1);
  }
  const nearSoot = age => roleMotion({...scene,t:near.hit+age},1).soot;
  const farSoot = age => roleMotion({...scene,t:far.hit+age},2).soot;
  assert.equal(nearSoot(-0.01),0);
  assert.equal(nearSoot(24),1);
  assert.ok(Math.abs(nearSoot(27)-0.5)<1e-6);
  assert.equal(nearSoot(30),0);
  assert.equal(farSoot(48),1);
  assert.ok(Math.abs(farSoot(54)-0.5)<1e-6);
  assert.equal(farSoot(60),0);
  assert.equal(director.advance(sceneDuration(scene),{pets}),null);
});

test('Fire preview keeps the soot after the escape scene and clears it at the rolled time', () => {
  const preview=createPreview('fireYawn');
  let state;
  for (let i=0;i<40;i++) state=preview.advance(0.1);
  assert.equal(state.scene,null);
  assert.equal(state.actors[1].pose.fx.soot,1);
  assert.equal(state.aftermath,true);
  state=preview.advance(25);
  assert.ok(state.actors[1].pose.fx.soot > 0 && state.actors[1].pose.fx.soot < 1);
  state=preview.advance(3);
  assert.equal(state.aftermath,false);
});

test('Fire escape uses a shorter route when there is limited space', () => {
  const pets=[participant('小恐龙',0),participant('青蛙',84)];
  const director=createEnsemble(createJournal({random:()=>0}));
  const scene=director.advance(0,{pets,fits:proposal=>roleMotion({...proposal,t:3},1).x<=170});
  assert.equal(scene.id,'fireYawn');
  assert.equal(scene.escape_scale,0.6);
  const t=fireExposure(...pets).hit+0.62;
  const escaping=roleMotion({...scene,t},1);
  const frog=animals.find(a=>a.species==='青蛙');
  const pose=rolePose(frog,escaping,t);
  assert.ok(escaping.x>pets[1].x && pose.root.y>escaping.lift && pose.fx.sweat>0);
});

test('A long pouch reservation excludes other windows until it is settled', () => {
  let now=0;
  const storage=new Map();
  const shared={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
  const open=()=>createJournal({storage:shared,random:()=>0,now:()=>now});
  const ticket=open().begin('cheekPouch',[cat,participant('仓鼠',96)]);
  now=121000;
  assert.equal(open().begin('skid',[frog]),null);
  ticket.cancel();
  assert.ok(open().begin('skid',[frog]));
});

for (const id of Object.keys(antics).filter(id=>!antics[id].retired)) {
  test('Preview plays through ' + id + ' once with finite motion and an isolated journal', () => {
    const preview = createPreview(id);
    let touches = 0, mounts = 0;
    for (let i=0;i<Math.max(240,60*(antics[id].duration+1));i++) {
      const {actor,pose,world,play,animal,actors} = preview.advance(1/60);
      if (actors && i%6 === 0) for (const member of actors) {
        assert.ok(Number.isFinite(member.actor.x + member.actor.y));
        const rig = member.animal.solve(member.pose);
        for (const joint of Object.values(rig.joints)) assert.ok(Number.isFinite(joint.x + joint.y));
      }
      if (pose.tongue?.extend > 0.94) touches++;
      if (pose.root.y > 13 && play?.phase === 'stunt' && Math.abs(actor.x-world.toy.x) < 1) mounts++;
      for (const value of [actor.x,actor.y,actor.yaw,pose.root.y,pose.head.yaw,world.toy.x,world.toy.y]) {
        assert.ok(Number.isFinite(value),animal.species);
      }
    }
    if (['tailHunt','rollingHamster','stickyBall'].includes(id)) assert.ok(touches > 2);
    if (id==='catBalance') assert.ok(mounts >= 55);
    assert.deepEqual(preview.journal.snapshot().recent.map(event => event.id),[id]);
  });
}
