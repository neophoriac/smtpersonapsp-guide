// The story button and sidebar are present on every page. Their empty state
// is generated from the same records as the board. Only the tracker creates
// a save session, including for automatic reconnect on a reading page.
import {trackerShortcut,setupPartyShortcut} from './sidebar.js';
import {initialProgress} from './page-shelf.js';

const savedKey=/^persona:ulus10432:(?:tracker|system|tracker-layout|mapped|webdav|dropbox):/;
function hasPreferences(){
  try{return Object.keys(localStorage).some(key=>savedKey.test(key));}
  catch{return false;}
}
export function createProgress({guide,layout,pages,signal,currentPin}){
  let pending,tracker;
  const chip=guide?.querySelector('.story-chip');
  const progress=layout&&trackerShortcut(layout);
  if(layout){
    progress?.(initialProgress);
    setupPartyShortcut(layout,listener=>listener({data:null}),signal);
    chip.addEventListener('click',openStory,{signal});
    window.addEventListener('storage',event=>{
      if(!tracker&&savedKey.test(event.key))load().catch(report);
    },{signal});
  }
  function report(error){
    if(signal.aborted)return;
    const status=document.getElementById('load-status');
    const retry=document.createElement('button');
    retry.type='button';
    const reload=error.name==='ModuleLoadError';
    retry.textContent=reload?'Reload':'Retry';
    retry.onclick=reload?()=>location.reload():()=>{status.hidden=true;openStory();};
    status.replaceChildren('Couldn’t load progress. ',retry);
    status.hidden=false;
    console.warn('Progress unavailable',error);
  }
  async function openStory(){
    if(chip.hasAttribute('aria-busy'))return;
    const address=location.href;
    chip.setAttribute('aria-busy','true');
    try{
      const session=await load();
      if(!signal.aborted&&location.href===address&&chip.isConnected)session.showStory(true,true);
    }catch(error){report(error);}
    finally{chip.removeAttribute('aria-busy');}
  }
  async function importTracker(){
    try{return await import('../tracker/tracker.mjs');}
    catch(cause){
      // A failed module (including a dependency) stays in the browser's
      // module map. A new document can retry it. Article fetches can retry here.
      const error=new Error('Progress module unavailable',{cause});
      error.name='ModuleLoadError';
      throw error;
    }
  }
  function load(){
    return pending??=Promise.all([importTracker(),guide&&pages.load('tracker')]).then(([module])=>{
      signal.throwIfAborted();
      tracker=module.setupTracker(guide,signal,currentPin,progress);
      if(layout){
        chip.removeEventListener('click',openStory);
        setupPartyShortcut(layout,tracker.observeSlot,signal);
      }
      return tracker;
    }).catch(error=>{pending=undefined;throw error;});
  }
  const restore=guide&&hasPreferences();
  return {
    load,
    prepare(page){
      if(tracker)return tracker;
      if(restore||!page||/^(tracker|party|battle-planner|fusion|demons|personas|bosses)(\/|$)/.test(page.dataset.page)||
         page.querySelector('[data-side-step],[data-saved-quiz],[data-saved-alaya],[data-boss-check]'))return load();
    },
    get current(){return tracker;}
  };
}
