import {el} from '../app/dom.js';
import {previewPose} from './behavior-preview.js';
const paths={music:'M9 17V5l11-2v12M9 17a3 3 0 1 1-3-3h3m11 1a3 3 0 1 1-3-3h3',
 back:'M20 12H4m7-7-7 7 7 7',play:'M6 4v16l13-8z',pointer:'M5 3l4 17 3-7 7-3zM13 14l6 6',
 pulse:'M2 12h5l3-8 4 16 3-8h5',shield:'M12 2l8 3v7q0 6-8 10-8-4-8-10V5z M8 12h8m-4-4v8',
 clock:'M12 3a9 9 0 1 1-.01 0M12 7v5l4 2',user:'M8 7a4 4 0 1 1 8 0 4 4 0 0 1-8 0M4 21v-2a8 6 0 0 1 16 0v2',
 screen:'M3 4h18v13H3z M12 17v4m-5 0h10',chat:'M4 4h16q2 0 2 2v9q0 2-2 2h-8l-5 4v-4H4q-2 0-2-2V6q0-2 2-2M7 10h.1m5 0h.1m5 0h.1',
 walk:'M8 14c-5 0-5-10-1-10s5 10 1 10zm-2 3h4v2a2 2 0 0 1-4 0zM17 10c-5 0-4-9 0-9s5 9 0 9zm-2 3h4v2a2 2 0 0 1-4 0z',
 draw:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3M14 9q2-3 4-3h3m-3-3 3 3-3 3',
 wash:'M12 2Q5 11 5 15a7 7 0 0 0 14 0q0-4-7-13M8 15q0 3 3 3', sleep:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
 stretch:'M4 4l6 6m4 4 6 6M4 10V4h6m10 10v6h-6', heart:'M12 21 3 12C-3 4 8 0 12 7c4-7 15-3 9 5z',
 star:'M12 3q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9Z', wait:'M5 3h14M5 21h14M7 3q0 6 5 9-5 3-5 9M17 3q0 6-5 9 5 3 5 9',
 check:'M5 12l5 5L20 6'
};
const icon=key=>'<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="'+paths[key]+'"/></svg>';

const symbols=['pulse','shield','clock','user','screen','chat','clock'];
const hints=['体力、饱腹度','疲劳、恢复、效果','跟随、散步、空闲动作','打字、点击与抚摸','音乐、玩具与家具','同伴问候、追逐、熏黑','自定义定时器'];

export function createBehaviorMap({open,choose,editor}) {
  let width=1200,fitWidth=1200,fitHeight=660;
  const board=el('board'),pane=el('mapPane'),space=el('fitSpace');
  let lines,height=660,animal,avatar,start,overview,pathsById,runner;
  function fit() {
    if (!pane.clientWidth) return;
    const scale=Math.max(.66,Math.min(1.45,pane.clientWidth/fitWidth,pane.clientHeight/fitHeight));
    space.style.cssText='width:'+width*scale+'px;height:'+height*scale+'px;top:'+Math.max(0,(pane.clientHeight-height*scale)/2)+'px';
    board.style.cssText='width:'+width+'px;height:'+height+'px;transform:scale('+scale+')';
  }
  new ResizeObserver(fit).observe(pane);
  function node(x,y,cls,title,key,click,detail='') {
    const b=document.createElement(click?'button':'div');
    b.className='tile '+cls;
    b.style.left=x+'px'; b.style.top=y+'px';
    if(key)b.innerHTML=icon(key);
    const name=document.createElement('span');
    name.textContent=title;
    if(detail) {
      const caption=document.createElement('small');
      caption.textContent=detail;name.append(caption);
    }
    b.append(name);
    if(click)b.onclick=click;
    b.title=title+(detail?' · '+detail:'');
    board.append(b);
    return b;
  }
  function link(d,cls='') {
    const p=document.createElementNS('http://www.w3.org/2000/svg','path');
    p.setAttribute('d',d);p.setAttribute('class','wire '+cls);lines.append(p);
    return p;
  }
  function register(id,wire,stops,tiles,finish) {
    const path=link(wire,'guide');
    pathsById.set(id,{path,stops,tiles,finish});
  }
  function face(x,y,scope) {
    start={x,y};
    avatar=node(x,y,'avatar'+(overview?' big':''),scope,null,()=>open(overview?2:null));
    avatar.title=overview?'查看日常活动':'返回全图';
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=216;
    avatar.prepend(canvas);
    if(animal)animal.draw(canvas.getContext('2d'),108,183,2.38,animal.sample('sit',.2,-.25));
    else avatar.classList.add('all');
  }
  function home(groups,scope) {
    face(600,323,scope);
    for(const side of [-1,1]){
      const x=600+side*184, internal=side<0;
      const half=groups.filter(g=>g.side===side);
      const root=node(x,323,'root '+(internal?'event':'motion'),internal?'内部变化':'外部变化');
      const stem=link('M600 323H'+x);
      half.forEach((g,i)=>{
        const y=323+(i-(half.length-1)/2)*(half.length>3?151:201),cx=600+side*400;
        const curve='C'+(x+side*117)+' 323 '+(cx-side*159)+' '+y+' '+cx+' '+y;
        const line=link('M'+x+' 323'+curve);
        const b=node(cx,y,'group '+(internal?'event':'motion'),g.name,symbols[g.index],()=>open(g.index),hints[g.index]);
        b.dataset.group=g.index;
        register(g.index,'M600 323H'+x+curve+'v-81',[stem,line],[root,b],b);
      });
    }
  }
  function buildRows(items,current,layout){
    const rows=new Map();
    for(const item of items){
      if(item.trigger){
        rows.set(item.id,{item,height:116});
        continue;
      }
      const route=layout&&current===item?layout:editor.row(item.id,false);
      let line=rows.get(route.root.id);
      if(!line){
        line={route,items:[],height:route.height};
        rows.set(route.root.id,line);
      }
      if(item===current&&layout)line.route=layout;
      line.items.push(item);
    }
    return [...rows.values()];
  }
  function details(rows,scope,current){
    editor.reserve(rows);
    const mid=height/2;
    const cx=rows.some(r=>r.route?.cardWidth===190)?119:82;
    face(cx,mid,scope);
    const content=rows.reduce((a,b)=>a+b.height,0);
    const gap=Math.min(25,(height-70-content)/rows.length);
    let top=mid-(content+(rows.length-1)*gap)/2;
    for(const row of rows){
      const y=top+row.height/2;
      top+=row.height+gap;
      if(row.item){
        const r=row.item;
        const stem='M82 '+mid+' C152 '+mid+' 135 '+y+' 171 '+y;
        const lines=[link(stem,'arrow'),link('M329 '+y+' H391','arrow')];
        const name=({greeted:'同伴问候我',pursued:'同伴追我',metric:'体力等变化'})[r.trigger]??r.cause;
        const first=node(250,y,'pendingEvent event','当 · '+name,null,()=>choose(r));
        const last=node(470,y,'pendingEvent empty','就 · 选动作',null,()=>choose(r));
        last.dataset.route=r.id;
        register(r.id,stem+'H650',lines,[first,last],last);
        continue;
      }
      const layout=row.route;
      const half=layout.cardWidth/2;
      const root=layout.points.get(layout.root.id);
      const line=link('','arrow');
      function stem(){
        return 'M'+cx+' '+mid+' C'+(cx+70)+' '+mid+' '+(root.x-half-40)+' '+root.y+' '+(root.x-half)+' '+root.y;
      }
      editor.draw(layout,y,link,()=>line.setAttribute('d',stem()));
      if(!['event','timer','trigger','draw'].includes(root.n.type))line.remove();
      for(const r of row.items){
        const end=board.querySelector('[data-id="'+r.id+'"]');
        if(!end)continue;
        end.dataset.route=r.id;
        end.dataset.family=r.family;
        const active=layout.focus&&r===current&&layout.selected!==layout.root.id;
        const path=[];
        let dest=layout.points.get(active?layout.selected:r.id);
        const track=active?layout.chain:r.track;
        while(dest.edges?.size){
          const child=[...dest.edges.keys()].find(key=>track.some(t=>t.id===key));
          if(!child)break;
          dest=layout.points.get(child);
        }
        for(let p=dest;p;p=layout.points.get(p.from))path.unshift(p);
        let guide=stem();
        for(const [i,p] of path.entries()){
          if(i)guide+=path[i-1].edges.get(p.n.id);
          guide+=' L'+(p.x+half)+' '+p.y;
        }
        const target=(dest.n.interaction||dest.n.clip==='fire'?dest.effectX:dest.x)+half+85;
        register(r.id,guide+' L'+target+' '+(dest.effectY??dest.y),[line],[end],end);
      }
    }
  }
  function render(groups,group,branch,pet,scope,current,layout) {
    animal=pet;
    width=layout?.width??1200;
    overview=!group;
    const items=overview?[]:group.index===2?group.branches.flatMap(b=>b.items):branch.items;
    const rows=buildRows(items,current,layout);
    for(const row of rows)width=Math.max(width,row.route?.width??0);
    const daily=group?.index===2;
    height=overview?660:Math.max(480,rows.reduce((h,row)=>h+row.height+(daily?0:12),daily?70:90));
    fitWidth=Math.min(width,1290);
    fitHeight=Math.min(daily?850:660,height);
    pathsById=new Map();
    board.innerHTML='<svg aria-hidden="true" class="lines" viewBox="0 0 '+width+' '+height+'"><defs><marker id="tip" markerWidth="7" markerHeight="7" refX="13" refY="3.5" orient="auto" markerUnits="userSpaceOnUse"><path fill="context-stroke" d="M0 0L7 3.5 0 7Z"/></marker></defs></svg>';
    lines=board.firstChild;
    if(overview)home(groups,scope);
    else {
      details(rows,scope,current);
      const size=editor.extent();
      width=Math.max(width,size.width);
      height=Math.max(height,size.height);
      lines.setAttribute('viewBox','0 0 '+width+' '+height);
    }
    runner=document.createElement('canvas');
    runner.id='runner';
    runner.width=560;runner.height=360;
    runner.hidden=true;
    board.append(runner);
    fit();

  }
  function highlight(id,ratio){
    const route=pathsById.get(id);
    for(const el of board.querySelectorAll('.lit'))el.classList.remove('lit');
    if(!route)return;
    const {tiles,stops}=route;
    for(const list of [tiles,stops])for(const [i,n] of list.entries())if(ratio>i/list.length)n.classList.add('lit');
  }
  function reset(){
    if(!runner)return;
    runner.hidden=true;
    avatar.classList.remove('away');

    board.removeAttribute('data-phase');
  }
  function animate(result,id) {
    const route=pathsById.get(overview?result.route?.group.index:id);
    if(!animal)return;
    const {path,finish}=route??{};

    const length=path?.getTotalLength()??0,travel=length?Math.max(1,Math.min(3.3,length/340)):0;
    const motion=previewPose(animal,result);
    const context=runner.getContext('2d');
    runner.hidden=false;
    avatar.classList.add('away');
    runner.dataset.target=id;
    runner.dataset.steps=result.steps.map(s=>s.node.clip).join(' ');
    board.dataset.phase='walking';
    if(route && !overview && pane.scrollHeight>pane.clientHeight+4)finish.scrollIntoView({block:'nearest',inline:'nearest'});
    let prev=-1;
    return t=>{
      if(t>=travel+motion.duration+.36){reset();return false;}
      const u=travel?Math.min(t/travel,1):1, dist=u*length;
      const p=path?.getPointAtLength(dist)??start;
      if(route&&Math.floor(u*20)!==prev){highlight(overview?result.route.group.index:id,u);prev=Math.floor(u*20);}
      const v=path?.getPointAtLength(Math.min(dist+6,length))??start;
      const yaw=Math.atan2((v.x-p.x)*.45,v.y-p.y);
      const run=animal.clips.run?'run':animal.clips.walk?'walk':'idle';
      const pose=u<1?animal.sample(run,(dist/(animal.clips[run].stride??90))%1,yaw):motion.sample(t-travel);
      const size=!route?1.04:u<1?1.03:motion.hasFire?1.18:1.56;
      board.dataset.phase=u<1?'walking':'playing';
      context.clearRect(0,0,560,360);
      animal.draw(context,280,245,size*2,pose);
      runner.style.left=p.x+'px';
      runner.style.top=p.y+'px';
      runner.style.opacity=Math.min(1,(travel+motion.duration+.36-t)/.36);
      return true;
    };
  }
  return {render,animate,reset};
}
