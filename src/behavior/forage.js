import {clamp,wrapAngle} from '../engine/math.js';
import {aimTongue} from '../animals/frog/tongue.js';

export function createForaging(id) {
  let current, since, contact, cooldown = 0, shelterUntil = 0;
  function prepare(habitat, actor, species, world, available) {
    const {simTime,scale} = world;
    if (!available || !habitat) {
      current = contact = null;
      shelterUntil = 0;
      return null;
    }
    const offer = habitat.inspect(id,species,actor,scale);
    if (simTime < shelterUntil) return {score:0.74, home:offer.home, hidden:true};
    if (!offer.goal || simTime < cooldown) return {score:0, home:offer.home};
    if (current && simTime - since > 8) {
      current = contact = null;
      cooldown = simTime + 3;
      return {score:0, home:offer.home};
    }
    return {...offer, score:offer.item ? 0.58 : offer.distance > 26 ? 0.44 : 0};
  }

  function advance(offer, actor, species, world, habitat, chosen, escaping) {
    const {simTime,scale} = world;
    if (escaping && offer?.home && Math.hypot(actor.x - offer.home.x,actor.y - offer.home.y) < 26 * scale) {
      shelterUntil = simTime + 1.8;
    }
    if (!chosen || !offer?.score) {
      current = contact = null;
      return null;
    }
    if (offer.hidden) return {active:true,hidden:true,home:offer.home,remaining:shelterUntil - simTime};
    const {goal, distance} = offer;
    if (current !== goal.id) {
      current = goal.id;
      since = simTime;
      contact = null;
    }
    const reach = species === '青蛙' ? 64 : 35;
    const returning = goal.kind === 'home';
    const guide = {active:true, face:goal, carrying:returning && Boolean(offer.item)};
    if (distance > (returning ? 21 : reach)) {
      guide.target = goal;
      contact = null;
      return guide;
    }
    if (!offer.item) return guide;
    const angle = Math.atan2(goal.x - actor.x, goal.y - actor.y);
    if (actor.speed > 10 * scale || !returning && Math.abs(wrapAngle(angle - actor.yaw)) > 0.46 && distance > 6) {
      contact = null;
      return guide;
    }
    contact ??= simTime;
    guide.reach = clamp((simTime - contact) / 0.32);
    if (guide.reach >= 1) {
      habitat.submit(id,species,offer,distance);
      current = contact = null;
      cooldown = simTime + 0.38;
      if (returning) shelterUntil = simTime + 1.6;
    }
    return guide;
  }
  return {prepare,advance};
}

export function foragePose(pose, actor, species, guide, scale) {
  if (guide.carrying) pose.face.puff = 0.86;
  if (!guide.reach) return;
  const weight = guide.reach;
  if (species === '青蛙') {
    pose.face.open = weight;
    pose.tongue.extend = weight ** 3;
    aimTongue(pose, actor, guide.face, scale);
  } else if (species === '仓鼠') {
    pose.face.puff = guide.carrying ? 1 - weight : weight;
    pose.head.pitch += 0.25 * weight;
  } else {
    pose.head.pitch += 0.53 * weight;
    pose.head.y -= 8 * weight;
    if (species === '鸭') pose.face.open = weight;
  }
}
