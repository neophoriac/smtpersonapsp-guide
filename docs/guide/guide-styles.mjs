// Static entry pages and in-app navigation share one stylesheet policy.
// Leave inactive links in cascade order, without a URL for the browser to fetch.
const groups=[
  ['reader','guide-shell'],
  ['map','atlas'],
  ['','guide'],
  ['map','map-view direction-card pin-cards puzzle conversations'],
  ['reader','search'],
  ['catalog','stores inventory skills statuses casinos characters demons fusion-marks'],
  ['fusion','fusion/fusion'],
  ['catalog','personas igor negotiation stats'],
  ['reader','tracker'],
  ['party','party'],
  ['optional','optional'],
  ['tracker','tracker-board tracker-connections'],
];

function needed(group,key){
  switch(group){
    case '':return true;
    case 'reader':return key!=='map';
    case 'catalog':return /^(items-|stores|skills|statuses|casino|characters|demons|bosses|personas|persona-plans|igor|negotiation|stats|fusion|party|formations|battle-planner)/.test(key);
    case 'optional':return key!=='map'&&key!=='guide';
    case 'party':return key==='party'||key==='formations'||key==='battle-planner'||/^snow-(hypnos|nemesis|thanatos(?:-later)?)$/.test(key);
    default:return group===key;
  }
}
export function styleLinks(key){
  return groups.flatMap(([group,files])=>{
    const active=needed(group,key);
    if(!active&&key==='map')return [];
    return files.split(' ').map(file=>'<link rel="stylesheet" data-sheet="'+group+'" '+
      (active?'href':'data-href')+'="'+file+'.css">');
  }).join('\n');
}

const requests=new WeakMap();
function enable(link){
  if(requests.has(link))return requests.get(link);
  const request=new Promise((resolve,reject)=>{
    const cleanup=()=>{link.onload=link.onerror=null;};
    link.onload=()=>{
      cleanup();
      link.removeAttribute('data-href');
      resolve();
    };
    link.onerror=()=>{
      cleanup();
      requests.delete(link);
      link.removeAttribute('href');
      reject(Error('Could not load '+link.dataset.href));
    };
    link.href=link.dataset.href;
  });
  requests.set(link,request);
  return request;
}
export function loadStyles(key){
  const sheets=document.head.querySelectorAll('link[data-sheet][data-href]');
  return Promise.all([...sheets].filter(link=>needed(link.dataset.sheet,key)).map(enable));
}
