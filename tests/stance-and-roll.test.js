import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {CAM_AXES,dot3,sub3,len3,wrapAngle,TAU} from '../src/engine/math.js';
import {lowestPoint} from '../src/engine/render/surface.js';
import {moveAerial} from '../src/behavior/play.js';
import {createPlayground} from '../src/playground/scene.js';
import {createYarnPoseLayer,pounceLeap} from '../src/toys/yarn-play.js';
import {pouncePhase} from '../src/toys/ball.js';

const mammals=animals.filter(a=>['犬','小羊','兔子','浣熊'].includes(a.species));
const dino=animals.find(a=>a.id==='dino');

test('All pets tuck and complete one sagittal turn in the requested direction',()=>{
  for(const a of animals)for(const [key,sign] of [['roll',1],['rollForward',-1]]){
    assert.ok(a.actions.some(action=>action[0]===key),a.id);
    let turn=0,previous=0;
    for(let i=0;i<=80;i++){
      const p=a.sample(key,i/80,.8);
      turn+=wrapAngle(p.root.pitch-previous);previous=p.root.pitch;
      assert.ok(Math.abs(p.root.roll)<.001 && Math.abs(p.root.yaw-.8)<.001,a.id);
    }
    assert.ok(Math.abs(turn-sign*TAU)<.001,a.id);
    const skin=a.createSkin?.();
    if(a.gaitPose||a.species==='鸭'){
      for(const q of [.22,.35,.5,.62,.77]){
        const rig=a.solve(a.sample(key,q,.72));
        assert.ok(Math.abs(lowestPoint(skin,rig))<.01,a.id+'/'+key+'/'+q);
        assert.ok(len3(sub3(rig.joints.head,rig.joints.chest??rig.joints.body))<24,a.id);
      }
    }
  }
});

test('Live rolls follow the heading with no lateral slide and return to idle',()=>{
  for(const a of animals)for(const [key,sign] of [['roll',-1],['rollForward',1]]){
    const {world}=createPlayground();
    Object.assign(world,{width:2000,height:2000,topY:0,bottomY:2000,scale:1,
      pointer:null,bounds:(x,y)=>({x,y}),suppressBallDodge:true});
    const brain=a.createBehavior(a,world,()=>.5);
    const yaw=.83;
    Object.assign(brain.actor,{x:1000,y:1000,yaw});
    brain.selectMode(key);
    for(let i=0;i<85;i++){world.simTime+=1/60;brain.update(1/60);}
    const x=brain.actor.x-1000,y=brain.actor.y-1000;
    assert.ok(sign*(x*Math.sin(yaw)+y*Math.cos(yaw))>65,a.id+'/'+key);
    assert.ok(Math.abs(x*Math.cos(yaw)-y*Math.sin(yaw))<.01,a.id);
    assert.equal(brain.actor.clip,'idle',a.id);
  }
});

test('A rapid 150-pixel drag makes every pet roll on landing in the throw direction', () => {
  const step = 1/60;
  for (const animal of animals) {
    const scene = createPlayground({autonomous:true, random:() => 0.5});
    scene.switchAnimal(animal);
    scene.resize(1400, 850, 1, 120, 730);
    const {world,actor} = scene;
    Object.assign(actor,{x:500,y:460,yaw:-Math.PI/2});
    Object.assign(world.toy,{x:1200,y:680});
    const grab = {x:actor.x,y:actor.y - 33};
    assert.ok(scene.press(grab.x, grab.y, 0, 1), animal.id);
    for (let i=1; i<=6; i++) {
      scene.move(grab.x + i*25, grab.y, i*16, 1);
      scene.advance(step);
    }
    scene.release(100, 1);
    assert.ok(actor.lift > 0, animal.id);
    let landing;
    let rollFrames = 0, rollDuration;
    for (let i=0; i<100; i++) {
      scene.advance(step);
      if (actor.clip === 'roll' || actor.clip === 'rollForward') {
        assert.equal(actor.lift, 0, animal.id);
        landing ??= {x:actor.x,y:actor.y};
        rollDuration ??= animal.clips[actor.clip].duration;
        rollFrames++;
      }
      if (landing && !actor.throwRoll) break;
    }
    assert.ok(landing, animal.id);
    assert.ok(Math.abs(rollFrames * step - rollDuration / 2) <= step, animal.id);
    assert.ok(actor.x > landing.x + 65 && Math.abs(actor.y - landing.y) < 0.01, animal.id);
    assert.equal(actor.clip, 'idle', animal.id);
    assert.equal(actor.throwRoll, null, animal.id);
  }
});

test('Mammals support the torso above the knees in stance and throughout gait changes',()=>{
  for(const a of mammals){
    const skin=a.createSkin();
    for(const speed of [0,.3,.55,.8,1]){
      let prev;
      for(let i=0;i<=160;i++){
        const p=a.gaitPose(i/160,speed),r=a.solve(p);
        for(const name of a.feet){
          const {hip,knee,ankle,paw,floor}=r.legs[name];
          if(prev)assert.ok(len3(sub3(knee,prev.legs[name].knee))<3.4,a.id+'/'+name);
          if(p[name].y>0)continue;
          assert.ok(dot3(sub3(knee,floor),CAM_AXES.up)>9,a.id+'/'+name);
          assert.ok(dot3(sub3(hip,floor),CAM_AXES.up)>14,a.id+'/'+name);
          assert.ok(Math.abs(dot3(sub3(paw,floor),r.bodyAxes.nose))<1e-5,a.id);
          if(name.startsWith('legB')) assert.ok(dot3(sub3(ankle,paw),r.bodyAxes.up)>0,a.id);
        }
        if(i%8===0 && a.feet.some(name=>p[name].y===0)){
          assert.ok(Math.abs(lowestPoint(skin,r))<.35,a.id);
        }
        prev=r;
      }
    }
    for(const key of ['walk','run']){
      const clip=a.clips[key];
      assert.ok(Math.abs(a.pace[key]*clip.duration-a.bodyScale*clip.stride)<.001,a.id);
      assert.ok(clip.duration>.3,a.id);
    }
  }
});

test('Dinosaur chooses the unloaded hind leg and keeps its opposite foot braced through contact',()=>{
  for(const [phase,side,other] of [[.2,'R','L'],[.7,'L','R']]){
    const leg='legB'+side,support='legB'+other;
    const {world}=createPlayground(),brain=dino.createBehavior(dino,world,()=>.5);
    Object.assign(brain.actor,{clip:'run',gaitPhase:phase,gaitMix:1});
    brain.playAction('pounce');
    const layer=createYarnPoseLayer();
    const live=q=>{
      Object.assign(brain.actor,{clipTime:q*dino.clips.pounce.duration,blend:1,gaitPhase:1-phase});
      return brain.evaluate(0);
    };
    const overlay=q=>layer(dino,dino.sample('idle',q),.2,{gaitPhase:q<.5?phase:1-phase},1,
      {phase:'pounce',elapsed:q*pounceLeap.duration},null,null);
    for(const sample of [live,overlay,q=>dino.sample(side==='L'?'pounce':'kickRight',q)]){
      sample(.1);
      const wind=sample(dino.kickPlant),firstSwing=sample(dino.kickPlant+.015);
      const mid=sample(.65),hit=sample(pouncePhase),end=sample(1);
      const backswing=wind[support].z-wind[leg].z;
      assert.ok(backswing>8 && backswing<20 && wind[leg].y>0);
      assert.ok(firstSwing[leg].z>wind[leg].z+1);
      assert.ok(wind[leg].z<mid[leg].z && mid[leg].z<hit[leg].z);
      assert.ok(hit[leg].z>hit[support].z+40);
      assert.equal(Math.sign(hit.fx.kick),side==='L'?1:-1);
      assert.equal(end[leg].y,0);
      const rig=dino.solve(hit);
      for(const p of [wind,mid,hit]){
        assert.equal(p[support].y,0);
        assert.ok(len3(sub3(dino.solve(p).legs[support].foot,rig.legs[support].foot))<1e-6);
      }
      assert.ok(dot3(sub3(rig.legs[leg].foot,rig.legs[leg].paw),CAM_AXES.up)>6);
    }
  }
});

test('The approaching dinosaur stops translating before its planted kick',()=>{
  const actor={x:0,y:0,yaw:0,speed:120};
  const toy={x:10,y:200,vx:8,vy:0};
  const step=q=>moveAerial(dino,{elapsed:q*pounceLeap.duration},actor,toy,1,1/60,(x,y)=>({x,y}));
  const plantFrame=Math.round(dino.kickPlant*100);
  for(let i=0;i<=plantFrame;i++)step(i/100);
  assert.ok(actor.y>100);
  const brace={...actor};
  for(let i=plantFrame+1;i<=75;i++){
    toy.x+=.5;
    step(i/100);
    assert.deepEqual(actor,brace);
  }
});
