import {collectedPins} from '../tracker/checklists/collection-state.mjs';
import {renderCollection} from '../tracker/checklists/collection-controls.mjs';

// Each mounted world borrows a snapshot. All edits go through the same session
// as the tracker, including the answers that need a count instead of a flag.
export function createMapProgress(data,session){
  const listeners=new Set();
  const boxes=new Map(data.objects.filter(o=>o.item).map(o=>[o.bit,o]));
  const rewards=new Map(data.rewards.filter(r=>!r.trap).map(r=>[r.id,r]));
  function adapter(world){
    return {placeProgress:{
      icon:'assets/icons/collected.svg',color:'#62576e',
      hideCollectedKey:'persona:ulus10432:hide-collected:v1',
      subscribe(publish,signal){
        if(signal.aborted)return;
        const update=()=>publish(collectedPins(data,session.snapshot(),world));
        listeners.add(update);
        signal.addEventListener('abort',()=>listeners.delete(update),{once:true});
        update();
      }
    }};
  }
  function decorate(target,id,state){
    const box=boxes.get(data.pinBits[id]),rule=rewards.get(id);
    renderCollection(target,box||rule,state,session,true);
  }
  return {adapter,decorate,refresh(){for(const update of listeners)update();}};
}
