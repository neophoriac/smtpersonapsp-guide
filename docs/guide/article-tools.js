// Page-specific imports stay literal so the Pages packager can rebase them.
// The module cache retains code. Each UI owner handles its own visit state.
export async function articleTools(key){
  const tools=[];
  if(key==='characters')tools.push(import('../reference/characters.js'));
  if(key==='skills')tools.push(import('../compendium/skills.js'));
  if(key==='party')tools.push(import('../party/party.mjs'));
  if(key==='formations')tools.push(import('../party/formations.mjs'));
  if(key==='demons')tools.push(import('../compendium/demons.js'));
  if(key.startsWith('demons/'))tools.push(import('../compendium/contact-replies.js'));
  if(key==='bosses')tools.push(import('../compendium/boss-index.js'));
  if(key.startsWith('bosses/'))tools.push(import('../compendium/bosses/boss-party.mjs'));
  if(key==='bosses/takeda-strategy')tools.push(import('../compendium/bosses/takeda-view.mjs'));
  if(key.startsWith('stats'))tools.push(import('../reference/stats-calc.js'));
  if(key.startsWith('personas')||key.startsWith('demons/'))tools.push(import('../compendium/personas.js'));
  if(/^(demons|personas)\//.test(key))tools.push(import('../compendium/compendium.mjs'));
  try{return Object.assign({},...await Promise.all(tools));}
  catch(cause){
    const error=new Error('Could not load tools for '+key,{cause});
    error.name='ModuleLoadError';
    throw error;
  }
}
