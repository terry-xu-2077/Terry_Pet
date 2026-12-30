import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {desktopTypingPose} from '../src/desktop/typing.js';
import {MAX_PRIMS} from '../src/engine/render/gpu.js';
import {invAxes,sub3} from '../src/engine/math.js';

const dino=animals.find(a=>a.id==='dino');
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

test('Dinosaur lips share a scalloped edge and open smoothly into the jaw',()=>{
  const skin=dino.createSkin();
  for(const yaw of [0,Math.PI/4,Math.PI/2]) {
    const build=open=>{
      const p=dino.sample('idle',0,yaw);
      p.mouth.open=open;
      const rig=dino.solve(p);
      const rec={gpu:true,prims:new Float32Array(MAX_PRIMS*12),count:0};
      skin.build(rec,rig);
      const {positions}=rec.meshes.find(mesh=>mesh.part===63);
      const local=(buffer,i)=>invAxes(rig.faceAxes,sub3({
        x:buffer[i],y:buffer[i+1],z:buffer[i+2]
      },rig.head));
      const rowSize=positions.length/5;
      const columns=rowSize/3-1;
      const upper=column=>local(positions,3*column).y;
      const gap=column=>upper(column)-local(positions,4*rowSize+3*column).y;
      const feature=part=>{
        for(let i=0;i<rec.count*12;i+=12) if(rec.prims[i+10]===part) return local(rec.prims,i);
      };
      return {gap,upper,columns,eye:feature(67),nostril:feature(63),
        mouth:invAxes(rig.faceAxes,sub3(rig.mouthOrigin,rig.head))};
    };
    const closed=build(0),half=build(0.5),open=build(1);
    const front=closed.columns/2,corner=Math.round(closed.columns*0.81);
    let peaks=0;
    for(let i=front+1;i<corner;i++) {
      if(closed.upper(i)>closed.upper(i-1) && closed.upper(i)>closed.upper(i+1)) peaks++;
    }
    assert.ok(peaks>=3);
    assert.ok(closed.gap(front)>0.8 && closed.gap(front)<1.6);
    assert.ok(Math.abs(closed.gap(corner))<0.15);
    assert.ok(Math.abs(open.gap(corner))<0.15);
    assert.ok(Math.abs(half.gap(front)-(closed.gap(front)+open.gap(front))/2)<0.001);
    assert.ok(open.mouth.y<closed.mouth.y-4 && open.mouth.z<closed.mouth.z);
    assert.ok(Math.abs(closed.eye.y-closed.nostril.y)<5);
    assert.ok(Math.min(closed.eye.y,closed.nostril.y)>closed.mouth.y+4);
    assert.ok(closed.nostril.z>closed.eye.z+4 && closed.mouth.z>closed.nostril.z);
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
