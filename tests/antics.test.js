import test from 'node:test';
import assert from 'node:assert/strict';
import {createEnsemble} from '../src/behavior/antics/ensemble.js';
import {createTypingLoad} from '../src/behavior/antics/overload.js';
import {createPreview} from '../src/app/antics-preview.js';
import {antics, createJournal, historyForPet, journalKey} from '../src/behavior/antics/journal.js';
import {createHunt} from '../src/behavior/antics/hunt.js';
import {createBallPlay} from '../src/behavior/play.js';

const frog = {pet_id:'f', species:'青蛙', x:0,y:0,yaw:Math.PI/2,scale:1,speed:0};
const cat = {pet_id:'c', species:'猫', x:111,y:27,tip_x:69,tip_y:-34,clip:'idle',speed:0,scale:1,available:true};

test('Global percentage scales every event live, including zero, without bypassing cooldowns', () => {
  for (const [id,spec] of Object.entries(antics)) {
    let percent = 0, roll = 0;
    const journal = createJournal({percent:() => percent,random:() => roll});
    assert.equal(journal.begin(id,[frog]),null);
    percent = 100;
    roll = spec.chance * 1.5;
    assert.equal(journal.begin(id,[frog]),null);
    percent = 200;
    assert.ok(journal.begin(id,[frog]).complete());
    percent = 500;
    assert.equal(journal.begin(id,[frog]),null);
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

test('Tail hunting rolls below 0.5% per encounter, cools down per pair for two hours and learns', () => {
  const {open,wait,setRoll} = fixture();
  const journal = open();
  const attempt = () => journal.begin('tailHunt',[frog,cat]);
  setRoll(0.005);
  assert.equal(attempt(),null);
  setRoll(0.00499);
  attempt().complete();
  wait(7199999);
  setRoll(0);
  assert.equal(attempt(),null);
  wait(1);
  setRoll(0.002);
  assert.equal(attempt(),null);
  setRoll(0.001);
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

for (const id of Object.keys(antics)) {
  test('Preview plays through ' + id + ' once with finite motion and an isolated journal', () => {
    const preview = createPreview(id);
    let touches = 0, mounts = 0;
    for (let i=0;i<240;i++) {
      const {actor,pose,world,play,animal,actors} = preview.advance(1/60);
      if (actors && i%6 === 0) for (const member of actors) {
        assert.ok(Number.isFinite(member.actor.x + member.actor.y));
        const rig = member.animal.solve(member.pose);
        for (const joint of Object.values(rig.joints)) assert.ok(Number.isFinite(joint.x + joint.y));
      }
      if (id === 'hamsterWheel') assert.notEqual(play?.phase,'pounce');
      if (pose.tongue?.extend > 0.94) touches++;
      if (pose.root.y > 13 && play?.phase === 'stunt' && Math.abs(actor.x-world.toy.x) < 1) mounts++;
      for (const value of [actor.x,actor.y,actor.yaw,pose.root.y,pose.head.yaw,world.toy.x,world.toy.y]) {
        assert.ok(Number.isFinite(value),animal.species);
      }
    }
    if (['tailHunt','rollingHamster','stickyBall'].includes(id)) assert.ok(touches > 2);
    if (['catBalance','duckBalance','hamsterWheel'].includes(id)) assert.ok(mounts >= 55);
    assert.deepEqual(preview.journal.snapshot().recent.map(event => event.id),[id]);
  });
}
