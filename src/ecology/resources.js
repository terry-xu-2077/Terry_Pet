// One habitat belongs to the playground, not to either decision loop.
// Contacts are submitted while actors move, then resolved once after both advances.
export function createHabitat(kind) {
  const seeds = kind === 'cache' ? Array.from({length:4}, (_,i) => ({id:'seed-' + i, kind:'seed',
    u:[0.43,0.56,0.4,0.6][i], v:[0.76,0.67,0.35,0.28][i], state:'ground'})) : [];
  const items = kind === 'pond' ? [{id:'fly',kind:'fly',state:'ground'}] : seeds;
  const claims = [];
  let time = 0, boxes = [], leaves = [];
  const events = [];

  function layout(world) {
    const {width, topY, bottomY, bounds, simTime} = world;
    time = simTime;
    const point = (u,v) => bounds(u * width, topY + (bottomY - topY) * v);
    const home = (id,u,v) => ({...point(u,v), id:'home-' + id, owner:id, kind:'home'});
    boxes = kind === 'cache' ? [home('lab-self',0.14,0.18),home('lab-peer',0.86,0.82)] : [];
    leaves = kind === 'pond' ? [home('lab-self',0.2,0.72),home('lab-peer',0.8,0.28)] : [];
    for (const item of items) {
      if (item.kind === 'fly') {
        Object.assign(item,point(0.5 + Math.sin(time * 1.6) * 0.06,0.58 + Math.cos(time * 2) * 0.08));
      } else if (item.state === 'stored') {
        const box = boxes.find(b => b.owner === item.owner);
        item.x = box.x;
        item.y = box.y;
      } else Object.assign(item,point(item.u,item.v));
    }
  }

  function inspect(id,species,actor,scale) {
    const hamster = species === '仓鼠';
    const home = hamster ? boxes.find(b => b.owner === id) : null;
    const carrying = items.find(i => i.owner === id && i.state === 'carried');
    const distance = p => Math.hypot(actor.x - p.x,actor.y - p.y) / scale;
    if (carrying && hamster) return {goal:home, item:carrying, distance:distance(home), home};
    const item = items.filter(i => i.state === 'ground' && (i.kind === 'seed' ?
      hamster || species === '鸭' : species === '青蛙' || species === '鸭' || species === '猫'))
      .sort((a,b) => distance(a) - distance(b))[0];
    const goal = item ?? (species === '青蛙' && leaves.find(b => b.owner === id));
    return {home, item, goal, distance:goal ? distance(goal) : Infinity};
  }

  function submit(id, species, offer, distance) {
    if (!offer.item || distance > (species === '青蛙' ? 72 : 43)) return;
    claims.push({id, species, item:offer.item, returning:offer.goal.kind === 'home', distance});
  }

  function resolve() {
    const before = events.length;
    claims.sort((a,b) => a.distance - b.distance || a.id.localeCompare(b.id));
    for (const {id,species,item,returning} of claims) {
      if (returning) {
        if (item.state !== 'carried' || item.owner !== id) continue;
        item.state = 'stored';
      } else {
        if (item.state !== 'ground') continue;
        item.owner = id;
        item.state = species === '仓鼠' ? 'carried' : 'taken';
      }
      events.push({time,id,resource:item.id,state:item.state});
    }
    claims.length = 0;
    return events.slice(before);
  }
  function snapshot() {
    return {kind,items:items.map(({id,state,owner}) => ({id,state,owner})),events:events.slice()};
  }
  return {layout,inspect,submit,resolve,snapshot,items,get boxes(){return boxes;},get leaves(){return leaves;}};
}
