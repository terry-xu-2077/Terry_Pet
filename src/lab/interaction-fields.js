import {interactionFor,validName} from '../behavior/interactions.js';

export function choices(parent,label,values,value,choose){
  const control=document.createElement('select');
  control.setAttribute('aria-label',label);
  for(const [key,text] of values)control.add(new Option(text,key));
  control.value=value;
  control.onchange=()=>choose(control.value);
  parent.append(control);
  return control;
}

// The same event picker is used when teaching a move and editing any graph step.
export function eventPicker(parent,names,value,choose,{optional=false,label='发出的事件'}={}){
  const items=[...new Set([...names,...(value?[value]:[])])].map(name=>['event:'+name,name]);
  if(optional)items.unshift(['','只做动作']);
  items.push(['new','＋ 新建互动事件']);
  const control=choices(parent,label,items,value?'event:'+value:'',key=>{
    if(key!=='new'){choose(key.slice(6));return;}
    control.value=value?'event:'+value:'';
    const dialog=document.getElementById('newEvent');
    const input=dialog.querySelector('input');
    input.value='';
    input.setCustomValidity('');
    input.oninput=()=>input.setCustomValidity('');
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      const name=input.value.trim();
      if(!validName(name)){input.setCustomValidity('请填写事件名，最多 24 个字');input.reportValidity();return;}
      dialog.close();
      choose(name);
    };
    dialog.showModal();
  });
}
export function interactionFields(parent,node,names,choose){
  const spec=interactionFor(node);
  const fire=node.clip==='fire';
  const block=document.createElement('div');
  block.className='interactionFields';
  const label=document.createElement('b');
  label.textContent=fire?'命中后，对方收到':'互动';
  block.append(label);
  eventPicker(block,names,spec?.event,event=>choose(event?{...(spec??{target:'nearby',when:'start'}),event}:null),{optional:!fire});
  if(spec&&!fire){
    choices(block,'谁会收到',[['nearby','附近的同伴'],['sender','只回给发起者']],spec.target,target=>choose({...spec,target}));
    choices(block,'何时发出',[['start','动作开始时'],['end','动作结束时']],spec.when,when=>choose({...spec,when}));
  }
  parent.append(block);
}
export function setClip(node,key){
  if(node.clip===key)return;
  if(node.clip==='fire'||key==='fire')delete node.interaction;
  node.clip=key;
  delete node.layer;
}
