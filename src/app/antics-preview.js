import {ensemblePreview,drawEnsemble} from './ensemble-preview.js';
import {animals} from '../animals/catalog.js';
import {antics, createJournal} from '../behavior/antics/journal.js';
import {createHunt, startled, tailTip} from '../behavior/antics/hunt.js';
import {moveStunt, stuntPose} from '../behavior/antics/ball.js';
import {createBallPlay, ballPlayPose, moveAerial} from '../behavior/play.js';
import {createBall, updateBall} from '../toys/ball.js';
import {createYarnPoseLayer} from '../toys/yarn-play.js';
import {drawPlayground} from '../playground/draw.js';
import {smoothstep} from '../engine/math.js';

// Only the setup and chance are scripted. Use the same contact, motion, reaction
// and completion paths as desktop play, with a private, disposable journal.
export function createPreview(id) {
  const animal = animals.find(a => a.species === (antics[id].species ?? '猫'));
  const pair = id === 'tailHunt' || id === 'rollingHamster';
  const cat = id === 'tailHunt';
  const companion = pair && animals.find(a => a.species === (cat ? '猫' : '仓鼠'));
  const toy = createBall();
  const world = {width:460,height:196,topY:40,bottomY:175,dragId:null,scale:1,simTime:0,toy};
  const journal = createJournal({random:() => 0,now:() => Math.round(world.simTime*1000)});
  const group = ensemblePreview(id,world,journal);
  if (group) return group;
  const hunt = createHunt('self',journal);
  const play = createBallPlay(() => 0.5,journal);
  const layer = createYarnPoseLayer();
  const ground = (x,y) => ({x,y});
  const actor = {x:pair ? 165 : 105,y:122,yaw:Math.PI/2,scale:1,slot:0,speed:0,
    pet_id:'self',species:animal.species, is_duck:animal.species === '鸭', play_available:true,
    want_yarn:true, keeps_yarn:true, ball_interest:1,ball_reach:animal.ballReach,
    running:Boolean(animal.intercept),aerial_clear:Boolean(animal.intercept),intercept:false};
  const peer = pair && {pet_id:'peer',species:companion.species,x:cat ? 266 : 255,y:cat ? 154 : 123,
    speed:0,scale:1,yaw:Math.PI/2,clip:cat ? 'idle' : 'rollForward',available:true};
  Object.assign(toy,{x:id === 'skid' ? 242 : 294,y:122});
  let pose, other, job, done = false;
  function advance(dt) {
    world.simTime += dt;
    const t = world.simTime;
    pose = animal.sample('idle',t/3 % 1,actor.yaw);
    if (pair) {
      if (cat) {
        other = companion.sample('idle',t/2 % 1,peer.yaw);
        other.tail.side += Math.sin(t*7)*0.48;
        Object.assign(peer,tailTip(companion,peer,other,1));
      } else {
        const q = Math.max(0,(t-0.22)/0.75);
        peer.clip = q <= 0 || q >= 1 ? 'idle' : 'rollForward';
        peer.x = 249 + 105*smoothstep(0.06,0.96,q);
        other = companion.sample(peer.clip,q%1,peer.yaw);
      }
      hunt.prepare(t,actor,[peer],1,true);
      hunt.advance(true,actor,1);
      hunt.apply(pose,actor,1);
      startled(other,peer.species,peer.pet_id,[{...actor,...hunt.signal()}]);
    } else {
      if (id === 'skid' && job?.phase === 'pounce' && job.elapsed > 1.05 && toy.vx === 0) toy.vx = 1300;
      updateBall(toy,world,dt);
      if (id === 'hamsterWheel' && (!job || job.phase === 'seek')) {
        actor.x = Math.min(260,actor.x + dt*194);
        actor.moving = actor.x < 260;
        if (actor.moving) pose = animal.sample('run',t/0.34 % 1,actor.yaw);
      }
      const result = play.advance(dt,{toy,pets:[actor],land:ground,invited:t > 0.15 && !job && !done ? 'interested' : null});
      if (job && !result.job) done = true;
      job = result.job;
      if (job?.phase === 'pounce') moveAerial(animal,job,actor,toy,1,dt,ground);
      moveStunt(job,actor,toy,1,ground);
      pose = layer(animal,pose,dt,actor,1,job,null,toy,ballPlayPose);
      pose = stuntPose(animal,pose,job,actor,toy,1);
    }
    return {world, actor, animal, pose, peer, companion, other, play:job};
  }
  return {advance, journal};
}

export function installAnticsPreview() {
  const picker = document.getElementById('anticPicker');
  for (const [id,spec] of Object.entries(antics)) picker.add(new Option(spec.name,id));
  const dialog = document.getElementById('anticDialog');
  const canvas = document.getElementById('anticStage');
  const ctx = canvas.getContext('2d');
  let frame;
  function replay() {
    cancelAnimationFrame(frame);
    const preview = createPreview(picker.value);
    canvas.onclick = () => preview.spit?.();
    document.getElementById('anticTitle').textContent = antics[picker.value].name;
    if (!dialog.open) dialog.showModal();
    let last = performance.now(), remaining = 1/60;
    function draw(now) {
      remaining += Math.min(0.1,(now-last)/1000);
      last = now;
      let scene;
      while (remaining >= 1/60) {
        scene = preview.advance(1/60);
        remaining -= 1/60;
      }
      if (scene) {
        ctx.setTransform(2,0,0,2,0,0);
        ctx.clearRect(0,0,460,196);
        const {animal,pose,actor,companion,other,peer} = scene;
        if (scene.actors) drawEnsemble(ctx,scene);
        else if (peer) {
          companion.draw(ctx,peer.x,peer.y,1,other);
          animal.draw(ctx,actor.x,actor.y,1,pose);
        } else drawPlayground(ctx,scene);
        if (scene.world.simTime > antics[picker.value].duration + 1.85) return;
      }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  }
  document.getElementById('tryAntic').onclick = replay;
  document.getElementById('repeatAntic').onclick = replay;
  dialog.onclose = () => cancelAnimationFrame(frame);
}
