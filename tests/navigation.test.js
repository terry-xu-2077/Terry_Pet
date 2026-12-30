import test from 'node:test';
import assert from 'node:assert/strict';
import {createNavigator,distance} from '../src/desktop/navigation.js';
import {pointInPolygon} from '../src/desktop/play-zone.js';
import {createJournal} from '../src/behavior/antics/journal.js';
import {createEnsemble} from '../src/behavior/antics/ensemble.js';
import {roleMotion} from '../src/behavior/antics/choreography.js';
import {sceneDuration} from '../src/behavior/antics/surprises.js';
import {planVisit} from '../src/behavior/antics/furniture.js';
import {stationTime} from '../src/behavior/antics/bicycle.js';
import {createFurnishings} from '../src/desktop/furnishings.js';

const zone=[[0,0],[1000,0],[1000,750],[660,750],[660,240],[340,240],[340,750],[0,750]].map(([x,y])=>({x,y}));
const pet={pet_id:'cat',species:'猫',x:160,y:525,scale:1,available:true,clip:'idle',yaw:0};
const bike={id:'bicycle',x:805,y:540,scale:1,requested:1};
const bounds={left:64,top:125,right:928,bottom:710};
test('Shared navigation routes around reentrant corners, narrow notches and disconnected areas',()=>{
  const nav=createNavigator({zone,bounds,clearance:5});
  const path=nav.findPath(pet,bike);
  assert.ok(path.length>=4);
  assert.ok(path.every((p,i)=>!i||nav.clear(path[i-1],p)));
  assert.deepEqual(nav.findPath(path[0],path[1]),path.slice(0,2));
  assert.equal(nav.findPath(pet,{x:500,y:600}),null);
  const split=createNavigator({zone,bounds:{...bounds,top:260}});
  assert.equal(split.findPath(pet,bike),null);
  const notch=zone.map(p=>({...p,x:p.x===340?501:p.x===660?502:p.x}));
  assert.equal(createNavigator({zone:notch}).clear(pet,bike),false);
});

test('Every ride fits the work area and returns, including after peer serialization',()=>{
  for(const kind of ['circle','s','zone']) for(const random of [()=>0,()=>1]) {
    const station=planVisit(pet,bike,1,{zone,bounds,kind,random});
    const scene=JSON.parse(JSON.stringify({station,id:'bicycle',cast:[pet]}));
    assert.equal(station.ride.kind,kind);
    assert.ok(station.ride.seconds>=30);
    const total=sceneDuration(scene);
    assert.ok(total>=30 && total<=60.000001);
    const nav=createNavigator({zone,bounds,clearance:1.5});
    assert.ok(station.ride.path.every((p,i,a)=>!i||nav.clear(a[i-1],p)));
    let travel=0;
    for(let i=0;i<=1800;i++) {
      const r=roleMotion({...scene,t:i*total/1800},0);
      assert.ok(pointInPolygon(r.x,r.y,zone) && Number.isFinite(r.yaw));
      if(r.bike) {
        assert.ok(nav.contains(r));
        assert.ok(r.bike.distance>=travel);
        travel=r.bike.distance;
      }
    }
    assert.ok(travel>3000);
    const parked=roleMotion({...scene,t:station.arrive+stationTime(station)-.05},0);
    assert.ok(distance(parked,bike)<1e-5);
    assert.equal(roleMotion({...scene,t:total},0).bike,undefined);
  }
});

test('Invited rides rotate routes, reserve the parking spot, and record only completed trips',()=>{
  const journal=createJournal({random:()=>0});
  const director=createEnsemble(journal,()=>0);
  const frame={pets:[pet],furnishings:[bike],rideArea:()=>({zone,bounds})};
  const shelf=createFurnishings({storage:{getItem:()=>JSON.stringify({bicycle:bike})},
    displayAt:()=>({workLeft:0,workRight:1000,workTop:0,workBottom:750,scale:1}),
    insideZone:(x,y)=>({x,y}),status:()=>{}});
  for(const kind of ['circle','s','zone']) {
    const scene=director.advance(0,frame);
    assert.equal(scene.station.ride.kind,kind);
    assert.ok(director.advance(25,frame));
    shelf.update(0,scene);
    assert.equal(shelf.down(bike.x,bike.y-20,1),false);
    assert.equal(director.advance(sceneDuration(scene)-25+.001,frame),null);
    shelf.update(0,null);
    assert.equal(shelf.items[0].inUse,false);
  }
  assert.equal(journal.snapshot().events.bicycle.count,3);
  assert.ok(director.advance(0,frame));
  assert.equal(director.advance(1,{...frame,furnishings:[]}),null);
  assert.equal(journal.snapshot().events.bicycle.count,3);
});
