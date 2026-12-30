import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {desktopTypingPose} from '../src/desktop/typing.js';
import {MAX_PRIMS} from '../src/engine/render/gpu.js';

const dino=animals.find(a=>a.id==='dino');
test('Dinosaur bounds with alternating long strides and a trailing tail',()=>{
  const a=dino.gaitPose(0.44,1),b=dino.gaitPose(0.94,1);
  assert.ok(a.legBR.z-a.legBL.z>40);
  assert.ok(b.legBL.z-b.legBR.z>40);
  assert.ok(Math.abs(dino.solve(a).joints.coil22.x-dino.solve(b).joints.coil22.x)>28);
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
  assert.ok(rec.meshes[0].positions.every(Number.isFinite));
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
