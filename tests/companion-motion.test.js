import {desktopTypingPose} from '../src/desktop/typing.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {animals} from '../src/animals/catalog.js';
import {duckSkeleton} from '../src/animals/duckling/index.js';
import {CLIPS} from '../src/animals/cat/clips.js';
import {readOutfit} from '../src/accessories/catalog.js';
import {createDecoration} from '../src/accessories/render.js';
import {camouflage} from '../src/desktop/camouflage.js';
import {createDensitySampler} from '../src/desktop/desktop-density.js';
import {createPlayground} from '../src/playground/scene.js';
import {PART_PATTERN} from '../src/animals/cat/parts.js';
import {PUPIL} from '../src/engine/render/matte-eye.js';
import {dot3,invAxes,len3,sub3} from '../src/engine/math.js';
import {MAX_PRIMS} from '../src/engine/render/gpu.js';
import {clearSurface,getSurface} from '../src/engine/render/surface.js';

const byId=id=>animals.find(a=>a.id===id);
const companions=animals.filter(a=>a.gaitPose);

test('Dogs keep their tongues in at rest and ease in and out of post-run panting',()=>{
  for(const animal of companions.filter(a=>a.species==='犬')) {
    const skin=animal.createSkin();
    const rec={gpu:true,prims:new Float32Array(MAX_PRIMS*12),count:0};
    const hasTongue=pose=>{
      rec.count=0;
      skin.build(rec,animal.solve(pose));
      return rec.prims.subarray(0,rec.count*12).some((value,i)=>i%12===10 && value===64);
    };
    for(const clip of ['idle','walk','sit','sleep','greet']) {
      assert.equal(hasTongue(animal.sample(clip,0.42)),false,animal.id+'/'+clip);
    }
    for(const clip of ['idle','sit']) {
      for(let frame=0;frame<animal.clips[clip].frames;frame++) {
        assert.equal(animal.sample(clip,frame/animal.clips[clip].frames).mouth.open,0,animal.id+'/'+clip);
      }
    }
    const {world}=createPlayground();
    Object.assign(world,{width:4000,height:4000,topY:0,bottomY:4000,
      bounds:(x,y)=>({x,y}),pointer:{x:0,y:3500},directMove:true,suppressBallDodge:true});
    const behavior=animal.createBehavior(animal,world,()=>0.5);
    const step=()=>{
      world.simTime+=1/60;
      behavior.update(1/60);
      return behavior.evaluate(1/60);
    };
    for(let frame=0;frame<120;frame++) assert.equal(step().mouth.tongue,0,animal.id);
    assert.equal(behavior.actor.clip,'run',animal.id);
    world.pointer=null;
    let previous=0, visible=false;
    for(let frame=0;frame<240;frame++) {
      const pose=step();
      assert.ok(Math.abs(pose.mouth.tongue-previous)<0.12,animal.id);
      previous=pose.mouth.tongue;
      if(!visible && previous>0.6) visible=hasTongue(pose);
    }
    assert.ok(visible,animal.id);
    assert.equal(previous,0,animal.id);
    assert.equal(behavior.evaluate(0).mouth.open,0,animal.id);
  }
});

test('Companion previews and live players stay independent of cat actions',()=>{
  const catActions=new Set(Object.values(CLIPS).map(c=>c.pose));
  for(const a of companions) {
    for(const key of ['meow','purr360','knead','wash']) assert.ok(!a.clips[key],a.id);
    for(const c of Object.values(a.clips)) assert.ok(!catActions.has(c.pose),a.id);
    const scene=createPlayground({random:()=>0.45});
    scene.resize(1060,630,1,90,580);
    scene.switchAnimal(a);
    for(const [key,speed] of [['walk',0],['run',1]]) {
      assert.deepEqual(a.sample(key,0.41),a.gaitPose(0.41,speed));
    }
    const brain=a.createBehavior(a,scene.world,()=>0.45);
    for(const key of ['walk','run','pet','sleep','groom','greet','eat']) {
      brain.playAction(key);
      Object.assign(brain.actor,{blend:1,clipTime:a.clips[key].duration*0.37,gaitPhase:0.37,gaitMix:key==='run'?1:0});
      const live=brain.evaluate(0);
      const expected=a.sample(key,0.37);
      for(const name of ['legFL','legBL','head','chest']) for(const k in expected[name]) {
        assert.ok(Math.abs(live[name][k]-expected[name][k])<0.00001,[a.id,key,name,k].join('/'));
      }
    }
  }
});

test('Chick and cockatiel have independent hock joints, steps and toe layouts',()=>{
  for(const id of ['chick','cockatiel']) {
    const a=byId(id);
    assert.notEqual(a.skeleton.constrain,duckSkeleton.constrain);
    for(const side of ['left','right']) assert.equal(a.skeleton.bones.find(b=>b.id===side+'Foot').parent,side+'Hock');
    const skin=a.createSkin(),rec={gpu:true,prims:new Float32Array(MAX_PRIMS*12)};
    rec.count=0;
    skin.build(rec,a.solve(a.sample('idle',0)));
    // For each foot the farthest three pads must be distinct in front view.
    const points=[];
    for(let i=0;i<12*rec.count;i+=12) {
      if(rec.prims[i+10]===6) points.push({x:rec.prims[i],y:rec.prims[i+1],z:rec.prims[i+2]});
    }
    for(const sign of [-1,1]) {
      const rig=a.solve(a.sample('idle',0));
      const foot=rig.joints[(sign>0?'left':'right')+'Foot'];
      const pads=points.filter(pt=>pt.x*sign>0).map(pt=>invAxes(rig.axes.root,sub3(pt,foot)));
      assert.ok(pads.filter(pt=>pt.z>6).length>=(id==='chick'?3:2),id);
      assert.ok(pads.filter(pt=>pt.z<-5).length>=(id==='chick'?0:2),id);
      if(id==='chick') assert.equal(pads.filter(pt=>pt.y<6 && pt.z<-5).length,0);
    }
    for(const q of [0.3,0.8]) {
      const rig=a.solve(a.sample('walk',q,1.23));
      assert.ok((rig.channels.leftFoot.y>0)!==(rig.channels.rightFoot.y>0));
      rec.count=0;skin.build(rec,rig);
      const parts=Array.from({length:rec.count},(_,i)=>rec.prims[i*12+10]);
      assert.ok(parts.filter(p=>p===6).length>=2);
      assert.ok(parts.includes(3)&&parts.includes(8));
    }
  }
});

function recordedParts(id,yaw) {
  const animal=byId(id),pose=animal.sample('idle',0.12,yaw);
  pose.fx.soot=0.8;
  const rig=animal.solve(pose);
  const rec={gpu:true,prims:new Float32Array(MAX_PRIMS*12),count:0};
  animal.createSkin().build(rec,rig);
  const parts=Array.from({length:rec.count},(_,i)=>{
    const n=i*12, data=rec.prims;
    return {part:data[n+10],center:{x:data[n],y:data[n+1],z:data[n+2]}};
  });
  return {rig,parts};
}

test('Crab pupils sit on white stalk eyes and snail eyes stay on the face below the feelers',()=>{
  for(const id of ['crab','snail']) for(const yaw of [-1.2,0,1.2]) {
    const {rig,parts}=recordedParts(id,yaw);
    const eyes=parts.filter(p=>p.part===PUPIL);
    assert.equal(eyes.length,2);
    for(const {center} of eyes) {
      const pos=invAxes(rig.faceAxes,sub3(center,rig.head));
      const sign=Math.sign(pos.x),side=sign>0?'L':'R';
      assert.ok(Math.hypot(...Object.values(sub3(center,rig.sootEyes[sign])))<0.001);
      if(id==='crab') {
        assert.ok(pos.y/rig.headSize>28 && pos.y/rig.headSize<33);
        const socket=rig.joints['eye'+side];
        assert.ok(parts.some(p=>{
          if(p.part!==65) return false;
          const offset=invAxes(rig.faceAxes,sub3(p.center,socket));
          return Math.hypot(offset.x,offset.y)<.001 && offset.z>0;
        }));
        assert.ok(invAxes(rig.faceAxes,sub3(socket,rig.joints['eye'+side+'Base'])).y>15);
      } else {
        assert.ok(Math.abs(pos.y/rig.headSize)<4 && pos.z/rig.headSize>15);
        const antenna=invAxes(rig.faceAxes,sub3(rig.joints['antenna'+side],rig.head));
        assert.ok(antenna.y>pos.y+15);
      }
    }
  }
});

test('Crab eye whites and pupils are occluded from behind',()=>{
  const crab=byId('crab'),skin=crab.createSkin();
  const owner={createElement:()=>({getContext:()=>({
    createImageData:(width,height)=>({data:new Uint8ClampedArray(width*height*4)})
  })})};
  const surface=getSurface(3,owner);
  for(const yaw of [0,1.2,Math.PI-.2,Math.PI,Math.PI+.2]) {
    clearSurface(surface);
    skin.build(surface,crab.solve(crab.sample('idle',.12,yaw)));
    const front=yaw<Math.PI/2;
    assert.equal(surface.parts.includes(65),front,`eye white at yaw ${yaw}`);
    assert.equal(surface.parts.includes(PUPIL),front,`pupil at yaw ${yaw}`);
    Object.assign(surface,{
      dirtyX0:surface.xMin,dirtyX1:surface.xMax,dirtyY0:surface.yMin,dirtyY1:surface.yMax
    });
  }
});

test('The shell and side markings are part of the surface at every heading',()=>{
  for(const id of ['turtle','snail','gecko','chameleon','bee','cornSnake']) {
    for(const yaw of [0,1.4,-2.5]) {
      const {rig,parts}=recordedParts(id,yaw);
      assert.ok(rig.patternFrame,id);
      const surfaces=parts.filter(p=>p.part===PART_PATTERN);
      if(['turtle','snail','chameleon','bee'].includes(id)) assert.equal(surfaces.length,1,id);
      else assert.ok(surfaces.length>1,id);
      if(['turtle','gecko','chameleon','cornSnake'].includes(id)) {
        assert.ok(!parts.some(p=>p.part===61),id+' must not use raised spots');
      }
    }
  }
});

test('Camouflage uses only nearby tones, preserves the sprout and restores the saved coat',async()=>{
  const a=byId('chameleon');
  const outfit=readOutfit(a,{head:'greenBud',coat:{id:a.id,colors:['#ff2222','#121212','#fedcba']}});
  const copy=JSON.stringify(outfit);
  const layer=createDecoration(a,outfit);
  const change=camouflage(a,outfit,layer);
  const actor={species:a.species,x:-125,y:360,scale:2,speed:0};
  const sampler=createDensitySampler(async (_name,args)=>{
    assert.deepEqual(args.chameleons,[[-125,306,2]]);
    return [{left:-800,top:0,width:800,height:600,cols:1,rows:1,cells:[0],
      tones:[[-625,320,[235,0,0]],[-125,306,[0,12,255]]]}];
  });
  await sampler.update(0,[actor,{...actor,hidden:true},{...actor,species:'猫'}]);
  const [map]=sampler.maps;
  let active;
  for(let i=0;i<60;i++) assert.equal(change(1/60,map,actor,2),layer);
  for(let i=0;i<120;i++) active=change(1/60,map,actor,2);
  assert.equal(active.palette,layer.palette);
  assert.ok(((active.skin.gpuSpec.palette[0]>>>16)&255)>220);
  assert.notEqual(active.skin,layer.skin);
  assert.equal(change(0.55,map,{...actor,speed:100},2),layer);
  assert.equal(change(0.01,null,actor,2),layer);
  assert.equal(JSON.stringify(outfit),copy);
});

test('Crab snaps both pincers three times and can operate each hinge independently',()=>{
  const a=byId('crab');
  const distance=(u,v)=>Math.hypot(...Object.values(sub3(u,v)));
  const gap=(j,side)=>distance(j['claw'+side+'Fixed'],j['claw'+side+'Moving']);
  for(const side of ['L','R']) {
    let closed=false,count=0;
    for(let i=0;i<=100;i++) {
      const j=a.solve(a.sample('trick',i/100,.75)).joints;
      const radius=distance(j['claw'+side+'Hinge'],j['claw'+side+'Moving']);
      assert.ok(Math.abs(radius-16)<1e-6);
      const g=gap(j,side);
      if(!closed && g<6.35) count++;
      closed=g<6.35;
      assert.ok(g>5.8);
    }
    assert.equal(count,3);
    const j=a.solve(a.sample(side==='L'?'pawLeft':'pawRight',.41)).joints;
    assert.ok(gap(j,side)<6.35);
    assert.ok(gap(j,side==='L'?'R':'L')>15);
  }
});

test('Crab alternates eight walking legs in supporting groups without sliding',()=>{
  const a=byId('crab');
  for(const mode of ['walk','run']) {
    const stride=a.clips[mode].stride;
    const planted=new Set(),lifted=new Set();
    let prev;
    for(let i=0;i<=100;i++) {
      const r=a.solve(a.sample(mode,i/100));
      let support=0;
      const feet={};
      for(const side of ['L','R']) for(let k=0;k<4;k++) {
        const leg='crab'+side+k+'Tip';
        const foot=feet[leg]=invAxes(r.bodyAxes,sub3(r.joints[leg],r.center));
        assert.ok(foot.y>=.999);
        if(foot.y<1.001) {
          support++;
          planted.add(leg);
          if(prev && prev[leg].y<1.001) assert.ok(Math.abs(foot.x-prev[leg].x+stride/100)<1e-5);
        } else lifted.add(leg);
      }
      assert.ok(support>=4);
      prev=feet;
    }
    assert.equal(planted.size,8);
    assert.equal(lifted.size,8);
  }
});


test('Companion ground gaits keep their stance feet planted and their leg segments fixed',()=>{
  const quadrupeds=companions.filter(a=>a.id!=='dino'&&a.feet.length===4);
  for(const a of quadrupeds) for(const mode of ['walk','run']){
    const stride=a.clips[mode].stride;
    const first=a.solve(a.sample(mode,0,.81));
    let previous=null,airborne=false,minimumSupport=4;
    for(let frame=0;frame<=160;frame++){
      const p=a.sample(mode,frame/160,.81);
      const rig=a.solve(p);
      let support=0;
      for(const name of a.feet){
        const leg=rig.legs[name],ref=first.legs[name];
        assert.ok(Math.abs(len3(sub3(leg.hip,leg.knee))-len3(sub3(ref.hip,ref.knee)))<1e-6,a.id);
        assert.ok(Math.abs(len3(sub3(leg.knee,leg.ankle))-len3(sub3(ref.knee,ref.ankle)))<1e-6,a.id);
        if(p[name].y>0) continue;
        support++;
        const pad=invAxes(rig.footFrame.axes,sub3(leg.paw,leg.floor));
        assert.ok(Math.abs(pad.x)+Math.abs(pad.z)<1e-6,a.id+'/'+mode);
        if(previous?.pose[name].y===0){
          const dz=dot3(sub3(leg.floor,previous.legs[name].floor),rig.footFrame.axes.nose);
          assert.ok(Math.abs(dz+stride/160)<1e-6,a.id+'/'+mode);
        }
      }
      minimumSupport=Math.min(minimumSupport,support);
      airborne||=support===0&&p.root.y>0;
      previous=rig;
    }
    if(['gecko','chameleon','turtle'].includes(a.id)) assert.ok(minimumSupport>=2,a.id);
    if(a.id==='rabbit'||a.species==='犬'&&mode==='run') assert.ok(airborne,a.id);
    for(const name of a.feet) assert.ok(len3(sub3(first.legs[name].paw,previous.legs[name].paw))<1e-6,a.id);
  }
});

test('Keyboard contacts use a paw or beak and the modeled key heights',()=>{
  const birds=['chick','cockatiel'];
  const typists=companions.filter(a=>a.species==='犬'||[...birds,'raccoon','rabbit'].includes(a.id));
  for(const a of typists) for(const [index,yaw] of [0,.8,-1.2].entries()){
    const bird=birds.includes(a.id), left=index%2===0;
    const p=desktopTypingPose(a,yaw,(left?0:1)+.45);
    const rig=a.solve(p);
    const axes=bird?rig.axes.root:rig.footFrame.axes;
    const contact=bird?rig.joints.bill:rig.legs[left?'legFL':'legFR'].paw;
    const point=invAxes(axes,sub3(contact,rig.joints.root));
    const key=(bird?5:left?8:3)-5.5;
    assert.ok(Math.abs(point.x-key*3.35)<.15,a.id);
    assert.ok(Math.abs(point.y-(bird?4:6.3))<.2,a.id);
    assert.ok(Math.abs(point.z-(bird?26:25))<.2,a.id);
  }
});
