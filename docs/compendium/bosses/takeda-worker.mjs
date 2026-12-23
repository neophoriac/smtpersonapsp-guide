import {trials} from './takeda-trials.mjs';

// Each worker receives only combat inputs and owns a single comparison.
// Returning the whole result in one message preserves shared card references.
self.onmessage=({data:{start,search}})=>{
  const batch=trials(start,500,search);
  let progress=-1;
  for(;;){
    const step=batch.next();
    if(step.done){
      self.postMessage({result:step.value});
      return;
    }
    const percent=Math.floor(step.value*100);
    if(percent>progress){
      progress=percent;
      self.postMessage({progress:percent});
    }
  }
};
