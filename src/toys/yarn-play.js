import {playsBall} from '../animals/ball-play.js';
import {ballAccident, driveStunt, startStunt} from '../behavior/antics/ball.js';
import {antics} from '../behavior/antics/journal.js';
import {ballAimSpreadFactor, ballIsApproaching, ballReactionDelay} from '../engine/athletic-traits.js';
import {DEG, clamp, mix, smoothstep, wrapAngle} from '../engine/math.js';
import {createPoseLayer} from '../engine/runtime.js';
import {ballTravel, grabTime, pullTime, pickupDuration, strikePhase, pouncePhase} from './ball.js';
import {CLIPS as catClips} from '../animals/cat/clips.js';
import {aimTongue, frogBite} from '../animals/frog/tongue.js';

const snapTime = 0.10;
export const swatTime = 0.32, strikeTime = 0.44;
const pounceDuration = catClips.pounce.duration;
const pounceImpact = pounceDuration * pouncePhase;
export const pounceLeap = {duration: pounceDuration, impact: pounceImpact, reach: 78, strength: 1.55};
const animatedPhases = new Set(['pounce', 'lift', 'carry', 'drop', 'swat']);

export const yarnNoticeRadius = drive => 285 + 235 * clamp(drive ?? 0.55);
export const yarnPursuit = interest => smoothstep(0.42, 0.90, interest);

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const facing = (pet, point) => Math.abs(wrapAngle(Math.atan2(point.x - pet.x, point.y - pet.y) - pet.yaw));
const playLength = pet => Math.round(mix(4, 10, clamp(pet.ball_drive ?? 0.55)));
function bestChaser(pets, toy, skip, interestDriven) {
  const lead = interestDriven ? ballTravel(0.28) : 0;
  const target = lead ? {x: toy.x + toy.vx * lead, y: toy.y + toy.vy * lead} : toy;
  const score = pet => distance(pet, target) / pet.scale / (1 + (interestDriven ? 0.65 * (pet.ball_interest ?? 0) : 0));
  return pets.filter(pet => pet.slot !== skip && pet.want_yarn && pet.play_available && !pet.airborne && (!pet.species || playsBall(pet.species)) &&
    (interestDriven || distance(pet, toy) <= yarnNoticeRadius(pet.ball_drive) * pet.scale))
    .sort((a, b) => score(a) - score(b))[0];
}

export function createYarnPlay(random = Math.random, {interestDriven = false, aerial = null, journal = null} = {}) {
  let job, stunt;
  let time = 0;
  let next = 0;
  let passesNext = false;
  let lastStrike;
  let lastRelease;
  const chaser = (pets, toy, skip) => bestChaser(pets, toy, skip, interestDriven);
  const pounceReady = new Map();

  function finish(delay = 8) {
    stunt?.ticket.cancel();
    stunt = null;
    job = undefined;
    lastStrike = undefined;
    next = time + delay;
  }

  function advance(dt, {toy, pets, cursor, held, invited, owner, land, released}) {
    time += dt;
    const cancel = (pet, delay) => {
      if (pet && (job?.phase === 'carry' || job?.phase === 'drop')) {
        Object.assign(toy, land(pet.x + Math.sin(pet.yaw) * 28 * pet.scale,
          pet.y + Math.cos(pet.yaw) * 28 * pet.scale));
      }
      finish(delay);
    };
    if (held) {
      if (job) cancel(pets.find(pet => pet.slot === job.slot), 0.15);
      return {};
    }
    if (interestDriven && released != null && released !== lastRelease) {
      lastRelease = released;
      next = time;
    }
    const rollingSpeed = Math.hypot(toy.vx, toy.vy);
    const autonomous = interestDriven && invited === 'interested';
    if (!job && invited && time >= next &&
        (autonomous || invited === 'group' || rollingSpeed < (invited === 'solo' ? 255 : 19))) {
      const ready = pets.filter(pet => pet.play_available && !pet.airborne && (!pet.species || playsBall(pet.species)));
      ready.sort((a, b) => distance(a, toy) - distance(b, toy));
      const pet = autonomous || invited === 'group' ? chaser(ready, toy) :
        owner === undefined ? ready[0] : ready.find(other => other.slot === owner);
      if (pet) {
        const partner = ready.find(other => other.slot !== pet.slot && distance(other, toy) > 95 * pet.scale &&
          distance(other, toy) < 510 * pet.scale);
        if (invited === 'pass' && !partner) return {};
        const passing = (invited === 'pass' || invited === true && passesNext) && partner;
        const fetch = autonomous && rollingSpeed < 18 * pet.scale &&
          cursor && distance(pet, cursor) <= 260 * pet.scale &&
          !chaser(ready, toy, pet.slot) && random() < 0.18;
        const free_play = (autonomous && !fetch) || invited === 'solo' || invited === 'group';
        job = {slot: pet.slot, phase: 'seek', partner: passing ? partner.slot : null, since: time,
          free_play, tapsLeft: free_play && !interestDriven ? playLength(pet) : 0};
        if (interestDriven && invited === 'solo' && !pet.keeps_yarn) job.seed_interest = pet.slot;
        if (invited === true) passesNext = !passesNext;
      }
    }
    if (!job) return {};
    let pet = pets.find(entry => entry.slot === job.slot);
    const handOver = nextPet => {
      if (nextPet) job.slot = nextPet.slot;
      job.intercept = false;
      job.seed_interest = null;
      job.phase = 'seek';
      job.contact = null;
      job.since = time;
      job.approach = null;
      job.incomingSince = null;
    };
    const resumePlay = () => {
      const nextPet = chaser(pets, toy, interestDriven ? undefined : pet.slot);
      if (interestDriven) {
        if (nextPet || pet.keeps_yarn) handOver(nextPet);
        else finish(1);
      } else if (job.tapsLeft) handOver(nextPet);
      else finish(5 + 8 * (1 - (pet.ball_drive ?? 0.55)));
    };
    if (stunt) {
      if (!pet?.play_available || pet.airborne || pet.pet_id !== stunt.owner ||
          pet.species !== stunt.species || pet.antics_blocked) {
        finish(1);
        return {};
      }
      const elapsed = time - job.since;
      if (elapsed >= antics[job.antic_id].duration) {
        stunt.ticket.complete();
        stunt = null;
        finish(1);
        return {};
      }
      driveStunt(job, toy, pet.scale, elapsed);
      return {job:{...job, elapsed, struck:null}, launched:false};
    }
    if (job.free_play && (!pet?.play_available || pet.airborne)) {
      pet = chaser(pets, toy, job.slot);
      if (pet) handOver(pet);
    }
    if (pet?.keeps_yarn && job.seed_interest === pet.slot) job.seed_interest = null;
    const partner = pets.find(entry => entry.slot === job.partner);
    if (!pet?.play_available || pet.airborne || (pet.species && !playsBall(pet.species)) ||
        (job.partner !== null && (!partner?.play_available || partner.airborne || (partner.species && !playsBall(partner.species))))) {
      cancel(pet, 2);
      return {};
    }
    function tryStunt(missed = false) {
      if (!journal || !job.free_play || partner || pet.antics_blocked) return null;
      const id = ballAccident(pet, job.phase === 'pounce', missed);
      const start = startStunt(id, pet, toy, land, journal);
      if (!start) return null;
      stunt = {...start, owner:pet.pet_id, species:pet.species};
      Object.assign(job, start.fields, {since:time, intercept:false, struck:null});
      return {job:{...job}, launched:false};
    }
    const launch = (pet, receiver, strength = 1) => {
      let target = receiver;
      if (!target) {
        const guide = chaser(pets, toy, pet.slot);
        const heading = guide ? pet.yaw + clamp(wrapAngle(Math.atan2(guide.x - toy.x, guide.y - toy.y) - pet.yaw), -0.75, 0.75) : pet.yaw;
        const reach = mix(175, 255, clamp(pet.ball_interest ?? 0.55)) * pet.scale;
        const shot = offset => land(toy.x + Math.sin(heading + offset) * reach,
          toy.y + Math.cos(heading + offset) * reach);
        job.shotSide = !job.shotSide;
        const offset = ((interestDriven ? job.shotSide : job.tapsLeft % 2) ? -0.48 : 0.42) * ballAimSpreadFactor(pet.agility);
        target = [shot(offset), shot(1.12), shot(-1.12)]
          .reduce((best, point) => distance(point, toy) > distance(best, toy) + 12 * pet.scale ? point : best);
      }
      let dx = target.x - toy.x, dy = target.y - toy.y;
      if (receiver && Number.isFinite(pet.agility)) {
        const error = (random() * 2 - 1) * 0.13 * ballAimSpreadFactor(pet.agility);
        [dx, dy] = [dx * Math.cos(error) - dy * Math.sin(error), dx * Math.sin(error) + dy * Math.cos(error)];
      }
      const magnitude = Math.hypot(dx, dy);
      const speed = Math.min(1040 * pet.scale, Math.max(95 * pet.scale, strength * magnitude / ballTravel(0.98)));
      toy.vx = magnitude > 0 ? dx * speed / magnitude : 0;
      toy.vy = magnitude > 0 ? dy * speed / magnitude : 0;
      // Retract toward the contact point, even after a fast shot has travelled away.
      if (pet.ball_reach) job.contact = {x:toy.x, y:toy.y};
      job.has_struck = true;
    };
    const setPhase = phase => {
      job.phase = phase;
      job.since = time;
      job.incomingSince = null;
      if (phase === 'seek') job.approach = null;
      if (phase === 'seek' || phase === 'swat') job.contact = null;
    };
    const elapsed = time - job.since;
    let launched = false;
    const range = distance(pet, toy);
    const incoming = pet.intercept == null && range <= 285 * pet.scale && ballIsApproaching(pet, toy, pet.scale);
    job.incomingSince = incoming ? job.incomingSince ?? time : null;
    const reacted = !incoming || time - job.incomingSince >= ballReactionDelay(pet.agility);
    const canPounce = () => pet.aerial_clear === false || pet.species === '犬' ? false :
      aerial ? aerial.canStart(pet, range, facing(pet, toy), rollingSpeed) :
      pet.running && pet.ball_interest >= 0.78 && rollingSpeed > 65 * pet.scale &&
      range >= 82 * pet.scale && range <= 285 * pet.scale && facing(pet, toy) < 0.65;
    if (job.phase === 'seek') {
      if (!job.approach || range < job.approach.range - 10 * pet.scale) {
        job.approach = {range, time};
      }
      if (job.free_play && interestDriven && !pet.keeps_yarn && job.seed_interest !== pet.slot) {
        const nextPet = chaser(pets, toy, pet.slot);
        if (nextPet) handOver(nextPet);
        else finish(1);
      } else if (elapsed > 12 && (!interestDriven || !job.free_play)) finish(2);
      else if (interestDriven && job.free_play && time - job.approach.time > 3.8) {
        const nextPet = chaser(pets, toy, pet.slot);
        if (nextPet) handOver(nextPet);
        else finish(1);
      } else if (pet.intercept && job.free_play &&
          distance(pet, {x: toy.x + toy.vx * ballTravel(snapTime), y: toy.y + toy.vy * ballTravel(snapTime)}) <= (pet.ball_reach ?? 52) * pet.scale &&
          facing(pet, toy) < 0.85) {
        setPhase('swat');
        job.intercept = true;
      } else if (interestDriven && job.free_play && reacted && time >= (pounceReady.get(pet.slot) ?? 0) && canPounce()) {
        pounceReady.set(pet.slot, time + 3.2);
        job.pounceContact = false;
        setPhase('pounce');
      } else if ((!job.free_play || rollingSpeed < 145 * pet.scale) &&
          reacted && range <= ((pet.ball_reach ?? 39) + 10) * pet.scale && !pet.moving && facing(pet, toy) < 0.33) {
        toy.vx = toy.vy = 0;
        setPhase(partner || job.free_play ? 'swat' : 'lift');
      }
    } else if (job.phase === 'pounce') {
      const leap = pounceLeap;
      if (aerial && pet.aerial_clear === false) setPhase('recover');
      else {
        if (!job.pounceContact && elapsed >= leap.impact) {
          job.pounceContact = true;
          const accident = tryStunt(range > leap.reach * pet.scale);
          if (accident) return accident;
          if (range <= leap.reach * pet.scale) {
            launch(pet, null, leap.strength);
            launched = true;
          }
        }
        if (elapsed >= leap.duration) setPhase('recover');
      }
    } else if (job.phase === 'lift' && elapsed >= pickupDuration) {
      setPhase('carry');
    } else if (job.phase === 'carry') {
      if ((elapsed > 0.38 && distance(pet, cursor) < 125 * pet.scale) || elapsed > 14) {
        Object.assign(toy, land(pet.x + Math.sin(pet.yaw) * 49 * pet.scale,
          pet.y + Math.cos(pet.yaw) * 49 * pet.scale));
        setPhase('drop');
      }
    } else if (job.phase === 'drop' && elapsed >= 0.64) {
      job.offerFor = 1 + 4 * random();
      setPhase('offer');
    } else if (job.phase === 'offer') {
      const tossed = rollingSpeed > 20 * pet.scale;
      if (tossed && !interestDriven) finish(9);
      else if (tossed || elapsed >= job.offerFor) {
        job.free_play = true;
        if (interestDriven) job.seed_interest = pet.slot;
        else job.tapsLeft = playLength(pet);
        setPhase('seek');
      }
    } else if (job.phase === 'swat' && elapsed + 1e-9 >= (job.intercept ? snapTime : swatTime)) {
      if (job.intercept) {
        job.intercept = false;
        if (range > ((pet.ball_reach ?? 52) + 8) * pet.scale || facing(pet, toy) > 1.25) {
          setPhase('recover');
          return {job: {...job, elapsed: 0, struck: null}};
        }
      }
      if (range <= ((pet.ball_reach ?? 52) + 12) * pet.scale) {
        const accident = tryStunt();
        if (accident) return accident;
      }
      launch(pet, partner);
      if (partner) {
        job.partner = pet.slot;
        job.slot = partner.slot;
        setPhase('receive');
      } else {
        if (!interestDriven) job.tapsLeft--;
        setPhase('recover');
      }
      lastStrike = {slot: pet.slot, time};
      return {job: {...job, elapsed: 0, struck: pet.slot, strike_elapsed: 0}, launched: true};
    } else if (job.phase === 'recover' && elapsed >= 0.58) {
      resumePlay();
    } else if (job.phase === 'receive') {
      if (reacted && range <= (pet.ball_reach ?? 42) * pet.scale) {
        toy.vx = toy.vy = 0;
        if (job.returned) finish(14);
        else {
          job.returned = true;
          setPhase('align');
        }
      } else if (elapsed > 2.6) finish(3);
    } else if (job.phase === 'align') {
      if ((!pet.moving && facing(pet, toy) < 0.4) || elapsed > 0.8) setPhase('swat');
    }
    const strike = lastStrike && time - lastStrike.time < strikeTime ? lastStrike : null;
    // Keep the existing swat pose and wire format, including for secondary windows.
    const poseTime = job && (time - job.since) * (job.intercept ? swatTime / snapTime : 1);
    return job ? {job: {...job, elapsed: poseTime,
      struck: strike?.slot ?? null, strike_elapsed: strike ? time - strike.time : 0}, launched} : {};
  }

  return {advance, finish};
}

export function moveYarnPounce(job, actor, toy, scale, dt, bounds, reach = 35, takeoffPhase = 0.46, plantPhase = pouncePhase) {
  const plantTime=plantPhase*pounceDuration;
  const elapsed = job.elapsed;
  const lead = ballTravel(Math.max(0, pounceImpact - elapsed));
  const aim = {x: toy.x + toy.vx * lead, y: toy.y + toy.vy * lead};
  const angle = Math.atan2(aim.x - actor.x, aim.y - actor.y);
  if (elapsed < plantTime) {
    actor.yaw = wrapAngle(actor.yaw + clamp(wrapAngle(angle - actor.yaw), -6 * dt, 6 * dt));
  }
  if (elapsed < takeoffPhase * pounceDuration || elapsed > plantTime) return;
  const gap = distance(actor, aim) - reach * scale;
  if (gap <= 0) return;
  const step = Math.min(gap, 1040 * dt * scale, gap * dt / Math.max(0.035, plantTime - elapsed));
  Object.assign(actor, bounds(actor.x + Math.sin(angle) * step, actor.y + Math.cos(angle) * step));
  actor.speed = 0;
}

export function yarnPlayGuide(job, slot, actor, toy, cursor, scale, reach) {
  if (job?.slot !== slot || job.phase === 'stunt') return {};
  const approach = (point, gap) => {
    const length = distance(actor, point);
    if (length <= gap) return null;
    const step = Math.min(length - gap + 10 * scale, 300 * scale) / length;
    return {x: mix(actor.x, point.x, step), y: mix(actor.y, point.y, step)};
  };
  if (job.phase === 'seek') {
    const lead = job.free_play ? ballTravel(0.20) : 0;
    return {target: approach({x:toy.x + toy.vx * lead, y:toy.y + toy.vy * lead}, (reach ?? 39) * scale), face:toy};
  }
  if (job.phase === 'carry') return {target: approach(cursor, 108 * scale), face: cursor};
  if (job.phase === 'offer') return {face: cursor};
  if (job.phase === 'receive') {
    const travel = ballTravel(0.26);
    return {target: approach({x: toy.x + toy.vx * travel, y: toy.y + toy.vy * travel}, (reach ?? 33) * scale), face: toy};
  }
  return {face: job.phase === 'drop' ? null : toy};
}

export function yarnChaseGuide(actor, toy, slot, scale) {
  const lead = ballTravel(0.34);
  const x = toy.x + toy.vx * lead, y = toy.y + toy.vy * lead;
  const bearing = Math.atan2(actor.x - x, actor.y - y) + ((slot % 3) - 1) * 0.23;
  const gap = 85 * scale;
  return {face:toy, target:distance(actor, {x,y}) > gap + 18 * scale ?
    {x:x + Math.sin(bearing) * gap, y:y + Math.cos(bearing) * gap} : null};
}

export function yarnPlayPose(animal, pose, job, strike) {
  if (!playsBall(animal.species)) return pose;
  const ballStrike=animal.ballStrike ?? (animal.species === '猫' ? 'pawLeft' : animal.tap);
  if (strike !== null) {
    const progress = strike / strikeTime;
    const phase = mix(strikePhase, 1, progress);
    return animal.pose.lerp(pose, animal.sample(ballStrike, phase, pose.root.yaw),
      1 - smoothstep(0.45, 1, progress));
  }
  if (!job) return pose;
  const {phase, elapsed} = job;
  const interceptClip = animal.intercept;
  if (phase === 'pounce' && animal.clips[interceptClip]) {
    const progress = clamp(elapsed / pounceDuration);
    const action=animal.sampleKick?
      animal.sampleKick(progress,job.kickPhase??(pose.fx.stride?-pose.tail.phase/(2*Math.PI):.5),pose.root.yaw):animal.sample(interceptClip,progress,pose.root.yaw);
    return animal.pose.lerp(pose, action,
      smoothstep(0, 0.10, progress) * (1 - smoothstep(0.88, 1, progress)));
  }
  if (phase === 'lift' || phase === 'drop') {
    const progress = elapsed / (phase === 'lift' ? pickupDuration : 0.64);
    if (phase === 'lift' && animal.clips.pickup) return animal.sample('pickup', progress, pose.root.yaw);
    if (pose.tongue) {
      pose.tongue.grip = yarnCarryWeight(job);
      pose.tongue.extend = 1 - smoothstep(0.15, 0.42, elapsed);
      pose.face.open = 0.32 * pose.tongue.extend;
      return pose;
    }
    const dip = smoothstep(0, 0.42, progress) * (1 - smoothstep(0.62, 1, progress));
    const pickup = animal.sample(animal.species === '猫' ? 'eat' : ballStrike, animal.species === '猫' ? 0.5 : 0.48, pose.root.yaw);
    if (pickup.mouth) pickup.mouth.open = phase === 'lift' && progress < 0.48 ? 0.13 : 0.03;
    return animal.pose.lerp(pose, pickup, dip);
  }
  if (phase === 'swat') {
    const progress = Math.min(strikePhase, elapsed * strikePhase / swatTime);
    return animal.pose.lerp(pose, animal.sample(ballStrike, progress, pose.root.yaw),
      smoothstep(0, 0.18, elapsed));
  }
  if (phase === 'carry') {
    if (pose.tongue) {
      pose.tongue.extend = pose.tongue.grip = 1;
      pose.face.open = 0.32;
    } else if (pose.mouth) pose.mouth.open = 0.15;
    else if (pose.face) pose.face.open = 0.14;
  }
  return pose;
}

export function createYarnPoseLayer() {
  const layer = createPoseLayer();
  let kickPhase,lastKickTime;
  return (animal, pose, dt, actor, scale, job, strike, contact, sample = yarnPlayPose) => {
    const phase = job?.phase;
    if(phase==='pounce'&&animal.sampleKick){
      // Jobs arrive as fresh snapshots. Retain the entry step on this
      // player's layer instead of reselecting a leg as the actor brakes.
      if(kickPhase==null||job.elapsed<lastKickTime)kickPhase=actor.gaitPhase??actor.progress??.5;
      lastKickTime=job.elapsed;
      job={...job,kickPhase:job.kickPhase??kickPhase};
    }else kickPhase=undefined;
    const key = strike != null ? 'strike' : animatedPhases.has(phase) ? phase : null;
    return layer.apply(animal, pose, dt, key, base =>
      aimTongue(sample(animal, base, job, strike ?? null), actor, contact, scale));
  };
}

export const carriedBallScale = 0.39;

export function yarnInMouth(animal, pose) {
  const rig = animal.solve(pose);
  if (pose.tongue) return frogBite(rig);
  const cat = Boolean(rig.faceAxes);
  const head = cat ? rig.head : rig.joints.mouth ?? rig.joints.bill;
  const axes = cat ? rig.faceAxes : rig.axes.head;
  const forward = cat ? 20.0 * rig.headSize : rig.joints.mouth ? 1.5 : 7.2;
  const down = cat ? 4.6 * rig.headSize : 1.7;
  // The lips hold the top edge. The ball hangs below the bite in screen space.
  const biteX = head.x + axes.nose.x * forward - axes.up.x * down;
  const biteY = head.y + axes.nose.y * forward - axes.up.y * down;
  // In profile the near cheek is in front of the bite, even when the nose still faces slightly forward.
  return {x: biteX, y: biteY + 8.0, behind: axes.nose.z < 0.32};
}

export function yarnCarryWeight(job) {
  if (job?.phase === 'carry') return 1;
  if (job?.phase === 'lift' && job.elapsed >= grabTime) return smoothstep(grabTime, pullTime, job.elapsed);
  if (job?.phase === 'drop') return 1 - smoothstep(0.20, 0.64, job.elapsed);
  return null;
}
