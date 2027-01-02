import {colWidth,rowHeight} from '../behavior/graph-catalog.js';

// A parallel group shares an output port. Opposite sides of a condition are exclusive.
export function peers(a,b) {
  return a !== b && a.type === 'motion' && b.type === 'motion' && a.from != null &&
    a.from === b.from && a.branch === b.branch;
}

export function motionTrack(path,nodes) {
  // Keep the selected conditional route and all simultaneous motion lanes.
  const included = new Set(path);
  const order = [];
  const leadsToMotion=new Set();
  const index=new Map(nodes.map(n=>[n.id,n]));
  for(const node of nodes)if(node.type==='motion'){
    for(let p=node;p&&p.type!=='action'&&!leadsToMotion.has(p);p=index.get(p.from))leadsToMotion.add(p);
  }
  function visit(node) {
    order.push(node);
    const children = nodes.filter(n => n.from === node.id);
    const chosen = children.find(n => included.has(n));
    for (const child of children) {
      const lane=child.type==='motion'||(['chance','cooldown'].includes(child.type)&&leadsToMotion.has(child));
      if(child===chosen||node.type!=='draw'&&lane&&(chosen?chosen.branch===child.branch:node.type!=='condition'))visit(child);
    }
  }
  visit(path[0]);
  return order;
}

export function linkStep(nodes,node,previous,parallel) {
  if (parallel && !previous.from) throw Error('请先把前一个动作接到触发源。');
  node.from = parallel ? previous.from : previous.id;
  if (parallel && previous.branch) node.branch = previous.branch;
  else delete node.branch;
  // Timing comes from the edge. Only old documents used a second, hidden sync flag.
  node.start = 'after';
  const x = previous.x + (parallel ? 0 : colWidth);
  let y = previous.y + (parallel ? rowHeight : 0);
  const moved = new Set([node.id]);
  for (const id of moved) for (const n of nodes) if (n.from === id) moved.add(n.id);
  const others = nodes.filter(n => !moved.has(n.id));
  const branch = nodes.filter(n => moved.has(n.id));
  while (branch.some(n => others.some(m => Math.abs(n.x-node.x+x-m.x)<158 && Math.abs(n.y-node.y+y-m.y)<94))) {
    y += rowHeight;
  }
  const dx = x-node.x, dy = y-node.y;
  for (const n of branch) { n.x += dx; n.y += dy; }
}

export function expandSyncLinks(graph) {
  const index = new Map(graph.nodes.map(n => [n.id,n]));
  // Process parents first even if the user created their children earlier.
  const visit = node => {
    if (node?.type !== 'motion' || node.start !== 'with') return;
    const parent = index.get(node.from);
    if (parent?.type !== 'motion' || !parent.from) return;
    visit(parent);
    if (node.delay+parent.delay > 3600) return;
    node.delay += parent.delay;
    linkStep(graph.nodes,node,parent,true);
  };
  for (const n of graph.nodes) visit(n);
  return graph;
}
