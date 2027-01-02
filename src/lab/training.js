import {el} from '../app/dom.js';
import {senses,eventTrigger} from '../behavior/interactions.js';
import {eventPicker} from './interaction-fields.js';
import {createPractice} from './practice.js';

// Practice is a temporary audience for the current draft. Closing it leaves
// the player on the same graph, with their selection and local history intact.
export function createTraining({allGraphs,interactionNames,bind}){
  const practice=createPractice();
  const theatre=el('school'),dialog=el('newMove');
  const kind=()=>el('species').value;
  el('watch').onclick=()=>{
    theatre.showModal();
    practice.open(allGraphs(),kind());
  };
  el('backTraining').onclick=()=>theatre.close();
  el('cancelEvent').onclick=()=>el('newEvent').close();
  el('closeMove').onclick=()=>dialog.close();
  el('newMoveButton').onclick=()=>{
    const area=el('chooseEvent');
    let event=kind()==='猫'?senses.scorched:senses.greeted;
    function render(){
      area.replaceChildren();
      eventPicker(area,interactionNames(),event,key=>{event=key;render();},{label:'什么时候出招'});
      const select=area.querySelector('select');
      select.add(new Option('每隔一段时间','timer'),0);
      const pick=select.onchange;
      select.onchange=()=>{if(select.value!=='timer')pick();};
      el('chooseStep').onclick=()=>{
        dialog.close();
        bind(select.value==='timer'?'interval':eventTrigger(event));
      };
    }
    render();
    dialog.showModal();
  };
}
