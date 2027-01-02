import {interactionFor} from './interactions.js';
import {smoothstep} from '../engine/math.js';
import {applyFireEffect} from './antics/surprises.js';

// Pose channels differ between the quadruped, duck, frog and hamster rigs.
const groups = {
  head:['头部和表情','head','eyes','face','mouth','earL','earR','tongue'],
  neck:['头部姿势','head'], eyes:['眼睛','eyes','face.blink'],
  mouth:['嘴部','mouth','face.open','face.puff','tongue'],
  ears:['耳朵','earL','earR','face.earFold'],
  body:['躯干和步态','root','body','pelvis','chest','shadow','legBL','legBR','legFL','legFR','leftHand','rightHand','leftFoot','rightFoot','feet','legs'],
  arms:['前肢','legFL','legFR','leftHand','rightHand'],
  legs:['后肢和脚','legBL','legBR','leftFoot','rightFoot','feet','legs'],
  wings:['翅膀','leftWing','rightWing','leftTip','rightTip'], tail:['尾巴','tail'],
  fx:['动作自带效果','fx','water']
};
export function layerChoices(animal) {
  const pose = animal.pose.rest();
  const options = {full:'全身'};
  for (const [key,[name,...parts]] of Object.entries(groups)) {
    if (parts.some(part => {
      const [group,channel] = part.split('.');
      return pose[group] && (!channel || channel in pose[group]);
    })) options[key] = name;
  }
  return options;
}
function combine(animal,pose,sample,weight,layer) {
  const mixed = animal.pose.lerp(pose,sample,weight);
  if (!layer || layer === 'full') return mixed;
  const out = {...pose};
  for (const part of groups[layer].slice(1)) {
    const [group,channel] = part.split('.');
    if (!mixed[group]) continue;
    if (!channel) out[group] = mixed[group];
    else if (channel in mixed[group]) out[group] = {...out[group],[channel]:mixed[group][channel]};
  }
  return out;
}

// A private timeline per pet. Clips change the pose, never the underlying
// steering, ball ownership, feeding, or the rules that allow an interaction.
export function createMotionPlayer(catalog, onSchedule, publish) {
  const active = new Map();
  let clip, burst, contact;
  function schedule(node,time,previous,context) {
    const start = (previous ? previous[node.start === 'with' ? 'start' : 'end'] : time) + node.delay;
    const end = start + catalog[node.clip].duration/(node.rate ?? 1);
    // Do not restart a long clip every frame or accumulate stale timed pulses.
    const current = active.get(node.id);
    if (current?.end > time) return current;
    const item = {start,end,clip:node.clip,layer:node.layer,rate:node.rate ?? 1};
    const interaction=interactionFor(node);
    if(interaction)Object.assign(item,{interaction,sender:context?.from,depth:context?.depth??0});
    active.set(node.id,item);
    onSchedule?.(node,item);
    return item;
  }
  function apply(animal,base,time,blocked = false) {
    clip = burst = contact = undefined;
    let pose = base, fire;
    for (const [id,item] of active) {
      if (time >= item.end) {
        if(!blocked && item.started && item.interaction?.when==='end')publish?.(item,time);
        active.delete(id); continue;
      }
      if (blocked || time < item.start) continue;
      item.started=true;
      if(item.interaction?.when==='start')publish?.(item,time);
      if (item.clip === 'fire') { fire = item; continue; }
      const elapsed = time-item.start;
      if (item.clip === 'openJaw') {
        const key = pose.mouth ? 'mouth' : 'face';
        const open = 0.9*smoothstep(0,0.16,Math.min(elapsed,item.end-time)*item.rate);
        pose = {...pose,[key]:{...pose[key],open:Math.max(pose[key].open,open)}};
        continue;
      }
      const sample = animal.sample(item.clip,elapsed/(item.end-item.start),base.root.yaw);
      if (item.clip === 'yawn') {
        // The legacy preview clip also contains a jet. Only a fire node emits it here.
        sample.fx.jet = sample.fx.reach = 0;
      }
      const blend = smoothstep(0,0.14,Math.min(elapsed,item.end-time));
      pose = combine(animal,pose,sample,blend,item.layer);
      clip = item.clip;
    }
    if (fire) {
      pose = {...pose,fx:{...pose.fx}};
      applyFireEffect(pose,(time-fire.start)*fire.rate);
      burst = fire.start;
      contact={event:fire.interaction.event,depth:fire.depth+1};
    }
    return pose;
  }
  return {schedule,apply,clear:()=>active.clear(),get clip() {return clip;},get burst() {return burst;},get contact(){return contact;}};
}
