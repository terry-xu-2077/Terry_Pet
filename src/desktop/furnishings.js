import {stationTime} from '../behavior/antics/bicycle.js';
import {furniture} from '../behavior/antics/furniture.js';
import {drawFurniture} from './furniture-draw.js';
import {clamp} from '../engine/math.js';

export const furnitureKey='TerryPet.desktop.furniture.v1';
export const furnitureIds=Object.keys(furniture);
export function readFurniture(storage) {
  const items=[];
  try {
    const data=JSON.parse(storage.getItem(furnitureKey));
    for (const id of furnitureIds) {
      const p=data?.[id];
      if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) items.push({id,x:p.x,y:p.y});
    }
  } catch { /* storage may be unavailable */ }
  return items;
}

export function furnitureArea(item) {
  const {rx,ry,cy}=furniture[item.id],s=item.scale;
  return {x:item.x,y:item.y+cy*s,rx:rx*s,ry:ry*s};
}
export function createFurnishings({displayAt,boxPosition,insideZone,storage}) {
  const items=readFurniture(storage);
  let drag=null;
  const show=(item,text,remaining=2.2)=>{item.hint={text,remaining};};
  function save() {
    const data=Object.fromEntries(items.map(({id,x,y})=>[id,{x,y}]));
    try {storage.setItem(furnitureKey,JSON.stringify(data));} catch {}
  }
  function position(item,x,y) {
    const d=displayAt(x,y), k=d.scale;
    const wide=item.id==='runningWheel'?78:60;
    const height=item.id==='bounceMat'?166:item.id==='bicycle'?144:item.id==='runningWheel'?145:112;
    const pos=insideZone(clamp(x,d.workLeft+wide*k,d.workRight-wide*k),
      clamp(y,d.workTop+height*k,d.workBottom-38*k),k);
    Object.assign(item,{x:Math.round(pos.x),y:Math.round(pos.y),scale:k});
  }
  function toggle(id) {
    const index=items.findIndex(item=>item.id===id);
    if (index>=0) items.splice(index,1);
    else {
      const box=boxPosition(),d=displayAt(box.x,box.y),s=d.scale;
      const dx=box.x>(d.workLeft+d.workRight)/2?-1:1;
      const dy=box.y>(d.workTop+d.workBottom)/2?-1:1;
      const item={id};
      let best, clearance=-1;
      for(let n=0;n<24;n++) {
        position(item,box.x+dx*(1+n%4)*122*s,box.y+dy*(28+Math.floor(n/4)*114)*s);
        const gap=Math.min(...[box,...items].map(p=>Math.hypot(item.x-p.x,item.y-p.y)));
        if (gap>clearance) {clearance=gap; best={...item};}
        if (gap>=110*s) break;
      }
      items.push(best);
      show(best,id==='runningWheel'?'点击召唤仓鼠，拖动换位置':
        id==='bicycle'?'点击召唤会骑车的宠物':'点击召唤宠物，拖动换位置');
    }
    save();
  }
  function down(x,y,pointerId) {
    if (drag) return false;
    for (const item of [...items].reverse()) {
      if(item.inUse) continue;
      const area=furnitureArea(item);
      if (Math.hypot((x-area.x)/area.rx,(y-area.y)/area.ry)>1) continue;
      drag={item,pointerId,x,y,dx:item.x-x,dy:item.y-y};
      return true;
    }
    return false;
  }
  function move(x,y,pointerId) {
    if (drag?.pointerId!==pointerId) return false;
    const {item}=drag;
    if (item.moving || Math.hypot(x-drag.x,y-drag.y)>4*item.scale) {
      item.moving=true;
      item.requested=0;
      item.hint=null;
      position(item,x+drag.dx,y+drag.dy);
    }
    return true;
  }
  function finish(pointerId,release) {
    if (drag?.pointerId!==pointerId) return false;
    const {item}=drag;
    drag=null;
    if (item.moving) {
      item.moving=false;
      save();
    } else if (release) {
      for (const other of items) if (other.requested) {
        other.requested=0;
        other.hint=null;
      }
      item.requested=5;
      show(item,item.id==='runningWheel'?'正在召唤最近的仓鼠':'正在召唤最近的宠物',5);
    }
    return true;
  }
  function update(dt,scene,bedVisit) {
    for(const item of items) {
      const visit=scene?.station?.id===item.id?scene:bedVisit?.station?.id===item.id?bedVisit:null;
      const elapsed=visit?visit.t-visit.station.arrive:-1;
      item.inUse=['bicycle','cushion','runningWheel'].includes(item.id) && elapsed>=0 && elapsed<stationTime(visit?.station);
      if (!item.moving) position(item,item.x,item.y);
      if (item.hint && (item.hint.remaining-=dt)<=0) item.hint=null;
      if (visit && item.requested) {
        item.requested=0;
        show(item,item.id==='cushion'?'宠物来睡觉了':'宠物正在赶来');
      }
      if (item.requested && (item.requested=Math.max(0,item.requested-dt))===0)
        show(item,item.id==='runningWheel'?'没有仓鼠能到达滚轮':
          item.id==='bicycle'?'附近没有能骑车的宠物或路线不足':'宠物暂时无法到达这里');
    }
  }
  function render(front,scene,origin,dpr,paint,hide,layer,bedVisit) {
    for (const id of furnitureIds) {
      const item=items.find(f=>f.id===id), key='furnishing-'+id+(front?'-front':'');
      const hintKey='furnishing-hint-'+id;
      if (!item) {hide(key); if(front) hide(hintKey); continue;}
      const x=(item.x-origin.x)/dpr,y=(item.y-origin.y)/dpr,k=item.scale/dpr;
      const visit=scene?.station?.id===id?scene:bedVisit?.station?.id===id?bedVisit:null;
      const t=visit?visit.t-visit.station.arrive:null;
      const wheel=id==='runningWheel';
      const halfWidth=wheel?78:64, aboveAnchor=wheel?145:104;
      paint(key,{x:x-halfWidth*k,y:y-aboveAnchor*k,w:2*halfWidth*k,h:(aboveAnchor+30)*k},layer++,
        ctx=>drawFurniture(ctx,id,x,y,k,t??NaN,front,stationTime(visit?.station),visit?.station),{revision:[x,y,k,t].join(',')});
      if (!front) continue;
      if (!item.hint) {hide(hintKey); continue;}
      const {text}=item.hint;
      const w=(text.length*13+20)*k,h=25*k;
      const display=displayAt(item.x,item.y);
      const cx=clamp(x,(display.workLeft-origin.x)/dpr+w/2,(display.workRight-origin.x)/dpr-w/2);
      const top=y+12*k;
      paint(hintKey,{x:cx-w/2,y:top,w,h},layer++,ctx=>{
        ctx.beginPath();
        ctx.roundRect(cx-w/2,top,w,h,7*k);
        ctx.fillStyle='#26342fee';
        ctx.fill();
        ctx.fillStyle='#fff';
        ctx.font=`500 ${12*k}px system-ui, sans-serif`;
        ctx.textAlign='center';
        ctx.textBaseline='middle';
        ctx.fillText(text,cx,top+h/2);
      },{revision:[cx,top,k,text].join(',')});
    }
    return layer;
  }
  return {items,toggle,down,move,finish,update,render,get dragging(){return !!drag;}};
}
