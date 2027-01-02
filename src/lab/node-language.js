import {interactionFor} from '../behavior/interactions.js';

const events={
  candidate_observe:'注意到同伴',candidate_retreat:'同伴逼近',
  candidate_beg:'可以向主人讨食',candidate_accompany:'主人在工作',candidate_idle:'暂时没别的事',
  candidate_rest:'累了或困了',candidate_explore:'散步时发现目标',candidate_forage:'附近有吃的用的',
  candidate_chase:'想追附近的球',candidate_watch:'球滚过来',candidate_pursue:'发现想追的同伴',
  candidate_settle:'同伴停下了',candidate_trail:'同伴在前面走',candidate_answer:'听见蛙鸣',
  candidate_intercept:'来球够得着',candidate_evade:'球快撞到我',
  decision:'看看现在能做什么'
};
const triggers={update:'每次选择行动',greeted:'同伴向我打招呼',pursued:'同伴追我',scorched:'被熏黑',invitation:'同伴邀请我',
  runFive:'连续跑了 5 秒',typingStart:'主人开始打字',typingEnd:'主人停止打字',sootGone:'身上的灰消退'};
export function wording(n,parent,siblings,summary){
  const caption=summary(n);
  switch(n.type){
    case 'draw':return ['空闲时',caption];
    case 'trigger':return ['当',triggers[n.trigger]??caption];
    case 'timer':return ['每隔',n.max==null?n.min+' 秒':n.min+'～'+n.max+' 秒'];
    case 'event':return [parent?'并且':'当',events[n.signal]??caption];
    case 'condition':return ['如果',caption.replace('？','').replace('>=','至少').replace('<=','最多').replace('<','低于').replace('>','高于')];
    case 'cooldown':return ['用过后要等',caption];
    case 'chance':return ['概率',n.percent+'%'];
    case 'action':return [parent?.type==='motion'?'然后':'就',caption];
    case 'motion':return [parent?.type==='motion'?'然后':parent?.type==='chance'?'':'就',caption];
  }
}
export function effectText(n){
  const spec=interactionFor(n);
  if(!spec)return null;
  const when=spec.when==='hit'?'命中时':spec.when==='end'?'结束时':'开始时';
  return [when+(spec.target==='nearby'?' · 附近同伴':spec.target==='sender'?' · 发起者':' · 对方'),spec.event];
}
