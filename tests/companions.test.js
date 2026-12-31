import test from 'node:test';
import assert from 'node:assert/strict';
import {companions} from '../src/animals/companions/index.js';
import {animals} from '../src/animals/catalog.js';
import {frameProgress} from '../src/engine/runtime.js';
import {roleMotion,rolePose} from '../src/behavior/antics/choreography.js';
import {riders,pedal,grip,standardBicycle} from '../src/behavior/antics/bicycle.js';
import {planVisit} from '../src/behavior/antics/furniture.js';
import {createFurnishings} from '../src/desktop/furnishings.js';
import {add3,invAxes,len3,sub3} from '../src/engine/math.js';
import {updateDogTail} from '../src/animals/companions/dog-tail.js';

test('Every companion clip solves finite, complete skeletons at every frame and heading',()=>{
  for (const a of companions) for (const [name,clip] of Object.entries(a.clips)) {
    for(let i=0;i<clip.frames;i++) {
      const q=frameProgress(clip,i);
      for(let k=0;k<8;k++) {
        const rig=a.solve(a.sample(name,q,k*Math.PI/4));
        assert.equal(Object.keys(rig.joints).length, a.skeleton.bones.length+1);
        for(const {x,y,z} of Object.values(rig.joints)) {
          if(!Number.isFinite(x+y+z)) assert.fail([a.id,name,q,k].join('/'));
        }
      }
    }
  }
});

test('Non-quadrupeds have their own moving joints and no invisible planting feet',()=>{
  for(const [id,key,feet] of [['crab','crabL2Tip',0],['snail','antennaL',0],['bee','wingTipR',0],
    ['cornSnake','coil18',0],['gecko','coil25',4],['chameleon','coil40',4],['turtle','legBLToe',4],
    ['chick','leftTip',2],['cockatiel','rightTip',2],['dino','tail5',2],['raccoon','tail6',4]]) {
    const a=companions.find(a=>a.id===id);
    assert.equal(a.feet.length,feet);
    const from=a.solve(a.sample('walk',0.13)),to=a.solve(a.sample('walk',0.66));
    assert.ok(from.joints[key],id);
    assert.notDeepEqual(from.joints[key],to.joints[key],id);
    if (id==='crab') assert.ok(Math.abs(from.pose.root.yaw+Math.PI/2)<0.05);
    if(a.clips.trick) assert.notDeepEqual(a.solve(a.sample('trick',.45)).joints,a.solve(a.sample('idle',.45)).joints,id);
  }
});

test('Dog tail tips lag behind the base, and each tail segment keeps its length',()=>{
  const dog=companions.find(a=>a.id==='retriever');
  const pose=dog.pose.rest();
  pose.tail.wagCos=0.65;
  const rig=dog.solve(pose),tail=rig.dogTail;
  const segment=i=>invAxes(rig.bodyAxes,sub3(tail[i+1],tail[i]));
  assert.ok(Math.abs(segment(0).x)<1e-6);
  assert.ok(Math.abs(segment(5).x)>2);
  for(const breed of companions.filter(a=>a.species==='犬')) {
    const length=breed.solve(breed.pose.rest()).dogTail;
    const first=len3(sub3(length[1],length[0]));
    for(const action of ['walk','run','wag','sleep']) {
      const {dogTail}=breed.solve(breed.sample(action,0.53,1.2));
      for(let i=1;i<dogTail.length;i++) {
        assert.ok(Math.abs(len3(sub3(dogTail[i],dogTail[i-1]))-first)<1e-6,breed.id);
      }
    }
  }
});

test('Turning sends a delayed impulse down a live dog tail',()=>{
  const state={speed:0,prevSpeed:0,turnRate:3,tailChainSide:Array(6).fill(0),tailChainUp:Array(6).fill(0)};
  updateDogTail(state,1/60,1);
  assert.ok(state.tailChainSide[0]<-0.08);
  assert.equal(state.tailChainSide[5],0);
  state.turnRate=0;
  for(let i=0;i<14;i++) updateDogTail(state,1/60,1);
  assert.ok(Math.abs(state.tailChainSide[5])>Math.abs(state.tailChainSide[0]));
});

test('Riders maintain opposite pedal phases and stay on the handlebar at each turn',()=>{
  for(const a of animals.filter(a=>riders.has(a.species))) {
    const p={species:a.species,x:180,y:260,scale:1.35,yaw:0};
    const station=planVisit(p,{x:400,y:260,scale:1.5,id:'bicycle'},undefined,{random:()=>0});
    const motion=t=>roleMotion({id:'bicycle',station,t,cast:[p]},0);
    const parked=rolePose(a,motion(station.arrive),station.arrive).fx.bicycle;
    assert.deepEqual(parked.bike,standardBicycle);
    assert.equal(parked.yaw,Math.PI/2);
    assert.ok(Math.abs(parked.viewScale*a.bodyScale*p.scale-station.scale)<1e-6);
    let angle=0;
    for(let i=0;i<=60;i++) {
      const t=station.arrive+0.36+i*(station.ride.seconds-.04)/60;
      const r=motion(t);
      const pose=rolePose(a,r,t),rig=a.solve(pose),bike=pose.fx.bicycle;
      assert.ok(bike.angle>=angle && bike.weight===1);
      angle=bike.angle;
      const local=point=>invAxes(rig.axes.root,sub3(point,rig.joints.root));
      for(const d of [-1,1]){
        const lr=d>0?'L':'R',side=d>0?'left':'right';
        const hand=rig.joints['arm'+lr+'Hand']??rig.joints['legF'+lr+'Paw']??
          rig.joints[side+'Tip']??rig.joints[side+'Hand'];
        const foot=rig.joints['legB'+lr+'Paw']??rig.joints[side+'Foot'];
        const crank=pedal(d,bike.spin,bike.bike);
        const target=pose['legB'+lr]??pose[side+'Foot'];
        assert.ok(Math.abs(target.y-crank.y)<1e-6,a.id+' crank phase');
        assert.ok(len3(sub3(local(hand),grip(d,bike.bike)))<4,a.id+' handlebar');
        // The center of each paw has to stay above the platform throughout the stroke.
        assert.ok(len3(sub3(local(foot),crank))<5.6,a.id+' pedal');
        if(a.species==='犬') {
          const {paw,floor}=rig.legs['legB'+lr];
          assert.ok(Math.abs(local(paw).y-local(floor).y-4.5)<1e-6,a.id+' pedal height');
        }
        if(a.species==='青蛙') {
          const hip=rig.joints[side+'Hip'],knee=rig.joints[side+'Knee'];
          const ankle=add3(foot,rig.axes.root.up,3.6);
          assert.ok(Math.abs(len3(sub3(hip,knee))-16.5)<1e-6,a.id+' thigh');
          assert.ok(Math.abs(len3(sub3(knee,ankle))-19)<1e-6,a.id+' shin');
        }
      }
    }
    const end=roleMotion({id:'bicycle',station,t:station.arrive+station.ride.seconds+.66,cast:[p]},0);
    assert.ok(Math.hypot(end.x-station.x,end.y-station.y)<0.001);
  }
});

test('The vacant parking spot is click-through while the bike is away',()=>{
  const shelf=createFurnishings({storage:{getItem:()=>JSON.stringify({bicycle:{x:300,y:250}})},
    displayAt:()=>({workLeft:0,workRight:900,workTop:0,workBottom:500,scale:1}),
    insideZone:(x,y)=>({x,y}),status:()=>{}});
  shelf.update(0,{station:{id:'bicycle',arrive:1},t:2});
  assert.equal(shelf.down(300,230,1),false);
  shelf.update(0,null);
  assert.equal(shelf.down(300,230,1),true);
});
