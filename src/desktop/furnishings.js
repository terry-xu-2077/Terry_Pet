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
export function createFurnishings({displayAt,boxPosition,insideZone,status,storage}) {
  const items=readFurniture(storage);
  let drag=null;
  function save() {
    const data=Object.fromEntries(items.map(({id,x,y})=>[id,{x,y}]));
    try {storage.setItem(furnitureKey,JSON.stringify(data));} catch {}
  }
  function position(item,x,y) {
    const d=displayAt(x,y), k=d.scale;
    const pos=insideZone(clamp(x,d.workLeft+60*k,d.workRight-60*k),
      clamp(y,d.workTop+(item.id==='bounceMat'?166:item.id==='bicycle'?144:112)*k,d.workBottom-38*k),k);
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
      status(id==='bicycle'?'点击单车邀请猫、犬、兔子、小羊或浣熊骑行':'已摆放'+furniture[id].label+' · 点击邀请宠物，拖动换位置');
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
      for (const other of items) other.requested=0;
      item.requested=12;
      status('正在邀请空闲宠物使用'+furniture[item.id].label);
    }
    return true;
  }
  function update(dt,scene) {
    for(const item of items) {
      const elapsed=scene?.station?.id===item.id?scene.t-scene.station.arrive:-1;
      item.inUse=item.id==='bicycle' && elapsed>=0 && elapsed<stationTime(scene.station);
      if (!item.moving) position(item,item.x,item.y);
      if (scene?.station?.id===item.id) item.requested=0;
      if (item.requested && (item.requested=Math.max(0,item.requested-dt))===0)
        status('暂时没有空闲宠物或空间不足，试试把物品拖近些');
    }
  }
  function render(front,scene,origin,dpr,paint,hide,layer) {
    for (const id of furnitureIds) {
      const item=items.find(f=>f.id===id), key='furnishing-'+id+(front?'-front':'');
      if (!item) {hide(key); continue;}
      const x=(item.x-origin.x)/dpr,y=(item.y-origin.y)/dpr,k=item.scale/dpr;
      const t=scene?.station?.id===id?scene.t-scene.station.arrive:null;
      paint(key,{x:x-62*k,y:y-104*k,w:124*k,h:132*k},layer++,
        ctx=>drawFurniture(ctx,id,x,y,k,t??NaN,front,stationTime(scene?.station)),{revision:[x,y,k,t].join(',')});
    }
    return layer;
  }
  return {items,toggle,down,move,finish,update,render,get dragging(){return !!drag;}};
}
