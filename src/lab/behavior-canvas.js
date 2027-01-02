import {thumbnail} from './motion-editor.js';
import {el} from '../app/dom.js';
import {wording,effectText} from './node-language.js';
import {types,globalScope} from '../behavior/graph-catalog.js';

const inputAllowed = n => !['trigger','timer','draw'].includes(n.type);
const curve = (a,b) => {
  const d = Math.max(24,Math.abs(b.x-a.x)*.49);
  return 'M'+a.x+' '+a.y+' C'+(a.x+d)+' '+a.y+' '+(b.x-d)+' '+b.y+' '+b.x+' '+b.y;
};

// Layout is derived from the actual inputs. Siblings share the same output
// unless the parent is a condition, which has two separate sockets.
export function layoutRoute(nodes,selected,focus=selected) {
  let root=nodes.get(selected);
  while(root.from)root=nodes.get(root.from);
  const children=new Map();
  for(const n of nodes.values()){
    if(!children.has(n.from))children.set(n.from,[]);
    children.get(n.from).push(n);
  }
  let rows=0,depth=0;
  const points=new Map();
  function visit(n,col,from=null,negative=false,folded=null,siblings=1){
    const list=children.get(n.id)??[];
    if(n.type==='chance'&&n.percent===100&&from&&n.id!==focus&&list.length===1){
      return visit(list[0],col,from,negative,n,siblings);
    }
    list.sort((a,b)=>Number(!!a.branch)-Number(!!b.branch));
    const row=rows;
    const effect=effectText(n);
    depth=Math.max(depth,col+(effect?1:0));
    if(!list.length||effect)rows++;
    for(const next of list)visit(next,col+1,n.id,!!next.branch,null,list.filter(c=>c.branch===next.branch).length);
    points.set(n.id,{n,col,from,negative,folded,siblings,row:(row+rows-1)/2,effectRow:row});
  }
  visit(root,0);
  const dx=Math.max(180,Math.min(220,755/(depth||1)));
  return {points,rows,dx,width:Math.max(1200,470+dx*depth),height:rows*116,focus,root};
}

export function createRouteEditor({select,change,add,summary,origin,appendMotion,insertMotion,notify,preview,stop}) {
  const board=el('board'),menu=el('linkMenu'),palette=el('palette');
  let state,pending,drag;
  const title=document.createElement('strong');
  palette.append(title);
  for(const type of ['condition','chance','cooldown','motion','timer','trigger','event']){
    const b=document.createElement('button');
    b.className=type;
    b.textContent='＋ '+(({trigger:'当',condition:'如果',timer:'定时',cooldown:'间隔'})[type]??types[type]);
    b.title=type==='motion'?'在这条路线添加动作':type==='event'?'给这条路线添加事件':
      ['trigger','timer'].includes(type)?'添加或替换这条路线的触发源':'在选中节点前插入'+types[type];
    b.onclick=()=>add(type);
    palette.append(b);
  }
  const visiblePoints=new Map();
  let moving;
  function placement({n,x,y},fixed=true){
    state.positions[n.id]={x,y,group:state.group,key:state.key,fixed};
  }
  function pinNodes(){
    for(const point of visiblePoints.values())placement(point,!!state.positions[point.n.id]?.fixed);
  }
  const occupied=[];
  function reserve(rows){
    occupied.length=0;
    // A new node can change the heights of adjacent rows. Reflow the whole
    // view, retaining only positions explicitly chosen by the user.
    const reflow=rows.some(({route})=>route&&[...route.points.keys()].some(id=>!state.positions[id]));
    for(const {route} of rows){
      if(!route)continue;
      for(const p of route.points.values()){
        const saved=state.positions[p.n.id];
        if(saved?.group!==state.group||(state.group!==2&&saved.key!==state.key))continue;
        if(!saved.fixed && reflow)continue;
        p.saved=saved;
        occupied.push(saved);
      }
    }
  }
  el('arrange').onclick=()=>{
    const ids=[...visiblePoints.keys()].filter(id=>state.positions[id]);
    if(!ids.length)return notify('当前已自动排列');
    change(()=>{for(const id of ids)delete state.positions[id];});
  };
  function extent(){
    let width=0,height=0;
    for(const p of visiblePoints.values()){
      width=Math.max(width,(p.leaf?p.effectX:p.x)+108);
      height=Math.max(height,p.y+92,p.leaf?p.effectY+48:0);
    }
    return {width,height};
  }
  function position(button,point,repaint){
    button.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return;
      stop();
      button.setPointerCapture(e.pointerId);
      const rect=board.getBoundingClientRect(),scale=board.offsetWidth/rect.width;
      moving={button,point,repaint,x:point.x,y:point.y,px:e.clientX,py:e.clientY,
        dx:(e.clientX-rect.left)*scale-point.x,dy:(e.clientY-rect.top)*scale-point.y};
    };
    button.onpointermove=e=>{
      if(moving?.button!==button||!button.hasPointerCapture(e.pointerId))return;
      if(!moving.started&&Math.hypot(e.clientX-moving.px,e.clientY-moving.py)<4)return;
      moving.started=true;
      point.card.classList.add('moving');
      const rect=board.getBoundingClientRect(),scale=board.offsetWidth/rect.width;
      point.x=Math.round(Math.max(102,Math.min(board.offsetWidth-102,(e.clientX-rect.left)*scale-moving.dx)));
      point.y=Math.round(Math.max(42,Math.min(board.offsetHeight-42,(e.clientY-rect.top)*scale-moving.dy)));
      repaint();
    };
    button.onpointerup=()=>{
      if(moving?.button!==button)return;
      const {started}=moving;
      moving=null;
      if(started)change(()=>placement(point),point.n.id);
    };
    button.onclick=()=>select(point.n.id);
  }
  function releaseInput(n){
    // A folded 100% gate only represents this wire. Do not leave a ghost output.
    const folded=visiblePoints.get(n.id)?.folded;
    if(folded)state.graph.nodes=state.graph.nodes.filter(item=>item!==folded);
    n.from=null;
    delete n.branch;
  }
  function cancel(){
    if(moving){
      const {point,x,y,repaint}=moving;
      Object.assign(point,{x,y});
      point.card.classList.remove('moving');
      repaint();
      moving=null;
    }
    if(menu.matches(':popover-open'))menu.hidePopover();
    pending?.button.classList.remove('start');
    drag?.wire.remove();
    pending=drag=null;
  }
  function connect(first,last){
    cancel();
    if(first.n===last.n)return notify('请选择另一个节点。');
    // Drop an existing input onto a different input to move that wire.
    const redirect=first.port==='in'&&last.port==='in'&&first.n.from;
    if(redirect){
      const source=state.nodes.get(first.n.from);
      change(()=>{
        pinNodes();
        releaseInput(last.n);
        last.n.from=source.id;
        if(first.n.branch)last.n.branch=first.n.branch;
        first.n.from=null;
        delete first.n.branch;
      },last.n.id,true);
      return;
    }
    if((first.port==='in')===(last.port==='in'))return notify('请将输出端口连接到输入端口。');
    const [source,target]=first.port==='in'?[last,first]:[first,last];
    change(()=>{
      const n=target.n;
      pinNodes();
      releaseInput(n);
      n.from=source.n.id;
      if(n.type==='motion')n.start='after';
      if(source.port==='no')n.branch='no';
      else delete n.branch;
    },target.n.id,true);
  }
  function disconnect(n){
    cancel();
    change(()=>{pinNodes();releaseInput(n);},n.id,true);
  }
  function showMenu(x,y){
    menu.showPopover();
    menu.style.left=Math.max(4,Math.min(innerWidth-menu.offsetWidth-6,x+10))+'px';
    menu.style.top=Math.max(4,Math.min(innerHeight-menu.offsetHeight-6,y+12))+'px';
  }
  function option(text,run){
    const b=document.createElement('button');
    b.textContent=text;b.onclick=()=>{cancel();run();};menu.append(b);
  }
  function showPort(socket,x,y){
    pending=socket;
    const {n,port,button}=socket;
    button.classList.add('start');
    const incoming=port==='in';
    menu.replaceChildren();
    const label=document.createElement('b');
    label.textContent=summary(n)+(incoming?' · 输入':n.type==='condition'?port==='no'?' · 否':' · 是':' · 输出');
    menu.append(label);
    if(incoming && n.from)option('断开输入',()=>disconnect(n));
    if(!incoming && state.scope!==globalScope)option('＋ 接一个动作',()=>appendMotion(n,port));
    const picker=document.createElement('select');
    const hint=incoming?'选择上游节点':'连接已有节点';
    picker.setAttribute('aria-label',hint);
    picker.add(new Option(hint+'…',''));
    const choices=[];
    for(const other of state.nodes.values()){
      if(n===other || (!incoming&&!inputAllowed(other)))continue;
      const source=incoming?other:n,target=incoming?n:other;
      if(target.type==='event'&&!['trigger','timer'].includes(source.type))continue;
      for(const output of incoming&&other.type==='condition'?['out','no']:[incoming?'out':'in']){
        const entry={n:other,port:output};
        const branch=other.type==='condition'&&incoming?(output==='no'?' · 否':' · 是'):'';
        const context=state.entries.find(r=>r.track.includes(other));
        const prefix=context&&context.name!==summary(other)?context.name+' / ':'';
        picker.add(new Option(prefix+summary(other)+branch,String(choices.push(entry))));
      }
    }
    picker.onchange=()=>{if(picker.value)connect(socket,choices[Number(picker.value)-1]);};
    menu.append(picker);
    // Keep the next input and both condition outlets free for a second click.
    showMenu(port==='in'?x+20:x-250,y+42);
  }
  function port(parent,n,key,x,y,link){
    const button=document.createElement('button');
    button.className='port '+key;
    const name=key==='in'?'输入':n.type==='condition'?(key==='no'?'否':'是'):'输出';
    if(n.type==='condition'&&key!=='in')button.dataset.label=name;
    button.title=summary(n)+' · '+name+'，点击或拖动连线';
    button.setAttribute('aria-label',button.title);
    const socket={n,port:key,button,x,y};
    button.socket=socket;
    button.onpointerdown=e=>{
      if(e.button!==0)return;
      e.preventDefault();
      if(pending)return pending===socket?cancel():connect(pending,socket);
      stop();
      cancel();
      drag={socket,x:e.clientX,y:e.clientY,wire:link('','pending')};
    };
    button.onclick=e=>{
      if(e.detail)return;
      if(pending)connect(pending,socket);
      else {
        const r=button.getBoundingClientRect();
        showPort(socket,r.x,r.y);
      }
    };
    parent.append(button);
  }
  document.addEventListener('pointerdown',e=>{
    if(!menu.contains(e.target)&&!e.target.closest('.port'))cancel();
  },true);
  document.addEventListener('pointermove',e=>{
    if(!drag)return;
    const r=board.getBoundingClientRect(),scale=board.offsetWidth/r.width;
    const p={x:(e.clientX-r.left)*scale,y:(e.clientY-r.top)*scale};
    const s=drag.socket;
    drag.wire.setAttribute('d',s.port==='in'?curve(p,s):curve(s,p));
  });
  document.addEventListener('pointercancel',cancel);
  document.addEventListener('pointerup',e=>{
    if(!drag)return;
    const {socket,x,y}=drag;
    cancel();
    const under=document.elementFromPoint(e.clientX,e.clientY);
    const other=under?.closest('.port')?.socket ??
      under?.closest('.node')?.querySelector(socket.port==='in'?'.port.out':'.port.in')?.socket;
    if(other&&other.n!==socket.n)connect(socket,other);
    else if(Math.hypot(e.clientX-x,e.clientY-y)<7)showPort(socket,x,y);
    else if(!other&&socket.port==='in'&&socket.n.from&&board.contains(under))disconnect(socket.n);
  });
  function prepare(data,visible){
    cancel();
    visiblePoints.clear();
    state=data;
    palette.hidden=!visible;
    if(!visible)return;
    title.textContent='加节点';
    palette.querySelector('.motion').hidden=state.scope===globalScope;
    const drawing=state.chain[0].type==='draw';
    const source=drawing&&state.selected===state.chain[0].id;
    for(const kind of ['condition','chance','cooldown'])palette.querySelector('.'+kind).hidden=source;
    palette.querySelector('.event').hidden=drawing||state.chain.some(t=>t.type==='event');
    palette.querySelector('.timer').hidden=source||state.chain[0].type==='timer';
    palette.querySelector('.trigger').hidden=source||state.chain[0].type==='trigger';
    return row(state.selected,true);
  }
  function row(id,focus){
    const layout=layoutRoute(state.nodes,id,focus?state.selected:null);
    if(state.group===2 && layout.dx===220)layout.dx=266;
    const width=Math.min(state.group===2?190:158,layout.dx-49);
    return {...layout,cardWidth:width,selected:focus?state.selected:id,chain:state.chain};
  }
  function draw(layout,mid,link,stem){
    const {points,rows,dx}=layout;
    const width=layout.cardWidth;
    const updates=[stem];
    const repaint=()=>updates.forEach(update=>update());
    for(const p of [...points.values()].reverse()){
      const saved=p.saved;
      p.x=(state.group===2?336:250)+p.col*dx;
      p.y=mid+(p.row-(rows-1)/2)*116;
      if(saved){
        p.x=saved.x;p.y=saved.y;
      }else{
        const parent=points.get(p.from);
        if(parent&&!parent.saved)p.x=Math.max(p.x,parent.x+dx);
        while(occupied.some(q=>Math.abs(p.x-q.x)<(state.group===2?201:169) && Math.abs(p.y-q.y)<86))p.x+=dx;
        occupied.push(p);
      }
      visiblePoints.set(p.n.id,p);
    }
    for(const point of points.values()){
      const {n,from,negative,folded,siblings}=point;
      const p=points.get(from);
      if(p){
        const dy=p.n.type==='condition'?(negative?18:-18):0;
        p.edges??=new Map();
        const wire=link('','connection arrow'+(negative?' negative':''));
        wire.dataset.target=n.id;
        const hit=link('','hit');
        hit.dataset.input=n.id;
        const canInsert=state.scope!==globalScope && n.type!=='event';
        const plus=canInsert?document.createElement('button'):null;
        if(plus){
          plus.className='wireAdd';
          plus.textContent='＋';
          plus.title='在「'+summary(n)+'」前插入节点';
          plus.setAttribute('aria-label',plus.title);
          plus.dataset.before=n.id;
          board.append(plus);
          hit.onpointerenter=()=>plus.classList.add('near');
          hit.onpointerleave=()=>plus.classList.remove('near');
        }
        updates.push(()=>{
          const d=curve({x:p.x+width/2,y:p.y+dy},{x:point.x-width/2,y:point.y});
          p.edges.set(n.id,d.slice(d.indexOf(' C')));
          wire.setAttribute('d',d);
          hit.setAttribute('d',d);
          if(plus){
            plus.style.left=(p.x+point.x)/2+'px';
            plus.style.top=(p.y+dy+point.y)/2+'px';
          }
        });
        function wireMenu(x,y){
          stop();
          menu.replaceChildren();
          if(canInsert)option('＋ 插入动作',()=>insertMotion(point,p,dx));
          if(folded)option('改出招概率',()=>select(folded.id));
          else if(n.type!=='event')option('＋ 概率',()=>{select(n.id);add('chance');});
          if(n.type!=='event')option('＋ 如果',()=>{select(n.id);add('condition');});
          option('断开 → '+summary(n),()=>disconnect(n));
          showMenu(x,y);
        }
        hit.onclick=e=>wireMenu(e.clientX,e.clientY);
        if(plus)plus.onclick=()=>{
          const rect=plus.getBoundingClientRect();
          wireMenu(rect.left+rect.width/2,rect.top+rect.height/2);
        };
      }
      const card=point.card=document.createElement('div');
      const selected=n.id===state.selected&&layout.focus;
      card.className='node '+n.type+(selected?' selected':'');
      card.dataset.id=n.id;
      card.style.width=width+'px';
      updates.push(()=>{
        card.style.left=point.x+'px';
        card.style.top=point.y+'px';
      });
      const b=document.createElement('button');
      b.className='nodeTitle';
      const [verb,text]=wording(n,p?.n,siblings,summary);
      const label=document.createElement('small');
      label.textContent=n.delay?'晚'+n.delay+'秒':verb;
      if(!label.textContent)card.classList.add('plain');
      const name=document.createElement('b');
      name.textContent=text;
      b.append(label,name);
      if(n.type==='motion')b.prepend(thumbnail(state.scope,n.clip));
      if(n.rule?.startsWith('clip_')&&state.scope!==globalScope){
        card.classList.add('idleAction');
        b.prepend(thumbnail(state.scope,n.rule.slice(5)));
      }
      b.title=verb+' '+text+(n.type==='event'?' · '+origin(n).detail:'');
      if(n.type==='draw'){
        card.id='drawOne';
        card.title=state.draw?.odds??'暂无候选动作';
        b.title=card.title;
        label.textContent='空闲 '+n.initial+' 秒，之后每 '+n.repeat+' 秒';
        name.textContent=state.draw?.count?'随机抽 1 个 · 共 '+state.draw.count+' 个':'随机抽取 · 待接动作';
      }
      position(b,point,repaint);
      card.append(b);
      if(inputAllowed(n))port(card,n,'in',point.x-width/2,point.y,link);
      port(card,n,'out',point.x+width/2,point.y-(n.type==='condition'?18:0),link);
      if(n.type==='condition')port(card,n,'no',point.x+width/2,point.y+18,link);
      if(selected&&state.scope!==globalScope){
        const bar=document.createElement('div');
        bar.className='nodeTools';
        const run=document.createElement('button');
        run.id='executeNode';
        run.textContent='▶ 执行';
        run.title=n.type==='draw'?'按实际连线抽一次，检查条件和概率':'手动试播当前路线，跳过条件和概率';
        run.onclick=preview;
        bar.append(run);
        card.append(bar);
      }
      board.append(card);
      const effect=effectText(n);
      if(effect){
        const leaf=point.leaf=document.createElement('button');
        leaf.className='consequence';
        leaf.style.width=width+'px';
        const hint=document.createElement('small');
        hint.textContent=effect[0];
        leaf.append(hint,document.createTextNode(effect[1]));
        leaf.title='点这里修改对方收到的事件';
        leaf.onclick=()=>select(n.id);
        const wire=link('','sent arrow');
        updates.push(()=>{
          point.effectX=point.x+dx;
          point.effectY=point.y+(point.effectRow-point.row)*116;
          leaf.style.left=point.effectX+'px';
          leaf.style.top=point.effectY+'px';
          wire.setAttribute('d',curve({x:point.x+width/2,y:point.y},{x:point.effectX-width/2,y:point.effectY}));
        });
        board.append(leaf);
      }
    }
    repaint();
  }
  return {prepare,reserve,row,draw,cancel,disconnect,extent,active:()=>!!moving||!!pending||!!drag||menu.matches(':popover-open')};
}
