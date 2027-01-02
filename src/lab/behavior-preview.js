import {applySinged} from '../behavior/antics/surprises.js';
import {createPreview} from '../app/antics-preview.js';
import {createBrain} from '../behavior/brain.js';
import {passiveSignals,readParameters} from '../behavior/graph.js';
import {createIdleDraw} from '../behavior/sequences.js';
import {motions,rules,triggers} from '../behavior/graph-catalog.js';
import {createMotionPlayer} from '../behavior/motion-player.js';
import {createDesktopRoutine} from '../desktop/routine.js';
import {createDesktopActions} from '../desktop/actions.js';

export const tests = {
  greeted:['向它打招呼','chat'], pursued:['追它','walk'], scorched:['熏黑它','star'],
  typingStart:['开始打字','user'], musicStart:['播放音乐','music']
};

// Only pose previews have substitutes. Decisions, clocks and action tracks use
// the draft graph and a private simulation clock, never the live desktop pet.
const native = {
  hideout:'loading',cushion:'knead',kibble:'eat',fountain:'drink',bounceMat:'jump',runningWheel:'run',
  bicycle:'walk',bubbleTub:'wash',typingOverload:'loading',rebound:'roll',airBump:'roll',bowling:'roll',
  circle:'walk',watch:'loading',answer:'croak',settle:'sit',antic:'jump',
  rest:'sleep',beg:'beg',food:'eat',forage:'eat',mouse:'walk',wander:'walk',explore:'walk',
  retreat:'run',pursue:'run',trail:'walk',chase:'run',evade:'run',intercept:'pawLeft',
  social:'meow',greet:'meow',accompany:'sit',music:'purr360',doze:'sleep',purr:'pet',
  look:'loading',observe:'loading',type:'knead',tap:'pawLeft',fly:'fly',quickWag:'wag',fireYawn:'yawn'
};
export function previewPose(animal,result) {
  const clips=animal.clips;
  const rule=rules[result.rule];
  const first=native[result.rule];
  const basic=first==='meow' ? animal.call : first;
  const sequence=rule?.sequence ?? [basic && clips[basic] ? basic : rule?.spec && clips.trick ? 'trick' : 'idle'];
  const scene=rule?.spec && !result.steps.length ? createPreview(result.rule) : null;
  let elapsed=0,frame;
  const player=createMotionPlayer(motions[animal.species]);
  // Only motions on the input path precede the native pose. Sibling effects
  // (for example, fire while greeting) still start with it.
  const path=new Map(result.route?.track.map(n=>[n.id,n]));
  const before=new Set();
  for(let n=path.get('action_'+result.rule);n;n=path.get(n.from))before.add(n.id);
  let duration=0,lead=0;
  for (const {node,offset} of result.steps) {
    const item=player.schedule(node,offset-node.delay);
    duration=Math.max(duration,item.end);
    if(before.has(node.id))lead=Math.max(lead,item.end);
  }
  const hasFire=result.rule==='fireYawn' || result.steps.some(s=>s.node.clip==='fire');
  const length=sequence.reduce((n,id)=>n+clips[id].duration,0);
  const nativeDuration=sequence.length>1?length:Math.min(length,3.6);
  duration=Math.max(duration,lead||!result.steps.length||sequence.length>1?lead+nativeDuration:0,1.65);
  if (result.soot) duration=Math.max(duration,3);
  function sample(t) {
    let local=Math.max(0,t-lead), clip=sequence[0];
    for (const id of sequence) {
      clip=id;
      if (id===sequence.at(-1) || local<clips[id].duration) break;
      local-=clips[id].duration;
    }
    const def=clips[clip];
    const yaw=hasFire?-1.42:clip==='walk'||clip==='run'?-0.9:-0.32;
    const q=def.loop ? (local/def.duration)%1 : Math.min(1,local/def.duration);
    if(scene) {
      while(elapsed<=t) {
        frame=scene.advance(1/60);
        elapsed+=1/60;
      }
      if(frame?.animal.species===animal.species)return frame.pose;
    }
    let base=animal.sample(clip,q,yaw);
    if(lead && t<lead+.2){
      const idle=animal.sample('idle',t%1,yaw);
      base=t<=lead?idle:animal.pose.lerp(idle,base,(t-lead)/.2);
    }
    const pose=player.apply(animal,base,t);
    if (result.soot) applySinged(pose,animal.species,t,Math.max(0,1-t),3);
    return pose;
  }
  return {duration,sample,hasFire};
}

export function audition(route) {
  const steps=[],cursors=new Map();
  for (const node of route.track) {
    let end=cursors.get(node.from) ?? 0;
    if (node.type==='motion') {
      const offset=end+node.delay;
      steps.push({node,offset});
      end=offset+motions[route.scope][node.clip].duration/(node.rate??1);
    }
    cursors.set(node.id,end);
  }
  return {route,steps,rule:route.rule,label:'试播 · '+route.name};
}

export function createSimulation(animal,compiled,entries,random=Math.random) {
  const species=animal.species;
  let time=0,elapsed=0,walking=0,steps=[],busy=false;
  const gate=compiled.createGate(random,0,(node,item)=>steps.push({node,offset:item.start-time}));
  const brain=createBrain(null,compiled,random,gate);
  const routine=createDesktopRoutine(random);
  const actions=createDesktopActions(random,compiled,gate);
  const manualDraw=createIdleDraw(species,compiled,random);
  const traits={lazy:0.5,talkative:0.6,curiosity:0.7,agility:0.5,shyness:0.25,clingy:0.6};
  const byRule=id=>entries.find(e=>e.rule===id);
  function facts(signal) {
    // Short repeatable phases make needs and recovery visible in the lab.
    const phase=elapsed%46;
    const tired=!signal && phase>=22 && phase<28;
    const hungry=!signal && phase>=35 && phase<40;
    const actor={speed:walking?30:0,clip:walking?'walk':'idle',runFatigue:tired?0.86:0.15,runTired:tired,restTime:time};
    const social={available:signal==='greeted',meeting:signal==='greeted',invited:signal==='invitation'};
    const care={energy:tired?0.17:0.81,hunger:hungry?0.08:0.8,canBeg:true,affinity:0.75};
    const working=signal==='typingStart', music=signal==='musicStart';
    const peers=[{greeting_to:signal==='greeted'?0:null,pursuing:signal==='pursued'?'self':null}];
    const input={time,species,actor,traits,care,social,scale:1,working,music,cling:0.9,cue:signal?time:undefined,
      companions:{scores:{retreat:signal==='pursued'?0.96:0}},rest:{canRest:tired}};
    const params={...readParameters(input),...passiveSignals(peers,0,'self',signal==='scorched'),time,candidates:brain.candidates};
    return {input,params};
  }
  function advance(dt,signal) {
    time+=dt;
    elapsed+=dt;
    steps=[];
    const {input,params}=facts(signal);
    gate.advance(time,params);
    const before=brain.state.intent;
    const intent=brain.decide(input).intent;
    let id;
    if (intent!=='idle' && (before!==intent || signal)) {
      id=intent;
      if (id==='social') {
        if(gate.test('greet',params,time))gate.emit(id,time,params);
        else id=undefined;
      }
    }
    if (input.music && gate.test('music',params,time)) id='music';
    if (intent==='idle' && !signal) {
      const previous=routine.inspect().activity;
      const mode=routine.advance(dt,{performing:actions.playing,driven:gate.driven,
        arrived:walking>1.6,allow:key=>gate.test(key,params,time)});
      walking=mode==='wander'?walking+dt:0;
      if (mode!==previous && mode!=='rest') {
        if(actions.playing) actions.reset();
        id=mode;
        busy=false;
      }
      if (mode==='rest') {
        const cue=actions.advance(dt,animal,true,()=>params);
        if (cue==='follow') busy=false;
        else if (cue && !busy) {id='clip_'+cue;busy=true;}
      }
    }
    const special=entries.find(e=>!e.rule && steps.some(s=>e.track.includes(s.node)));
    const route=special ?? (id && byRule(id)) ?? (signal && entries.find(e=>e.driver?.trigger===signal || e.trigger===signal));
    if (!signal && !route && !steps.length) return;
    const prefix=signal?triggers[signal][0]+' → ':'自动 · ';
    const label=steps.length ? steps.map(s=>motions[species][s.node.clip].name).join('、') :
      rules[id]?.name ?? (signal==='scorched'?'熏黑效果':'未触发动作');
    return {route,steps,rule:id,soot:signal==='scorched',signal,label:prefix+label};
  }
  return {advance,draw() {
    steps=[];
    time+=0.01;
    const {params}=facts();
    manualDraw.draw(gate,params,time);
    const {last,remaining}=manualDraw.inspect();
    if(!last)return;
    const route=last.name?entries.find(r=>r.track.some(n=>n.id===last.ticket)):byRule(last.output??last.ticket);
    return {route,rule:last.name?undefined:last.output,steps,skip:!last.output,label:'抽到'+(last.name??rules[last.ticket].name)+
      (last.output?' · 本轮剩 '+remaining+' 个':' · 未通过，跳过')};
  },inject(signal) {
    // Release the previous rising edge even when automatic playback is paused.
    gate.player.clear();
    time+=.001;
    const {input,params}=facts();
    gate.advance(time,params);
    brain.decide({...input,cue:time});
    return advance(0.01,signal);
  }};
}
