import {el} from '../app/dom.js';
import {animals} from '../animals/catalog.js';
import {species} from '../behavior/graph-catalog.js';
import {speciesGraphs} from '../behavior/graph.js';
import {senses} from '../behavior/interactions.js';
import {createPlayground} from '../playground/scene.js';

// Two independent brains. Both read the previous frame's snapshots; no pet
// runs the other's reactions, and a reply cannot recurse in the same turn.
export function createPractice(){
  const canvas=el('playground'),ctx=canvas.getContext('2d');
  const tags=[el('nameA'),el('nameB')],stories=el('stories');
  const controls=Array.from(el('school').querySelectorAll('.pickPet'));
  const scale=1.85;
  let pets=[],running=true,last=0,clock=0,resolveGraph,active=0;
  const kinds=()=>tags.map(tag=>tag.value);
  function control(index){
    active=index;
    const kind=tags[index].value;
    controls.forEach((button,i)=>{
      button.setAttribute('aria-pressed',String(i===active));
      button.setAttribute('aria-label','控制第'+(i+1)+'只宠物 · '+tags[i].value);
      tags[i].classList.toggle('active',i===active);
    });
    el('commandPet').textContent='让'+kind;
    el('spitFire').hidden=kind!=='小恐龙';
  }
  tags.forEach((tag,i)=>{
    for(const kind of species)tag.add(new Option(kind,kind));
    controls[i].onclick=()=>control(i);
    tag.onchange=()=>{
      const before=pets[i];
      pets[i]=makePet(tag.value,i,before.actor);
      tell(before.animal.species+' 换成了 '+tag.value);
      control(active);
      draw();
    };
  });
  const seen=new WeakSet();
  function tell(text){
    const line=document.createElement('li'),time=document.createElement('time');
    time.textContent=Math.floor(clock/60)+':'+String(Math.floor(clock%60)).padStart(2,'0');
    line.append(time,text);
    stories.prepend(line);
    while(stories.children.length>4)stories.lastChild.remove();
  }
  function pause(value){
    running=!value;
    el('pausePlay').textContent=running?'Ⅱ 暂停':'▶ 继续';
  }
  function makePet(kind,i,position){
    const animal=animals.find(a=>a.species===kind);
    const scene=createPlayground({autonomous:true,allowIdleSleep:false,observerId:'pet'+i,resolveGraph,
      care:{hunger:.8,energy:.8,affinity:.75}});
    scene.switchAnimal(animal);
    scene.resize(740,368,scale,232,288,{petMargin:138});
    scene.selectMode('follow');
    const {x,y,yaw}=position??{x:i?486:254,y:266,yaw:i?-1.38:1.38};
    Object.assign(scene.actor,{x,y,yaw});
    scene.setPersonality({...animal.personality,curiosity:.85});
    return scene;
  }
  function open(graphs,kind){
    resolveGraph=speciesGraphs(graphs);
    tags[0].value=kind;
    if(!pets.length||tags[1].value===kind)tags[1].value=kind==='小恐龙'?'猫':'小恐龙';
    active=0;
    reset();
  }
  function reset(){
    clock=0;
    pause(false);
    stories.replaceChildren();
    pets=kinds().map((kind,i)=>makePet(kind,i));
    control(active);
    tell(kinds().join(' 和 ')+' 在草地上碰面了');
    draw();
  }
  function draw(){
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,740,368);
    const order=pets[0].actor.y<=pets[1].actor.y?[0,1]:[1,0];
    const width=canvas.clientWidth;
    const gap=(tags[0].offsetWidth+6)*740/width;
    const xs=pets.map(p=>p.actor.x);
    // Keep both menus reachable even when pets meet or cross paths.
    if(Math.abs(xs[1]-xs[0])<gap){
      const left=xs[0]<=xs[1]?0:1;
      const center=Math.max(gap,Math.min(740-gap,(xs[0]+xs[1])/2));
      xs[left]=center-gap/2;
      xs[1-left]=center+gap/2;
    }
    for(const i of order){
      const {actor,animal,pose}=pets[i];
      animal.draw(ctx,actor.x,actor.y,scale,pose);
      controls[i].style.left=actor.x/7.4+'%';
      controls[i].style.top=actor.y/3.68+'%';
      controls[i].style.zIndex=i===order[1]?2:1;
      tags[i].style.left=xs[i]/7.4+'%';
      tags[i].style.top='min('+(actor.y+13)/3.68+'%, 100% - 32px)';
    }
  }
  function step(dt){
    const points=pets.map((scene,i)=>scene.peerSnapshot(i));
    clock+=dt;
    for(const [i,scene] of pets.entries()){
      scene.advance(dt,{slot:i,companions:[points[1-i]],allowBallPlay:false,socializing:true});
      for(const item of scene.history.slice().reverse()){
        if(seen.has(item))continue;
        seen.add(item);
        const played=item.targets.join('、');
        tell(tags[i].value+' · '+item.label+' → '+(played||'这次没出招'));
      }
      if(scene.pose.fx?.soot&&!points[i].hidden&&!scene.wasSinged)tell(tags[i].value+' 被火焰熏黑了');
      scene.wasSinged=!!scene.pose.fx?.soot;
    }
  }
  function frame(t){
    requestAnimationFrame(frame);
    const delta=Math.min(.09,(t-last)/1000);
    if(delta<1/45)return;
    last=t;
    if(!running||document.hidden||!pets.length||!el('school').open)return;
    const slices=Math.ceil(delta*60);
    for(let i=0;i<slices;i++)step(delta/slices);
    draw();
  }
  function trigger(event){
    pause(false);
    const scene=pets[active],target=pets[1-active];
    const {x,y}=scene.actor;
    if(event===senses.greeted&&scene.animal.call)scene.selectMode(scene.animal.call);
    tell(scene.animal.species+(event===senses.greeted?' 向 '+target.animal.species+' 打招呼':' 追 '+target.animal.species));
    target.receive({event,from:'pet'+active,x,y,depth:0});
  }
  function flame(){
    pause(false);
    const scene=pets[active],target=pets[1-active];
    scene.actor.yaw=Math.atan2(target.actor.x-scene.actor.x,target.actor.y-scene.actor.y);
    // Manual stimulus uses real mouth position, jet range and collision tests.
    for(const clip of ['openJaw','fire']){
      scene.demonstrate({id:'demo_'+clip,clip,start:'after',delay:clip==='fire'?.12:0});
    }
    tell('小恐龙 向 '+target.animal.species+' 喷火');
  }
  el('spitFire').onclick=flame;
  el('sayHi').onclick=()=>trigger(senses.greeted);
  el('chaseMe').onclick=()=>trigger(senses.pursued);
  el('pausePlay').onclick=()=>pause(running);
  el('again').onclick=()=>reset();
  requestAnimationFrame(frame);
  return {open};
}
