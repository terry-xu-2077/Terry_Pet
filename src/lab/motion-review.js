import {drawPlayground} from '../playground/draw.js';
import {pouncePhase} from '../toys/ball.js';
import {kickBallPosition} from '../animals/companions/kick-ball.js';
import {tintedCoat} from '../desktop/camouflage.js';
import {readCoat} from '../animals/coat-colors.js';
import {smoothstep} from '../engine/math.js';
import {animals} from '../animals/catalog.js';
import {riders,stationTime} from '../behavior/antics/bicycle.js';
import {roleMotion,rolePose} from '../behavior/antics/choreography.js';
import {planVisit} from '../behavior/antics/furniture.js';
import {drawFurniture} from '../desktop/furniture-draw.js';

const el=id=>document.getElementById(id);
const groups=[
  ['浣熊与伙伴','raccoon','shiba','siamese'],['花园小队','crab','snail','bee'],
  ['爬宠小队','gecko','chameleon','turtle'],['羽毛与鳞片','chick','cockatiel','cornSnake'],
  ['长耳朵与短尾巴','rabbit','lamb','dino'],['小短腿','corgi','dachshund','poodle'],
  ['大耳朵','retriever','beagle','dalmatian'],['尖耳朵','borderCollie','husky','shiba']
];
const modes={signature:'招牌动作',idle:'看表情',walk:'走路',run:'奔跑',rollForward:'前滚',roll:'后滚',kick:'恐龙踢球',sleep:'入睡',camouflage:'环境伪装',bicycle:'单车兜风'};
let mode='signature',clock=0,playing=true,prev=performance.now(),dirty=true;
const byId=id=>animals.find(a=>a.id===id);
const slots=[0,1,2].map(i=>{
  const card=document.createElement('article');
  card.innerHTML='<div class="line"><select aria-label="第'+(i+1)+'只宠物"></select><span></span></div><canvas width="720" height="636"></canvas>';
  el('trio').append(card);
  const select=card.querySelector('select');
  select.onchange=()=>{clock=0;dirty=true;};
  return {select,caption:card.querySelector('span'),ctx:card.querySelector('canvas').getContext('2d')};
});
for(const [i,g] of groups.entries()) el('group').add(new Option(g[0],i));
function reset(keep=false) {
  const bike=mode==='bicycle',group=groups[+el('group').value];
  const camo=mode==='camouflage',kick=mode==='kick';
  el('group').disabled=bike||camo||kick;
  el('angle').disabled=bike;
  for(const [i,{select}] of slots.entries()){
    const id=keep?select.value:group[i+1];
    select.replaceChildren();
    for(const a of animals) if(!bike||riders.has(a.species)) select.add(new Option(a.label,a.id));
    select.disabled=camo||kick;
    select.value=kick?'dino':camo?'chameleon':bike?['raccoon','corgi','siamese'][i]:id;
  }
  for(const b of document.querySelectorAll('nav button')) b.setAttribute('aria-pressed',String(b.value===mode));
  el('tip').textContent=bike?'从上车到停车，三位骑手走同一条路线。换只宠物看看转弯时的重心变化。':
    '可以单独切换每只宠物。拖动进度条停在任意时刻，用角度滑块观察侧面和背面。';
  if(kick) el('tip').textContent='左右腿同步对照，第三栏为侧面。拖动时间轴检查后摆、触球和收腿。';
  if(camo) el('tip').textContent='三只变色龙分别取卡片底色。停留后渐变，起步时恢复原花色。桌面版开启智能避让后会在宠物周围取色。';
  clock=0;dirty=true;
}
for(const [id,name] of Object.entries(modes)) {
  const b=document.createElement('button');
  b.value=id;b.textContent=name;
  b.onclick=()=>{
    const keep=!['bicycle','camouflage','kick'].includes(mode)&&!['bicycle','camouflage','kick'].includes(id);
    mode=id;
    if(mode==='run'||mode==='walk'||mode==='camouflage') el('angle').value=75;
    if(mode==='roll'||mode==='rollForward') el('angle').value=90;
    if(mode==='kick') el('angle').value=32;
    if(mode==='idle') el('angle').value=0;
    reset(keep);
  };
  document.querySelector('nav').append(b);
}
el('group').onchange=()=>reset();
function play(value){playing=value;el('play').textContent=playing?'暂停':'播放';dirty=true;}
el('play').onclick=()=>play(!playing);
el('step').onclick=()=>{play(false);clock=(clock+1/30)%6;};
el('timeline').oninput=()=>{play(false);clock=+el('timeline').value*0.006;};
el('angle').oninput=el('debug').onchange=()=>{dirty=true;};
const p={x:45,y:190,yaw:1.55,scale:1},station=planVisit(p,{id:'bicycle',x:180,y:190,scale:1});
function draw(slot) {
  const {select,caption,ctx}=slot;
  const a=byId(select.value);
  let decoration,pose,x=180,y=244,k=3.1,label;
  ctx.setTransform(2,0,0,2,0,0);
  ctx.clearRect(0,0,360,318);
  if(mode==='kick'){
    const i=slots.indexOf(slot);
    const key=i===1?'kickRight':'pounce';
    const yaw=(i===2?90:Number(el('angle').value))*Math.PI/180;
    const q=clock/a.clips[key].duration%1;
    const travel=Math.max(0,q-pouncePhase)*92;
    k=2.11;x=176;y=227;
    const toy=kickBallPosition(a,key,yaw,x,y,k,travel);
    const label=i===2?'侧面':i===1?'右腿':'左腿';
    caption.textContent=label+' · '+(q<.4?'助跑':q<.573?'后摆':q<pouncePhase?'前踢':q<.758?'触球':'收腿');
    drawPlayground(ctx,{animal:a,actor:{x,y},pose:a.sample(key,q,yaw),
      world:{scale:k,toy,dragId:null}},el('debug').checked);
    return;
  }
  if(mode==='camouflage') {
    const tone=slot.tone??=getComputedStyle(ctx.canvas.parentElement).backgroundColor.match(/\d+/g).slice(0,3).map(Number);
    const t=smoothstep(1.25,2.65,clock)*(1-smoothstep(4.5,4.98,clock));
    const colors=tintedCoat(readCoat(a.id),tone,t);
    if(slot.tint!==colors.join()) {
      slot.tint=colors.join();
      slot.layer=Object.assign((_s,_r,m)=>m,{skin:a.createSkin(colors)});
    }
    decoration=slot.layer;
    const moving=clock>4.5;
    label=moving?'起步恢复':clock<1.25?'等待伪装':clock<2.65?'正在变色':'融入环境';
    pose=a.sample(moving?'walk':'idle',moving?(clock-4.5)/1.5:clock/4.5,Number(el('angle').value)*Math.PI/180);
    k=2.92;x=192;
  } else if(mode==='bicycle') {
    const end=stationTime(station);
    const u=clock<1?clock*station.arrive-station.arrive:clock<5?(clock-1)*end/4:end+clock-5;
    const t=station.arrive+u;
    const r=roleMotion({id:'bicycle',station,cast:[{...p,species:a.species}],t},0);
    x=r.x;y=r.y+12;k=1;
    pose=rolePose(a,r,t);
    drawFurniture(ctx,'bicycle',station.x,station.y+12,1,u,false,end);
    label=u<0?'走近':u<0.34?'上车':u<end-.34?'骑行':u<end?'刹车':'下车';
  } else {
    const key=mode==='signature'?['trick','wag','peck','yawn','wash','dance','croak','stuff',a.call,'idle'].find(id=>a.clips[id]):
      a.clips[mode]?mode:mode==='run'&&a.clips.jog?'jog':a.clips.walk?'walk':'idle';
    const clip=a.clips[key];
    label=clip.label;
    const q=clock/clip.duration;
    pose=a.sample(key,q%1,Number(el('angle').value)*Math.PI/180);
    if(a.id==='dino' && key==='yawn') {k=1.6;x=150;}
    if(a.id==='chameleon' && key==='trick') k=2.25;
    if(a.id==='cornSnake') k=2.6;
    if(a.id==='crab') k=2.78;
    if(a.species==='犬'||a.id==='raccoon') {k=2.48;x=190;}
    if(key==='roll'||key==='rollForward'){
      const yaw=Number(el('angle').value)*Math.PI/180;
      const travel=(key==='rollForward'?1:-1)*(smoothstep(.06,.96,q%1)-.5);
      k=1.48;
      x=180+174*travel*Math.sin(yaw);
      y=212+88*travel*Math.cos(yaw);
    }
  }
  if(caption.textContent!==label) caption.textContent=label;
  a.draw(ctx,x,y,k,pose,el('debug').checked,decoration);
}
function loop(now) {
  if(playing) {clock=(clock+Math.min(0.1,(now-prev)/1000)*Number(el('rate').value))%6;dirty=true;}
  prev=now;
  if(dirty) {
    for(const slot of slots) draw(slot);
    el('timeline').value=clock/0.006;
    el('time').textContent=clock.toFixed(2)+' s';
    dirty=false;
  }
  requestAnimationFrame(loop);
}
reset();
requestAnimationFrame(loop);
