export const greetingFirePercent = 50;

export const idleTiming = {initial:8, repeat:5};

// Each connected output has one ticket. Disabled and disconnected outputs
// take no part, while explicit timers run independently of this deck.
export function idlePool(species,graph) {
  const timed = [], pool = [];
  for (const sequence of desktopActionSequences[species]) {
    const id='clip_'+sequence[0];
    if(graph.driven(id))timed.push(sequence);
    else if(graph.inDraw(id))pool.push(sequence);
  }
  const tickets=pool.map(([clip])=>'clip_'+clip).concat([...graph.extraDraws.keys()]);
  return {timed,pool,tickets};
}

export function createIdleDraw(species,graph,random) {
  const {timed,pool,tickets} = idlePool(species,graph);
  let deck = [], round = 0, last;
  function draw(gate,values,time) {
    if (!tickets.length) return;
    if (!deck.length) {
      round++;
      deck = [...tickets];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [deck[i],deck[j]] = [deck[j],deck[i]];
      }
    }
    const ticket = deck.pop();
    const extra=graph.extraDraws.get(ticket);
    if(extra){
      const played=gate.drawMotion(ticket,time,values);
      last={time,ticket,output:played?ticket:null,name:extra.name};
      return;
    }
    const chosen = pool.find(([clip]) => gate.test('clip_'+clip,values,time,{draw:ticket}));
    last = {time,ticket,output:chosen ? 'clip_'+chosen[0] : null};
    return chosen;
  }
  return {timed,draw,inspect:() => ({round,last,remaining:deck.length,total:tickets.length})};
}

export const desktopActionSequences = {
  ...Object.fromEntries(['螃蟹','蜗牛','蜜蜂','乌龟','守宫','变色龙'].map(s=>[s,[['trick'],['loading'],['sit'],['sleep']]])),
  浣熊: [['trick'], ['groom'], ['loading'], ['sit'], ['sleep']],
  小鸡: [['peck'], ['loading'], ['sit'], ['sleep']],
  犬: [['loading'], ['wag'], ['roll'], ['sit'], ['stretch'], ['sleep']],
  小恐龙: [['loading'], ['sit'], ['stretch'], ['sleep']],
  玉米蛇: [['trick'], ['loading'], ['sit'], ['sleep']],
  小羊: [['trick'], ['loading'], ['sit'], ['stretch'], ['sleep']],
  兔子: [['trick'], ['groom'], ['loading'], ['sit'], ['sleep']],
  玄凤鹦鹉: [['trick'], ['loading'], ['sit'], ['sleep']],
  猫: [
    ['loading'], ['wash'], ['knead'], ['lieDown', 'sleep', 'wake'], ['stretch']
  ],
  青蛙: [['tilt'], ['croak'], ['jump'], ['sit'], ['sleep']],
  仓鼠: [['stuff'], ['wash'], ['squeak'], ['sit'], ['sleep']],
  鸭: [
    ['flap'], ['march'], ['dance'], ['wag'], ['sit'], ['sleep']
  ]
};
