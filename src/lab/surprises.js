import {sceneDuration} from '../behavior/antics/surprises.js';
import {furniture} from '../behavior/antics/furniture.js';
import {el} from '../app/dom.js';
import {ensemblePreview,drawEnsemble} from '../app/ensemble-preview.js';
import {createJournal} from '../behavior/antics/journal.js';

// Rehearse with disposable state, without touching the desktop journal.
export function installSurprises(lab) {
  const dialog=el('surprises'), choice=el('surpriseChoice');
  const canvas=dialog.querySelector('canvas'), ctx=canvas.getContext('2d');
  for (const [id,item] of Object.entries(furniture)) choice.add(new Option(item.label+' · '+item.name,id));
  const host=el('surpriseHost'), guest=el('surpriseGuest');
  let frame,wasPaused;
  function replay() {
    cancelAnimationFrame(frame);
    const pouch=choice.value==='cheekPouch';
    const ride=choice.value==='bicycle';
    el('rideOptions').hidden=!ride;
    el('rideClock').textContent='';
    el('surprisePair').hidden=!pouch;
    dialog.querySelector('p').textContent=pouch ?
      '鼓腮时点击'+host.value+'就能救出同伴。这次试演会在 5 秒后自动吐出。' :
      choice.value==='bicycle' ? '单击桌面单车可邀请宠物骑行 30–60 秒。每次出发会轮换路线，最后骑回原处。' :
      choice.value==='fireYawn' ? '看看离火焰远近不同的两只小家伙。烟灰会在 5 秒内消退。' :
      '在桌面纸箱里取出'+furniture[choice.value].label+'，拖动摆放，点击邀请宠物使用。';
    const world={width:460,height:196,scale:1,simTime:0};
    if(ride) world.rideArea=()=>({kind:el('rideKind').value,bounds:{left:36,right:424,top:65,bottom:181}});
    const preview=ensemblePreview(choice.value,world,createJournal({random:()=>0}),[host.value,guest.value]);
    let last=performance.now(),active=false;
    function tick(now) {
      const state=preview.advance(Math.max(0,Math.min(0.1,(now-last)/1000))*(ride?Number(el('rideRate').value):1));
      if(ride && state.scene) el('rideClock').textContent=Math.floor(state.scene.t)+' / '+Math.ceil(sceneDuration(state.scene))+' 秒';
      last=now;
      ctx.setTransform(2,0,0,2,0,0);
      ctx.clearRect(0,0,460,196);
      drawEnsemble(ctx,state);
      canvas.style.cursor=state.actor.holding?'pointer':'default';
      if (state.scene) active=true;
      else if (active) {
        if(ride) el('rideClock').textContent='已停好';
        return;
      }
      frame=requestAnimationFrame(tick);
    }
    canvas.onpointerdown=e=>{
      const rect=canvas.getBoundingClientRect();
      const x=(e.clientX-rect.left)*460/rect.width, y=(e.clientY-rect.top)*196/rect.height;
      if (pouch && Math.hypot(x-108,y-105)<49) preview.spit();
    };
    tick(last);
  }
  el('surpriseDemo').onclick=()=>{
    wasPaused=lab.paused();
    lab.pause(true);
    dialog.showModal();
    replay();
  };
  el('rideKind').onchange=replay;
  host.onchange=guest.onchange=choice.onchange=el('playSurprise').onclick=replay;
  el('endSurprise').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    cancelAnimationFrame(frame);
    lab.pause(wasPaused);
  };
}
