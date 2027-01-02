import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {desktopTypingPose} from '../src/desktop/typing.js';
import {MAX_PRIMS} from '../src/engine/render/gpu.js';
import {invAxes,len3,sub3} from '../src/engine/math.js';
import {createPlayground} from '../src/playground/scene.js';

const dino=animals.find(a=>a.id==='dino');

test('Dinosaur rolls once per greeting and breathes fire below the 50% threshold',()=>{
  for(const method of ['selectMode','playAction']) {
    for(const chance of [0.499,0.5]) {
      let randomCalls=0;
      const scene=createPlayground();
      scene.resize(800,600,1);
      const behavior=dino.createBehavior(dino,scene.world,()=>{
        randomCalls++;
        return chance;
      });
      const before=randomCalls;
      behavior[method](dino.call);
      assert.equal(randomCalls,before+1);
      let breathedFire=false;
      for(let frame=0;frame<100;frame++) {
        behavior.update(1/60);
        breathedFire ||= behavior.evaluate(1/60).fx.jet>0;
      }
      assert.equal(breathedFire,chance<0.5);
    }
  }
});

test('A dinosaur greeting with fire singes a nearby pet in the fire path after the flame reaches it',()=>{
  const entries=[dino,animals.find(a=>a.id==='siamese'),animals.find(a=>a.id==='goldenHamster')];
  const positions=[[420,380,Math.PI/2],[510,380,-Math.PI/2],[327,380,Math.PI/2]];
  const scenes=entries.map((entry,i)=>{
    const scene=createPlayground({autonomous:true,observerId:entry.id,random:()=>0.2});
    scene.switchAnimal(entry);
    scene.resize(1000,800,1,80,700);
    scene.setPersonality({...entry.personality,curiosity:i===0?1:0.1});
    scene.selectMode('follow');
    const [x,y,yaw]=positions[i];
    Object.assign(scene.actor,{x,y,yaw});
    return scene;
  });
  let sawFire=false;
  for(let frame=0;frame<200;frame++) {
    const peers=scenes.map((scene,slot)=>scene.peerSnapshot(slot));
    peers[2].available=false;
    sawFire ||= Boolean(peers[0].greeting_fire);
    scenes.forEach((scene,slot)=>scene.advance(1/60,{slot,companions:peers.filter(p=>p.slot!==slot),
      socializing:slot!==2,allowBallPlay:false}));
    if (!sawFire) assert.ok(!scenes[1].pose.fx.soot);
  }
  assert.ok(sawFire);
  assert.equal(scenes[1].pose.fx.soot,1);
  assert.ok(!scenes[2].pose.fx.soot);
});

test('Dinosaur gets one fire roll after five continuous seconds in the running gait',()=>{
  for(const chance of [0.499,0.5]) {
    const {world}=createPlayground();
    const destination={x:0,y:9000};
    Object.assign(world,{width:10000,height:10000,topY:0,bottomY:10000,
      bounds:(x,y)=>({x,y}),pointer:destination,directMove:true,suppressBallDodge:true});
    let rolls=0;
    const behavior=dino.createBehavior(dino,world,()=>{
      rolls++;
      return chance;
    });
    const {actor}=behavior;
    const step=()=>{
      world.simTime+=1/60;
      behavior.update(1/60);
      return behavior.evaluate(1/60);
    };
    while(actor.clip!=='run' && world.simTime<1) step();
    assert.equal(actor.clip,'run');
    const before=rolls;
    for(let frame=0;frame<299;frame++) {
      assert.ok(!step().fx.jet);
      assert.equal(rolls,before);
    }
    step();
    assert.equal(rolls,before+1);
    const phase=actor.gaitPhase;
    assert.equal(step().fx.jet>0,chance<0.5);
    assert.equal(actor.clip,'run');
    assert.notEqual(actor.gaitPhase,phase);
    for(let frame=0;frame<310;frame++) step();
    assert.equal(rolls,before+1);
    assert.equal(actor.runFireTime,null);

    world.pointer=null;
    for(let frame=0;frame<60;frame++) step();
    assert.notEqual(actor.clip,'run');
    world.pointer=destination;
    for(let frame=0;frame<240;frame++) assert.ok(!step().fx.jet);
    assert.equal(rolls,before+1);
    for(let frame=0;frame<90;frame++) step();
    assert.equal(rolls,before+2);
  }
});

test('Dinosaur bounds with alternating long strides and a trailing tail',()=>{
  const a=dino.gaitPose(0.44,1),b=dino.gaitPose(0.94,1);
  assert.ok(a.legBR.z-a.legBL.z>40);
  assert.ok(b.legBL.z-b.legBR.z>40);
  assert.equal(dino.skeleton.bones.filter(b=>b.id.startsWith('tail')).length,
    animals.find(a=>a.id==='siamese').skeleton.bones.filter(b=>b.id.startsWith('tail')).length);
  assert.ok(Math.abs(dino.solve(a).joints.tail6.x-dino.solve(b).joints.tail6.x)>28);
  assert.ok(dino.pace.run<300);
});

test('Dinosaur kicks at impact and leads close strikes with its head',()=>{
  const kick=dino.sample('pounce',0.73);
  assert.ok(kick.legBL.z-kick.legBR.z>40);
  assert.equal(kick.legBR.y,0);
  for(const clip of ['pawLeft','pawRight','pawBoth']) {
    const hit=dino.sample(clip,0.42);
    assert.ok(hit.head.z>dino.sample(clip,0).head.z+15);
    assert.ok(hit.head.pitch>0.3);
  }
});

test('Lap typing alternates paws and stays within the renderer budget',()=>{
  const left=desktopTypingPose(dino,0,0.42),right=desktopTypingPose(dino,0,1.42);
  assert.equal(left.fx.lap,1);
  assert.ok(left.legFL.y>right.legFL.y && left.legFR.y<right.legFR.y);
  assert.deepEqual(left.legBL,dino.sample('sit',0).legBL);
  left.mouth.open=1;
  const rec={gpu:true,prims:new Float32Array(MAX_PRIMS*12),count:0};
  dino.createSkin().build(rec,dino.solve(left));
  assert.ok(rec.count<MAX_PRIMS);
  assert.ok(rec.meshes.every(mesh=>mesh.positions.every(Number.isFinite)));
});

test('Dinosaur has a fixed rounded skull and a separately hinged jaw',()=>{
  const skin=dino.createSkin();
  for(const yaw of [0,Math.PI/4,Math.PI/2]) {
    const build=open=>{
      const p=dino.sample('idle',0,yaw);
      p.mouth.open=open;
      const rig=dino.solve(p);
      const rec={gpu:true,prims:new Float32Array(MAX_PRIMS*12),count:0};
      skin.build(rec,rig);
      const local=(buffer,i)=>invAxes(rig.faceAxes,sub3({
        x:buffer[i],y:buffer[i+1],z:buffer[i+2]
      },rig.head));
      const skull=rec.meshes.find(mesh=>mesh.part===60 && mesh.positions.length>5000).positions;
      const chin=rec.meshes.filter(mesh=>mesh.part===62).at(-1).positions;
      const teeth=[];
      let eye;
      for(let i=0;i<rec.count*12;i+=12) {
        const part=rec.prims[i+10];
        if(part===67) eye=local(rec.prims,i);
        if(part===65) {
          const p=local(rec.prims,i);
          if(p.z>20 && p.y<0) teeth.push(p);
        }
      }
      return {rig,skull,chin,teeth,eye,local,mouth:invAxes(rig.faceAxes,sub3(rig.mouthOrigin,rig.head))};
    };
    const closed=build(0),half=build(0.5),open=build(1);
    assert.deepEqual(open.skull,closed.skull);
    assert.deepEqual(open.rig.joints.jaw,closed.rig.joints.jaw);
    assert.ok(closed.mouth.y>half.mouth.y && half.mouth.y>open.mouth.y);
    assert.ok(open.mouth.y<closed.mouth.y-4 && open.mouth.z<closed.mouth.z);
    const distance=frame=>len3(sub3(frame.local(frame.chin,0),frame.local(frame.chin,3000)));
    assert.ok(Math.abs(distance(open)-distance(closed))<0.001);
    assert.equal(closed.teeth.length,0);
    assert.equal(open.teeth.length,6);
    assert.equal(open.teeth.filter(p=>p.z>30).length,4);
    const sideTeeth=open.teeth.filter(p=>p.z<30);
    assert.ok(sideTeeth[0].x<-17 && sideTeeth[1].x>17);
    assert.ok(open.rig.pupilPlanes.every(Number.isFinite));
    const muzzle=closed.local(closed.skull,closed.skull.length-3).z;
    const rear=closed.local(closed.skull,0).z;
    // The neutral head occupies just over half the standing height.
    const heights=[];
    for(const mesh of [closed.skull,closed.chin]) {
      for(let i=0;i<mesh.length;i+=3) {
        const point={x:mesh[i],y:mesh[i+1],z:mesh[i+2]};
        heights.push(invAxes(closed.rig.bodyAxes,sub3(point,closed.rig.legs.legBL.floor)).y);
      }
    }
    const crown=Math.max(...heights);
    const heightRatio=(crown-Math.min(...heights))/crown;
    assert.ok(heightRatio>0.54 && heightRatio<0.63,String(heightRatio));
    const eyeFromNose=(muzzle-closed.eye.z)/(muzzle-rear);
    assert.ok(eyeFromNose>0.58 && eyeFromNose<0.66);
  }
});

test('Dinosaur keeps three evenly spaced round toe tips attached to each foot',()=>{
  const skin=dino.createSkin();
  for (const [clip,q] of [['idle',0],['walk',0.2],['pounce',0.73]]) {
    const rig=dino.solve(dino.sample(clip,q,Math.PI/4));
    const rec={gpu:true,prims:new Float32Array(MAX_PRIMS*12),count:0};
    skin.build(rec,rig);
    const white=[];
    for(let i=0;i<rec.count*12;i+=12) if(rec.prims[i+10]===65) {
      white.push({x:rec.prims[i],y:rec.prims[i+1],z:rec.prims[i+2]});
    }
    for (const name of ['legBL','legBR']) {
      const leg=rig.legs[name];
      const toes=white.map(point=>invAxes(rig.pawAxes[leg.idx],sub3(point,leg.paw)))
        .filter(p=>Math.abs(p.x)<6 && p.z>9 && p.z<13 && p.y<0 && p.y>-1.3)
        .sort((a,b)=>a.x-b.x);
      assert.equal(toes.length,3);
      assert.ok(Math.abs(toes[1].x)<0.01);
      assert.ok(toes[0].x<-4.5 && toes[2].x>4.5);
    }
  }
});

test('Dinosaur walks with overlapping support and runs with a flight phase',()=>{
  for(const run of [0,1]) {
    let flight=false, overlap=false;
    for(let i=0;i<100;i++) {
      const p=dino.gaitPose(i/100,run);
      const rig=dino.solve(p);
      flight ||= p.legBL.y>0 && p.legBR.y>0;
      overlap ||= p.legBL.y===0 && p.legBR.y===0;
      for(const name of ['legBL','legBR']) {
        const {ankle,knee,paw,foot}=rig.legs[name];
        const project=(a,b,axis)=>(a.x-b.x)*axis.x+(a.y-b.y)*axis.y+(a.z-b.z)*axis.z;
        assert.equal(rig.joints[name+'Ankle'],ankle);
        assert.ok(project(ankle,paw,rig.bodyAxes.up)>0);
        assert.ok(project(paw,ankle,rig.bodyAxes.nose)>0);
        assert.ok(project(foot,paw,rig.bodyAxes.nose)>0);
        if(!p[name].y) assert.ok(Math.abs(project(foot,paw,rig.bodyAxes.up))<1e-6);
        if(!i && name==='legBR' && !run) assert.ok(project(knee,ankle,rig.bodyAxes.nose)>0);
      }
    }
    assert.equal(flight,Boolean(run));
    assert.equal(overlap,!run);
  }
});

test('Dinosaur arms reach the shared keyboard without becoming ground contacts',()=>{
  const contacts=dino.skeleton.bones.filter(b=>b.contact).map(b=>b.contact);
  assert.deepEqual(contacts.sort(),['legBL','legBR']);
  const rig=dino.solve(desktopTypingPose(dino,0,0.42));
  const {armLHand,armRHand}=rig.joints;
  assert.ok(armLHand.y>armRHand.y);
  assert.ok(Math.abs(armLHand.x-8.375)<0.01);
  assert.ok(Math.abs(armRHand.x+8.375)<0.01);
  assert.equal(dino.skeleton.bones.find(b=>b.id==='armLHand').parent,'armLElbow');
});
