// Names are the shared keys in saved graphs. Built-in senses and authored
// messages can activate the same receiver without copying its reaction.
export const senses = {
  greeted:'收到同伴问候', pursued:'被同伴追逐', scorched:'被熏黑', invitation:'收到同伴邀约'
};
export const fireContact = {event:senses.scorched,target:'hit',when:'hit'};
export function interactionFor(node) {
  return node.interaction ?? (node.clip==='fire'?fireContact:null);
}
export const eventName = node => node.trigger==='message'?node.event:senses[node.trigger];
export const validName = name => typeof name==='string' && name.length>0 && name.length<=24 &&
  name===name.trim() && !/[\u0000-\u001f\u007f]/u.test(name);
export function validInteraction(node){
  const spec=interactionFor(node);
  if(spec===null)return node.interaction===undefined;
  if(!validName(spec.event)||Object.keys(spec).some(k=>!['event','target','when'].includes(k)))return false;
  if(node.clip==='fire')return spec.target==='hit'&&spec.when==='hit';
  return ['nearby','sender'].includes(spec.target)&&['start','end'].includes(spec.when);
}
export function eventNames(graphs) {
  const names=new Set(Object.values(senses));
  for(const graph of graphs)for(const n of graph.nodes){
    if(n.interaction)names.add(n.interaction.event);
    if(n.trigger==='message')names.add(n.event);
  }
  return [...names];
}
export function eventTrigger(event) {
  const key=Object.keys(senses).find(k=>senses[k]===event);
  return key?{trigger:key}:{trigger:'message',event};
}

// Snapshot transport works both across native windows and within a playground.
// A short overlap tolerates different update rates. The sender stamps a motion
// once, and recipients consume it at most once, even if they leave and return.
const maxHops=8;
export function createInteractions(){
  let serial=0;
  const outgoing=[],seen=new Map();
  function publish(item,time){
    const spec=item.interaction;
    if(!spec||spec.when==='hit'||item.sent||item.depth>=maxHops)return;
    item.sent=true;
    if(spec.target==='sender'&&item.sender==null)return;
    outgoing.push({until:time+.45,packet:{id:item.start+'-'+(++serial),event:spec.event,
      to:spec.target==='sender'?item.sender:null,depth:item.depth+1}});
  }
  function packets(time){
    while(outgoing.length&&outgoing[0].until<time)outgoing.shift();
    return outgoing.map(x=>x.packet);
  }
  function read(peers,self,time){
    const received=[];
    for(const [key,expiry] of seen)if(expiry<time)seen.delete(key);
    for(const peer of peers){
      if(peer.hidden||peer.pet_id===self.pet_id)continue;
      for(const p of peer.interactions??[]){
        const key=JSON.stringify([peer.pet_id,p.id]);
        const known=seen.has(key);
        seen.set(key,time+4);
        if(known||self.hidden||!validName(p.event)||p.depth>maxHops)continue;
        if(p.to!=null ? p.to!==self.pet_id : Math.hypot(peer.x-self.x,peer.y-self.y)>220*(peer.scale??1))continue;
        received.push({event:p.event,from:peer.pet_id,to:self.pet_id,x:peer.x,y:peer.y,depth:p.depth});
      }
    }
    return received;
  }
  return {publish,packets,read};
}
