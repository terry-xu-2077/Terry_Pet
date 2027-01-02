import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {createCareStore, careKey} from '../src/behavior/care.js';
import {aerialLeap, createBallPlay, moveAerial} from '../src/behavior/play.js';
import {createPet} from '../src/desktop/pet-instance.js';
import {profileKey, rosterKey, sessionStateKey, ballTypeKey} from '../src/desktop/profile.js';
import {createPlayground} from '../src/playground/scene.js';
import {wrapAngle} from '../src/engine/math.js';

const dt = 1 / 60;
const display = {left:0, top:0, right:1280, bottom:720, workLeft:0, workTop:0, workRight:1280, workBottom:680, scale:1};
const animalFor = id => animals.find(a => a.id === id);

function desktop(t, id, {hungry = false, slot = 0, saved, anticRandom = () => 1} = {}) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  const storage = {getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value))};
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:storage});
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  });
  const enabled = ['main','other'];
  const key = enabled[slot];
  data.set(rosterKey, JSON.stringify({enabled, pets:enabled.map(id => ({id})), size:100}));
  data.set(profileKey(key), JSON.stringify({animalId:id, username:'QA', petName:'团子'}));
  data.set(ballTypeKey, JSON.stringify({visible:false}));
  if (hungry) data.set(careKey(key), JSON.stringify({hunger:0.04, updatedAt:Date.now()}));
  if (saved) data.set(sessionStateKey(key), JSON.stringify(saved));
  const frame = {ready:true, visible:true, paused:false, displays:[display], cursor_x:200, cursor_y:200,
    typing_active:false, typing_rate:0, music_playing:false, peers:[], yarn_events:[], extra_balls:[]};
  const pet = createPet({anticRandom, scanCircle:async () => null, paintCircle:() => false, status() {}, releaseCapture() {}}, slot);
  pet.init(frame);
  const {actor} = pet;
  const point = pet.petPoint();
  assert.equal(point.pet_id,key);
  assert.equal(point.species,animalFor(id).species);
  assert.equal(point.is_duck, animalFor(id).species === '鸭');
  assert.equal(point.ball_reach, animalFor(id).ballReach);
  const step = () => pet.update(frame, dt, false);
  return {pet, frame, actor, step, storage, scale:point.scale};
}

test('Desktop throws roll after landing while slow drags, held releases and cancellations do not', t => {
  const {pet,actor,frame,step} = desktop(t,'frog',{saved:{x:520,y:380}});
  for (const gesture of ['slow','hold','cancel','quick']) {
    const {x,y} = pet.areas().grab;
    assert.equal(pet.pointerDown(x,y,1,0),true);
    frame.cursor_y = y;
    const interval = gesture === 'slow' ? 50 : 16;
    for (let i=1; i<=6; i++) {
      frame.cursor_x = x + i*25;
      pet.pointerDrag(frame.cursor_x,y,i*interval);
      step();
    }
    if (gesture === 'cancel') pet.releaseGrab();
    else pet.releaseGrab(frame.cursor_x,y,6*interval + (gesture === 'hold' ? 120 : 4));
    let rolled = false;
    for (let i=0; i<95; i++) {
      step();
      if (actor.clip === 'roll' || actor.clip === 'rollForward') {
        assert.equal(actor.lift,0);
        rolled = true;
      }
    }
    assert.equal(rolled, gesture === 'quick', gesture);
  }
});

test('Desktop dinosaur publishes a fire hit area while greeting without a yawn', t => {
  t.mock.method(Math,'random',()=>0.2);
  const {pet,frame,step,actor,scale}=desktop(t,'dino',{saved:{x:520,y:380,yaw:Math.PI/2}});
  frame.peers=[{slot:1,pet_id:'other',species:'猫',x:actor.x+100,y:actor.y,yaw:-Math.PI/2,
    available:true,scale,curiosity:0,moving:false,speed:0}];
  let activeFire;
  for (let i=0;i<145;i++) {
    step();
    const point=pet.petPoint();
    if (point.greeting_fire) {
      assert.notEqual(point.clip,'yawn');
      assert.ok(point.greeting_fire.x>point.x && point.greeting_fire.reach>0);
      activeFire ??= point.greeting_fire;
      assert.equal(point.greeting_fire.burst,activeFire.burst);
    }
  }
  assert.ok(activeFire);
  assert.equal(pet.petPoint().greeting_fire,null);
});

for (const id of ['siamese', 'duckling', 'frog', 'goldenHamster']) {
  test(id+' leaves newly covered ground, yields the mouse in transit and becomes grabbable on clear ground',t=>{
    const {pet,actor,frame,step}=desktop(t,id,{saved:{x:430,y:420,yaw:Math.PI/2,mode:'follow'}});
    const m={left:0,top:0,width:1280,height:680,cols:40,rows:20,
      cells:Array.from({length:800},(_,i)=>i%40<20?100:0)};
    frame.density={forDisplay:()=>m};
    pet.setBehaviorMode({stayInPlace:true,followMouse:false});
    for(let i=0;i<70;i++) step();
    assert.ok(Math.abs(actor.x-430)<1);
    assert.ok(pet.areas().grab);
    pet.setBehaviorMode({stayInPlace:false,followMouse:false});
    let yielded=false,arrived=false;
    for(let i=0;i<460;i++){
      step();
      if(actor.x<610 && !pet.areas().grab && !pet.areas().context) yielded=true;
      if(actor.x>675 && pet.areas().grab) {arrived=true;break;}
    }
    assert.ok(yielded);
    assert.ok(arrived,'x='+actor.x+' '+actor.clip);
  });
}

for (const id of ['siamese', 'duckling', 'frog', 'goldenHamster']) {
  test(id + ' approaches and faces the cursor before asking, then gives up without waiting for food', t => {
    const {pet, actor, frame, step, scale, storage} = desktop(t, id, {hungry:true, saved:{x:780,y:455,mode:'beg'}});
    assert.notEqual(actor.mode, 'beg');
    let start, end, moving = false;
    for (let i = 0; i < 1000; i++) {
      step();
      if (actor.speed > 10) moving = true;
      if (actor.mode === 'beg') {
        start ??= i;
        assert.equal(actor.clip, 'beg');
        const dx = frame.cursor_x - actor.x, dy = frame.cursor_y - actor.y;
        assert.ok(Math.hypot(dx, dy) <= 89 * scale);
        assert.ok(Math.abs(wrapAngle(Math.atan2(dx, dy) - actor.yaw)) < 0.2);
      } else if (start != null) {
        end = i;
        break;
      }
    }
    assert.ok(moving && start > 0);
    assert.ok(Math.abs((end - start) * dt - animalFor(id).clips.beg.duration * 2) < 0.05);
    assert.equal(actor.mode, 'follow');
    const now = Date.now();
    const other = createCareStore('other', {storage, now:() => now + 29 * 60000});
    assert.equal(other.foodRequestMuted, true);
    assert.equal(createCareStore('main', {storage, now:() => now + 31 * 60000}).foodRequestMuted, false);
    for (let i = 0; i < 240; i++) {
      step();
      assert.notEqual(pet.decision.intent, 'beg');
    }
  });
}

test('Desktop observation, escape and protection yield immediately to input', t => {
  const {pet, frame, actor, step, scale} = desktop(t, 'goldenHamster', {saved:{x:600,y:380}});
  actor.yaw = 0;
  const cat = {slot:1, pet_id:'other', species:'猫', x:actor.x, y:actor.y + 131 * scale,
    yaw:Math.PI / 2, scale, available:true, moving:true, speed:140 * scale, curiosity:1};
  frame.peers = [cat];
  step();
  assert.equal(pet.decision.intent,'observe');
  cat.yaw = Math.PI;
  step();
  assert.equal(pet.decision.intent,'retreat');
  assert.ok(pet.petPoint().protected);
  for (let i = 0; i < 42; i++) step();
  assert.ok(actor.y < 375);
  frame.typing_active = true;
  step();
  assert.equal(pet.ecology.intent,undefined);
  assert.equal(pet.ecology.lastResult.result,null);
});

test('A former pursuer playing ball does not draw the hamster back into its path', t => {
  const {pet, frame, actor, step, scale,storage} = desktop(t, 'goldenHamster', {slot:1,saved:{x:600,y:380}});
  storage.setItem(ballTypeKey,JSON.stringify({visible:true}));
  pet.onStorage({key:ballTypeKey});
  actor.yaw = 0;
  const cat = {slot:0,pet_id:'main',species:'猫',x:actor.x,y:actor.y+115*scale,yaw:Math.PI,
    scale,available:true,speed:0,pursuing:'other'};
  frame.peers = [cat];
  step();
  assert.equal(pet.ecology.round.phase,'escape');
  cat.pursuing = null;
  for(let i=0;i<55;i++) step();
  assert.equal(pet.ecology.round.cautiousOf,'main');
  frame.yarn_motion = {x:cat.x,y:cat.y,vx:0,vy:0,play:{phase:'seek',slot:0,free_play:true}};
  cat.x = actor.x;
  cat.y = actor.y + 110*scale;
  for(let i=0;i<90;i++) {
    step();
    assert.ok(pet.petPoint().protected);
    assert.equal(pet.petPoint().play_available,false);
    assert.equal(pet.petPoint().fleeing_from,null);
    assert.equal(pet.petPoint().want_yarn,false);
  }
  assert.ok(Math.hypot(actor.x-cat.x,actor.y-cat.y)>170*scale);
  pet.setBehaviorMode({stayInPlace:true});
  frame.typing_active = true;
  frame.typing_rate = 5;
  for(let i=0;i<45;i++) step();
  assert.ok(pet.typing);
});

for (const [id,dx,dy] of [['goldenHamster',165,0],['greyHamster',0,160],['silverHamster',-170,-120]]) {
  test(id+' approaches the bowl, picks one seed up and only then starts eating', t=>{
    const {pet,actor,frame,step,scale} = desktop(t,id,{saved:{x:620,y:340}});
    const bowl = frame.treat = {x:actor.x+dx,y:actor.y+dy,remaining:1};
    const before = pet.care.affinity;
    const seen = [];
    for (let i=0;i<570;i++) {
      step();
      if (seen.at(-1)!==actor.clip) seen.push(actor.clip);
      if (actor.clip==='gather') {
        assert.ok(Math.hypot(actor.x-bowl.x,actor.y-bowl.y)<27*scale);
        assert.equal(pet.eatingTreat,false);
        assert.equal(pet.care.affinity,before);
      }
      if (pet.eatingTreat) {
        assert.equal(actor.clip,'eat');
        bowl.remaining -= 1/(60*3.4);
        if (bowl.remaining<=0) break;
      }
    }
    assert.ok(seen.includes('walk') || seen.includes('run'),seen.join());
    assert.deepEqual(seen.slice(seen.indexOf('gather')),['gather','eat'],seen.join());
    assert.ok(bowl.remaining <= 0);
    assert.ok(pet.care.affinity>before);
    frame.treat=null;
    step();
    assert.equal(pet.eatingTreat,false);
    assert.notEqual(actor.clip,'eat');
  });
}

test('A removed bowl cancels pickup and direct feeding skips it even while pinned', t=>{
  const {pet,frame,actor,step}=desktop(t,'goldenHamster',{saved:{x:420,y:380}});
  actor.yaw=Math.PI/2;
  frame.treat={x:actor.x+24,y:actor.y,remaining:1};
  step();
  assert.equal(actor.clip,'gather');
  frame.treat=null;
  for(let i=0;i<75;i++) step();
  assert.equal(pet.eatingTreat,false);
  assert.notEqual(actor.clip,'eat');
  pet.setBehaviorMode({stayInPlace:true});
  frame.treat={x:actor.x+28,y:actor.y,remaining:1,fedSlot:0};
  assert.ok(pet.feed());
  const origin=[actor.x,actor.y];
  for (let i=0;i<180;i++) {
    step();
    assert.equal(actor.clip,'eat');
    assert.equal(pet.eatingTreat,true);
  }
  assert.deepEqual([actor.x,actor.y],origin);
});

test('Desktop frog sees a moving cat tail, sends a reaction and records only a full recovery', t => {
  const {pet, actor, step, frame, scale} = desktop(t,'frog',{saved:{x:520,y:380},anticRandom:() => 0});
  actor.yaw = Math.PI / 2;
  const cat = {slot:1,pet_id:'other',species:'猫',x:actor.x + 119*scale,y:actor.y + 27*scale,clip:'idle',
    yaw:Math.PI/2,scale,available:true,speed:0,curiosity:1,tip_x:actor.x + 77*scale,tip_y:actor.y - 28*scale};
  frame.peers = [cat];
  let signalled = false;
  for (let i=0;i<146;i++) {
    cat.tip_y = 380 + (-28 + 8*Math.sin(i/10))*scale;
    step();
    if (pet.petPoint().antic_target === 'other') signalled = true;
  }
  assert.ok(signalled);
  assert.equal(pet.anticsHistory.events.tailHunt.count,1);
  assert.equal(pet.petPoint().antic_target,undefined);
});

test('Desktop settings update the event multiplier without recreating a pet', t => {
  const {pet,step,frame,storage} = desktop(t,'siamese',{saved:{x:280,y:230},anticRandom:() => 0.20});
  const change = anticPercent => {
    const roster = JSON.parse(storage.getItem(rosterKey));
    storage.setItem(rosterKey,JSON.stringify({...roster,anticPercent}));
    pet.onStorage({key:rosterKey});
  };
  for (const rate of [0,10,20]) {
    change(rate);
    frame.typing_active = true;
    frame.typing_rate = 11;
    for (let i=0;i<60*16;i++) step();
    assert.equal(pet.anticsHistory.events.typingOverload?.count ?? 0,rate === 20 ? 1 : 0);
    frame.typing_active = false;
    frame.typing_rate = 0;
    for (let i=0;i<60*5;i++) step();
  }
});

test('A clicked bed interrupts pinned typing and keeps the summoned pet asleep', t => {
  const {pet,actor,frame,step}=desktop(t,'siamese',{saved:{x:270,y:320}});
  pet.setBehaviorMode({stayInPlace:true});
  frame.typing_active=true;
  frame.typing_rate=8;
  for(let i=0;i<60;i++) step();
  assert.equal(pet.typing,true);
  const cushion={id:'cushion',x:375,y:320,scale:1,requested:5};
  frame.furnishings=[cushion];
  step();
  assert.equal(pet.groupEvent?.id,'cushion');
  assert.equal(pet.typing,false);
  cushion.requested=0;
  for(let i=0;i<320;i++) step();
  assert.equal(pet.groupEvent,null);
  assert.equal(pet.bedEvent?.id,'cushion');
  assert.equal(pet.petPoint().performing,'cushion');
  assert.equal(actor.x,cushion.x);
  assert.equal(actor.y,cushion.y);
  assert.equal(pet.typing,false);
  assert.equal(pet.getBehaviorMode().stayInPlace,true);
});

for (const species of ['siamese','duckling','frog','goldenHamster']) {
  test(species + ' types in place across the desktop, pauses and resumes without walking', t => {
    const {pet,frame,step,actor} = desktop(t,species,{saved:{x:1080,y:490}});
    pet.setBehaviorMode({stayInPlace:true});
    const origin = {x:actor.x,y:actor.y};
    frame.typing_active = true;
    frame.text_input = {caret:{x:85,y:80}};
    pet.receiveForeground(frame);
    step();
    assert.equal(pet.typing,false,'wait for confirmed keystrokes');
    frame.typing_rate = 5;
    for (let i=0;i<60;i++) step();
    assert.ok(pet.typing,'a distant caret does not prevent stationary typing');
    frame.typing_active = false;
    frame.typing_rate = 0;
    for (let i=0;i<100;i++) step();
    assert.ok(pet.typing,'keep the keyboard during a short pause');
    frame.typing_active = true;
    frame.typing_rate = 4;
    frame.text_input = {caret:origin};
    pet.receiveForeground(frame);
    for (let i=0;i<40;i++) step();
    assert.ok(pet.typing);
    assert.equal(pet.areas().grab,null,'the editor still receives mouse input');
    frame.typing_active = false;
    frame.typing_rate = 0;
    for (let i=0;i<220;i++) step();
    assert.equal(pet.typing,false);
    assert.deepEqual({x:actor.x,y:actor.y},origin);
    assert.equal(pet.getBehaviorMode().stayInPlace,true);
  });

  test(species + ' overloads once during a continuous fast typing bout', t => {
    const {pet, frame, step} = desktop(t,species,{saved:{x:290,y:220},anticRandom:() => 0});
    frame.typing_active = true;
    frame.typing_rate = 11;
    for (let i=0;i<60*19;i++) step();
    assert.ok(pet.typing);
    assert.equal(pet.anticsHistory.events.typingOverload?.count,1);
    frame.typing_active = false;
    frame.typing_rate = 0;
    for (let i=0;i<220;i++) step();
    assert.equal(pet.typing,false);
  });
}

for (const interrupt of [false,true]) {
  test('Shared desktop event ' + (interrupt ? 'releases both pets on interruption' : 'is recorded by the leader once'), t => {
    const {pet,frame,storage,step,actor,scale} = desktop(t,'frog',{saved:{x:390,y:360},anticRandom:() => 0});
    storage.setItem(profileKey('other'),JSON.stringify({animalId:'duckling',username:'QA',petName:'小鸭'}));
    storage.setItem(sessionStateKey('other'),JSON.stringify({x:390+119*scale,y:360}));
    const duck = createPet({scanCircle:async () => null,paintCircle:() => false,status() {},releaseCapture() {}},1);
    duck.init(frame);
    duck.update(frame,dt,false);
    step();
    Object.assign(actor,{clip:'run',yaw:Math.PI/2,speed:135*scale});
    let saw = false;
    for (let i=0;i<154;i++) {
      frame.peers = [{slot:1,...duck.petPoint()}];
      if (interrupt && i === 50) frame.typing_active = true;
      step();
      const message = JSON.parse(JSON.stringify(pet.petPoint()));
      duck.update({...frame,peers:[{slot:0,...message}]},dt,false);
      if (message.group_event) {
        assert.equal(message.group_event.id,'frogPerch');
        assert.equal(duck.petPoint().performing,'frogPerch');
        saw = true;
      }
    }
    assert.ok(saw);
    assert.equal(pet.petPoint().performing,null);
    assert.equal(duck.petPoint().performing,null);
    assert.equal(pet.anticsHistory.events.frogPerch?.count ?? 0,interrupt ? 0 : 1);
    assert.deepEqual(duck.anticsHistory,pet.anticsHistory);
  });
}

for (const [host,guest] of [['siamese','goldenHamster'],['shiba','goldenHamster'],['frog','rabbit']]) {
  test(host+' releases a hidden guest by click without grabbing either actor',t=>{
    const {pet,actor,frame,storage,step,scale}=desktop(t,host,{saved:{x:390,y:360},anticRandom:()=>0});
    storage.setItem(profileKey('other'),JSON.stringify({animalId:guest,username:'QA',petName:'小客人'}));
    storage.setItem(sessionStateKey('other'),JSON.stringify({x:390+100*scale,y:360}));
    const friend=createPet({scanCircle:async()=>null,paintCircle:()=>false,status(){},releaseCapture(){}},1);
    friend.init(frame);
    friend.update(frame,dt,false);
    step();
    let clicked=false;
    for (let i=0;i<220;i++) {
      frame.peers=[{slot:1,...friend.petPoint()}];
      step();
      const message=JSON.parse(JSON.stringify(pet.petPoint()));
      friend.update({...frame,peers:[{slot:0,...message}]},dt,false);
      if (!clicked && message.group_event?.t>0.95) {
        assert.equal(message.group_event.id,'cheekPouch');
        assert.equal(friend.canRender(),false);
        assert.equal(friend.areas().grab,null);
        assert.equal(pet.pointerDown(actor.x,actor.y-28*scale,42),'spit');
        assert.equal(pet.grabId,null);
        clicked=true;
      }
    }
    assert.ok(clicked);
    assert.ok(friend.canRender());
    assert.equal(pet.anticsHistory.events.cheekPouch.count,1);
  });
}

test('Typing takes priority and moving away dismisses an active request', t => {
  const {pet, actor, frame, step} = desktop(t, 'siamese', {hungry:true});
  Object.assign(actor, {x:200, y:130, yaw:0});
  frame.typing_active = true;
  for (let i = 0; i < 30; i++) step();
  assert.notEqual(pet.decision.intent, 'beg');
  frame.typing_active = false;
  for (let i = 0; i < 60; i++) step();
  assert.equal(actor.clip, 'beg');
  frame.cursor_x = 1000;
  step();
  assert.equal(actor.mode, 'follow');
  assert.ok(pet.care.foodRequestMuted);
});

test('A bowl is one meal, independent of frame rate and direct drag-feeding', t => {
  for (const fps of [30, 60, 120]) {
    const store = createCareStore('meal', {storage:null});
    const start = store.affinity;
    for (let i = 0; i < 3.4 * fps; i++) store.eatFromBowl(1 / (3.4 * fps));
    assert.ok(Math.abs(store.affinity - start - 0.04) < 1e-8);
  }
  const {pet, frame, actor, step} = desktop(t, 'goldenHamster', {hungry:true});
  frame.treat = {x:actor.x + 25, y:actor.y, remaining:1, fedSlot:0};
  pet.feed(0.45);
  const affinity = pet.care.affinity;
  for (let i = 0; i < 190; i++) step();
  assert.equal(pet.care.affinity, affinity);
  assert.ok(Math.abs(pet.care.hunger - 0.49) < 0.001);
});

function extraBall(frame, actor) {
  Object.assign(actor, {x:300, y:420, yaw:Math.PI / 2});
  const ball = {id:9, x:560, y:420, vx:30, vy:0, ballType:'soccer', freshCue:true, cueId:'throw'};
  frame.extra_balls = [ball];
  return ball;
}

test('A manual hamster sprint covers ground, then releases control without looping in place', () => {
  const scene = createPlayground({random:() => 0.5});
  scene.switchAnimal(animalFor('goldenHamster'));
  scene.resize(1200, 800, 1, 80, 720);
  const {actor} = scene;
  const {x, y} = actor;
  scene.selectMode('run');
  let ran = false;
  for (let i = 0; i < 210; i++) {
    scene.advance(dt);
    if (actor.clip === 'run' && actor.speed > 230) ran = true;
  }
  assert.ok(ran && Math.hypot(actor.x - x, actor.y - y) > 220);
  assert.equal(actor.mode, 'follow');
  assert.equal(actor.speed, 0);
});

test('The shared ball coordinator declines hamster ball invitations', t => {
  const {pet} = desktop(t, 'goldenHamster', {slot:1});
  const point = {...pet.petPoint(),slot:1,x:0,y:0,yaw:0,play_available:true,want_yarn:true,keeps_yarn:true,
    running:true,ball_interest:0.98};
  const controller = createBallPlay(() => 0.5);
  const toy = {x:0,y:170,vx:0,vy:90};
  const world = {toy,pets:[point],land:(x,y)=>({x,y}),invited:'interested'};
  assert.equal(controller.advance(dt,world).job,undefined);
  assert.equal(controller.advance(dt,{...world,invited:'group'}).job,undefined);
  assert.equal(controller.advance(dt,{...world,invited:'fetch',owner:1}).job,undefined);
});

for (const id of ['goldenHamster', 'silverHamster', 'greyHamster']) {
  test(id + ' ignores fresh extra ball cues in a secondary slot', t => {
    const {pet, actor, frame, step} = desktop(t, id, {slot:1});
    extraBall(frame, actor);
    for(let i=0;i<160;i++){
      step();
      assert.equal(pet.petPoint().goal_ball,null);
      assert.equal(pet.petPoint().aerial_clear,false);
      assert.equal(pet.aerialPouncing,false);
      assert.equal(pet.consumeExtraBallHit(),null);
    }
    assert.equal(aerialLeap('仓鼠'), null);
  });
}

test('No hamster wheel stunt is started by a rolling ball', t => {
  const {pet,actor,frame,step}=desktop(t,'goldenHamster',{slot:1,anticRandom:()=>0});
  extraBall(frame,actor);
  for(let i=0;i<240;i++){
    step();
    assert.equal(pet.consumeExtraBallHit(),null);
    assert.equal(pet.stuntBallId,null);
  }
  assert.equal(pet.anticsHistory.events.hamsterWheel?.count??0,0);
});

test('An extra ball moved out of reach during the windup cannot be struck', t => {
  const {pet, actor, frame, step} = desktop(t, 'siamese');
  const ball = extraBall(frame, actor);
  ball.x = actor.x + 35;
  for (let i = 0; i < 30; i++) {
    if (i === 8) ball.x += 250;
    step();
    assert.equal(pet.consumeExtraBallHit(), null);
  }
});

test('Frog tongue contact on an extra ball uses the full leap clock', t => {
  const {pet, actor, frame, step} = desktop(t, 'frog');
  extraBall(frame, actor);
  let takeoff, hit;
  for (let i = 0; i < 160; i++) {
    step();
    if (pet.aerialPouncing) takeoff ??= i;
    if (pet.consumeExtraBallHit()) { hit = i; break; }
  }
  assert.ok(Math.abs((hit - takeoff) * dt - aerialLeap('青蛙').impact) <= dt);
  assert.equal(animalFor('frog').sample('pounce', aerialLeap('青蛙').impact / animalFor('frog').clips.pounce.duration).tongue.extend, 1);
});

test('A landed duck is still ineligible for aerial ball play', () => {
  const pet={slot:0,species:'鸭',x:0,y:0,yaw:Math.PI/2,scale:1,play_available:true,want_yarn:true,
    keeps_yarn:true,is_duck:true,aerial_clear:true,running:true,ball_interest:.9};
  const toy={x:165,y:0,vx:0,vy:0};
  const controller=createBallPlay(()=>.5);
  assert.equal(aerialLeap(pet.species),null);
  assert.equal(controller.advance(dt,{toy,pets:[pet],land:(x,y)=>({x,y}),invited:'interested'}).job,undefined);
});

for (const id of ['duckling', 'frog', 'goldenHamster']) {
  test(id + ' can follow again when petting ends', () => {
    const scene = createPlayground({random:() => 0.5});
    scene.switchAnimal(animalFor(id));
    scene.resize(1100, 720, 1, 90, 650);
    const {actor, world} = scene;
    Object.assign(world.rawCursor, {x:actor.x, y:actor.y - 26, speed:100});
    for (let i = 0; i < 25; i++) scene.advance(dt);
    assert.equal(actor.mode, 'sit');
    Object.assign(world.rawCursor, {x:900, speed:0});
    for (let i = 0; i < 40; i++) scene.advance(dt);
    assert.equal(actor.mode, 'follow');
    const x = actor.x;
    scene.move(900, actor.y, 1600, 1);
    for (let i = 0; i < 55; i++) scene.advance(dt);
    assert.ok(actor.x > x + 20);
  });
}

test('Four desktop species share snapshots, respect pause and release all social motion while typing', t => {
  let seed = 82;
  t.mock.method(Math,'random',() => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296));
  const {pet,frame,storage} = desktop(t,'siamese',{saved:{x:360,y:380}});
  const enabled = ['main','duck','frog','hamster'];
  storage.setItem(rosterKey,JSON.stringify({enabled,pets:enabled.map(id => ({id})),size:100}));
  const pets = [pet];
  for (const [slot,animalId,x,y] of [[1,'duckling',192,345],[2,'frog',775,421],[3,'goldenHamster',560,392]]) {
    storage.setItem(profileKey(enabled[slot]),JSON.stringify({animalId,username:'QA',petName:animalId}));
    storage.setItem(sessionStateKey(enabled[slot]),JSON.stringify({x,y}));
    const other = createPet({scanCircle:async () => null,paintCircle:() => false,status() {},releaseCapture() {}},slot);
    other.init(frame);
    pets.push(other);
  }
  const starts = new Map();
  let sawEncounter = false;
  for (let i=0; i<2400; i++) {
    const points = pets.map(p => ({...p.petPoint(),slot:p.slot}));
    frame.paused = i >= 720 && i < 780;
    frame.typing_active = i >= 1080 && i < 1590;
    frame.typing_rate = frame.typing_active ? 4 : 0;
    for (const p of pets) {
      const before = [p.actor.x,p.actor.y,p.actor.clipTime];
      p.update({...frame,peers:points.filter(o => o.slot !== p.slot)},dt,false);
      const {intent} = p.ecology;
      sawEncounter ||= Boolean(intent);
      if (frame.paused) assert.deepEqual([p.actor.x,p.actor.y,p.actor.clipTime],before);
      if (frame.typing_active) assert.equal(intent,undefined);
      if (intent && starts.get(p.slot)?.intent === intent) {
        assert.ok(i - starts.get(p.slot).index < 435,'Interaction must finish despite a one second pause');
      } else starts.set(p.slot,{intent,index:i});
      assert.ok(Number.isFinite(p.actor.x + p.actor.y + p.actor.yaw));
      if (p.slot === 3) assert.notEqual(p.actor.clip,'pounce');
    }
  }
  assert.ok(sawEncounter);
});
