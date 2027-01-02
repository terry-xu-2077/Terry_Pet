import {rules,signals} from '../behavior/graph-catalog.js';

import {idleTiming} from '../behavior/sequences.js';

export const idleDrawHelp = '空闲时间首次累计 '+idleTiming.initial+' 秒后抽一张，之后每次等 '+idleTiming.repeat+' 秒。抽过的牌本轮不放回。抽中后再检查条件和概率，没通过就跳过，不补抽。';

const checks = {
  beg:'饱腹度检查',rest:'体力与睡意',accompany:'主人工作状态',idle:'行为决策',
  explore:'自主散步与查看',forage:'资源探测',social:'同伴接近与邀约',answer:'同伴叫声',
  antic:'捕猎目标探测',observe:'同伴位置',pursue:'同伴位置',retreat:'同伴距离',
  trail:'同伴移动',settle:'同伴停留',watch:'球路预测',chase:'球路与兴趣',
  intercept:'球路预测',evade:'球路预测'
};
const inputs = {
  mouse:'独处计时',type:'键盘位置',doze:'抚摸计时',purr:'抚摸计时',quickWag:'起身与醒来',
  tap:'桌面点击',food:'食物位置',music:'音乐状态',fly:'散步目标',look:'视线目标',
  circle:'屏幕扫描',greet:'同伴会面',wander:'桌面活动调度'
};

// An unconnected event keeps its native producer. Resolve shared event references
// from the current draft so a global edit is visible before saving.
export function eventOrigin(event,rule,global,nodes,summary) {
  const {signal} = event;
  const driver = nodes.get(event.from);
  if (driver) return {label:summary(driver),detail:'由左侧的'+(driver.type === 'timer' ? '定时器' : '运行时触发器')+'驱动。',target:driver.id};
  if (signal.startsWith('shared_')) {
    const id = 'source_'+signal.slice(7);
    const source = global.nodes.find(n => n.id === id);
    const input = global.nodes.find(n => n.id === source.from);
    return {label:'全局 · '+(input ? summary(input) : source.name),
      detail:'来自全局画布「'+source.name+'」，检查「'+signals[source.signal]+'」。',global:id,driver:input};
  }
  if (signal.startsWith('candidate_')) {
    const id = signal.slice(10);
    if (id === 'explore') return {label:checks.explore,rule:'wander',candidate:id,
      detail:'桌面宠物正在散步，或到达兴趣点停下查看时，系统根据好奇心、疲劳和饱腹度等计算探索分数。分数大于 0 才能参与决策。'};
    return {label:checks[id] ?? '行为决策',candidate:id,
      detail:'宠物每次决策时检查「'+rules[id].name+'」的场景条件，候选分数大于 0 时可用。'};
  }
  if (signal.startsWith('clip_')) return {label:'空闲动作抽签',detail:idleDrawHelp};
  if (signal !== 'ready') return {label:'运行时状态',detail:'运行时检查「'+signals[signal]+'」，满足状态要求时通过。'};
  if (!rule) return {label:'运行时首次检查',detail:'独立动作在首次检查时触发一次。可接定时器或运行时触发器。'};
  if (rule.spec) return {label:rule.group === '家具互动' ? '家具互动检测' : '趣事场景检测',
    detail:'由「'+rule.group+'」检查场景。「'+rule.trigger+'」时才有机会触发。'};
  if (rule.sequence) return {label:'空闲动作抽签',detail:idleDrawHelp};
  return {label:inputs[rule.id] ?? '行为决策',detail:'由桌面宠物在「'+rule.trigger+'」时检查这条路径。'};
}
