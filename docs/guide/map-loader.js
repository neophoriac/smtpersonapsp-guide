// Load only the map's dependencies here. The project still owns its active
// world and per-map abort signals. No pending visit can mount a stale view.
import {loadStyles} from './guide-styles.mjs';
import {decorateSidebar} from './sidebar.js';

async function readTemplates(project,starts,signal){
  if(project.querySelector('template[data-atlas-map]'))return project;
  const response=await fetch('assets/map-templates.html',{signal});
  if(!response.ok)throw Error('Missing map templates');
  const template=document.createElement('template');
  template.innerHTML=await response.text();
  const ids=[...template.content.querySelectorAll('template[data-atlas-map]')].map(t=>t.dataset.atlasMap);
  if(ids.length!==Object.keys(starts).length||!Object.keys(starts).every(id=>ids.includes(id)))
    throw Error('Incomplete map templates');
  return template.content;
}

export function createMapLoader({project,keepSelection,starts,signal}){
  let pending,rendererHint;
  function moduleRequest(task){
    return task.catch(cause=>{
      const error=new Error('Map module unavailable',{cause});
      error.name='ModuleLoadError';
      throw error;
    });
  }
  function load(){
    // Fetch and compile the renderer alongside the templates. Atlas still
    // owns the import and startup. Guide-only visits never request it.
    if(!rendererHint&&!signal.aborted){
      rendererHint=document.createElement('link');
      rendererHint.rel='modulepreload';
      rendererHint.href=new URL('../assets/atlas-lib/maplibre-gl.mjs',import.meta.url);
      document.head.append(rendererHint);
      signal.addEventListener('abort',()=>rendererHint.remove(),{once:true});
    }
    return pending??=Promise.all([
      moduleRequest(import('../atlas/atlas.mjs')),moduleRequest(import('../atlas/conversations.js')),
      moduleRequest(import('../atlas/directions.mjs')),moduleRequest(import('../atlas/exploration.mjs')),
      readTemplates(project,starts,signal),moduleRequest(import('../atlas/puzzle-overlay.mjs')),loadStyles('map')
    ]).then(([atlas,talk,travel,explore,root,puzzles])=>{
      signal.throwIfAborted();
      for(const template of root.querySelectorAll('template[data-atlas-map]')){
        decorateSidebar(template,starts[template.dataset.atlasMap].label,keepSelection);
      }
      if(root!==project)project.append(root);
      return {atlas,talk,travel,explore,puzzles};
    }).catch(error=>{pending=undefined;throw error;});
  }
  return load;
}

// Install the host adapters only once, after navigation has been confirmed.
// They observe the same save session across project mounts.
export function setupMapFeatures({talk,travel,explore},host,signal,observeSlot,standalone,edit,refocus){
  const lifetime=new AbortController();
  const abort=()=>lifetime.abort();
  signal.throwIfAborted();
  signal.addEventListener('abort',abort,{once:true,signal:lifetime.signal});
  try{
    return {
      conversations:talk.setupConversations(host,lifetime.signal),
      directions:travel.setupDirections(host,lifetime.signal,edit),
      exploration:explore.setupExploration(host,lifetime.signal,observeSlot,standalone,refocus),
    };
  }catch(error){abort();throw error;}
}
