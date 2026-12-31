import {furniture} from '../behavior/antics/furniture.js';
import {drawFurniture} from '../desktop/furniture-draw.js';
import {animals} from '../animals/catalog.js';
import {createEnsemble} from '../behavior/antics/ensemble.js';
import {roleMotion, rolePose, propPosition, drawEventFx} from '../behavior/antics/choreography.js';
import {applySinged} from '../behavior/antics/surprises.js';
import {createTypingLoad,tiredTyping} from '../behavior/antics/overload.js';
import {stationTime} from '../behavior/antics/bicycle.js';
import {desktopTypingPose,drawDesktopKeyboard} from '../desktop/typing.js';
import {createBall,updateBall} from '../toys/ball.js';
import {drawTennisBall} from '../toys/tennis-draw.js';
import {drawYarnBall} from '../lan/balls.js';

const facing = Math.PI/2;
const running = {speed:135,clip:'run',running:true};
const goal = {goal_ball:'primary',want_yarn:true};
const spring = {...goal,windup:'pounce'};
const fixtures = {
  ...Object.fromEntries(Object.keys(furniture).map(id=>[id,[[id==='bubbleTub'?'小鸡':id==='bicycle'?'浣熊':id==='runningWheel'?'仓鼠':'猫',113,146]]])),
  cheekPouch:[['猫',108,136],['仓鼠',217,136]],
  fireYawn:[['小恐龙',135,133],['犬',234,135],['兔子',304,150]],
  rebound:[['猫',261,132]],
  yarnSnag:[['猫',204,132]],
  airBump:[['猫',111,134,spring],['鸭',349,134,{...goal,...running,yaw:-facing}]],
  frogPerch:[['青蛙',154,144,running],['鸭',277,144]],
  tongueKnot:[['青蛙',147,132,goal],['青蛙',313,132,{...goal,yaw:-facing}]],
  duckDomino:[['鸭',352,131],['鸭',222,131,{...running,following:'0'}],['鸭',92,131,{...running,following:'1'}]],
  bowling:[['仓鼠',104,119,running],['鸭',204,114],['猫',284,134]],
  duckRide:[['猫',99,136,spring],['鸭',230,136]],
  catRide:[['仓鼠',116,139,{clip:'walk',speed:48}],['猫',228,139]],
  frogBoost:[['青蛙',107,148,running],['青蛙',227,148,running]],
  typingOverload:[['猫',224,132,{yaw:0.91}]]
};

export function ensemblePreview(id,world,journal,pair) {
  if (!Object.hasOwn(fixtures,id)) return null;
  const cast = fixtures[id].map(([species,x,y,extra],i) => ({
    pet_id:String(i),species:id==='cheekPouch' && pair ? pair[i] : species,x,y,scale:1,yaw:facing,clip:'idle',speed:0,available:true,...extra
  }));
  const entries = cast.map(p => animals.find(animal => animal.species === p.species));
  const furnishings=Object.hasOwn(furniture,id)?[{id,x:250,y:id==='bounceMat'?166:id==='bicycle'?123:143,scale:1}]:[];
  if(id==='bicycle' && world.rideArea) {
    Object.assign(cast[0],{x:45,y:131,scale:.62});
    Object.assign(furnishings[0],{x:82,y:123,scale:.62});
  }
  const director = createEnsemble(journal,() => 0);
  const load = createTypingLoad(journal);
  const typing = id === 'typingOverload';
  if (typing) load.advance(4.45,true,7,0,cast[0]);
  const hit = id === 'rebound' || id === 'yarnSnag';
  const hasBall = hit || cast[0].goal_ball;
  const toy = world.toy = {...createBall(),id:'primary',ballType:id === 'yarnSnag' ? 'yarn' : 'tennis',
    x:hit ? cast[0].x+46 : id === 'duckRide' ? 276 : 230,y:134};
  world.ballMargin = 26;
  const fireMarks = new Map();
  let scene,finished = false,launched = false,beat = 0;
  function advance(dt) {
    const t = world.simTime += dt;
    if (id === 'duckDomino') cast[0].speed = t < 0.32 ? 64 : 0;
    if (hit && !launched && t >= 0.28) {
      toy.vx = id === 'rebound' ? 830 : 380;
      director.struck('primary','0',toy);
      launched = true;
    }
    if (hasBall) updateBall(toy,world,dt);
    if (!finished && !typing && (t>0.26 || id === 'duckDomino')) {
      const next = director.advance(dt,{pets:cast,furnishings,rideArea:world.rideArea,balls:hasBall ? [toy] : []});
      if (scene && !next) {
        finished = true;
        cast.forEach((p,i) => {
          const {x,y,yaw,soot,sootDuration,heat,since}=roleMotion(scene,i);
          if (soot) fireMarks.set(i,{start:t-since,heat,duration:sootDuration});
          Object.assign(p,{x,y,yaw,clip:'idle'});
        });
      }
      scene = next;
      if (scene) {
        const prop = propPosition(scene);
        if (prop) Object.assign(toy,prop,{vx:0,vy:0});
      }
    }
    const actors = entries.map((animal,i) => {
      const actor = scene ? roleMotion(scene,i) : cast[i];
      let pose;
      if (typing) {
        const timer = load.advance(dt,true,7,0,actor);
        if (timer == null || timer < 0.72 || timer > 2.25) beat += 7*dt;
        pose = tiredTyping(animal,desktopTypingPose(animal,actor.yaw,beat,t),timer);
      } else if (scene) pose = rolePose(animal,actor,scene.t);
      else if (hit && !launched) pose = animal.sample('pawLeft',t*1.5,actor.yaw);
      else pose = animal.sample(actor.clip,t*2%1,actor.yaw);
      const singed = fireMarks.get(i);
      if (singed) applySinged(pose,animal.species,t-singed.start,singed.heat,singed.duration);
      return {actor,pose,animal};
    });
    return {...actors[0],world,actors,scene,beat,typing,hasBall,furnishings,
      aftermath:actors.some(({pose}) => pose.fx.soot > 0)};
  }
  return {advance,journal,spit() { if (scene?.id === 'cheekPouch' && scene.t >= 0.6) cast[0].request_spit = true; }};
}

export function drawEnsemble(ctx,{actors,scene,world,hasBall,typing,beat,furnishings=[]}) {
  const {toy} = world;
  if (hasBall) {
    if (toy.ballType === 'yarn') drawYarnBall(ctx,toy.x,toy.y,0.77,toy.spin,false);
    else drawTennisBall(ctx,toy.x,toy.y,0.77,toy.spin);
  }
  const props=front=>furnishings.forEach(f=>drawFurniture(ctx,f.id,f.x,f.y,f.scale,scene?.t-scene?.station?.arrive,front,stationTime(scene?.station),scene?.station));
  if(scene?.station?.ride && world.rideArea) {
    ctx.save();
    ctx.strokeStyle='#43857b99';
    ctx.lineWidth=1.6;
    ctx.setLineDash([4,4]);
    ctx.beginPath();
    for(const p of scene.station.ride.path) ctx.lineTo(p.x,p.y);
    ctx.stroke();
    ctx.restore();
  }
  props(false);
  const z = p => p.actor.y+(p.actor.depth ?? 0)*120;
  for (const {animal,pose,actor} of [...actors].sort((a,b) => z(a)-z(b))) {
    if (actor.hidden) continue;
    if (typing) drawDesktopKeyboard(ctx,actor.x,actor.y,actor.yaw,1,beat,animal.species,1,pose.fx.keyboardSlide);
    animal.draw(ctx,actor.x,actor.y,actor.scale??1,pose);
    if (scene) drawEventFx(ctx,scene,actor,actor.x,actor.y,actor.scale??1);
  }
  props(true);
}
