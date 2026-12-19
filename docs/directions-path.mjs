// Street edges have different lengths. On floors a step is one square.
// A landing can be walked away from, but stepping onto stairs triggers a transfer.
function walk(g,starts,goals,phase,roadsOnly,shortest=false){
  const distances=new Map(),previous=new Map(),open=new Set();
  // Both searches use the same legal moves. Break distance ties in favor
  // of fewer damaging steps so an equally short detour never costs HP.
  const better=(a,b)=>!b||(shortest
    ? a.steps<b.steps||(a.steps===b.steps&&a.hits<b.hits)
    : a.hits<b.hits||(a.hits===b.hits&&a.steps<b.steps));
  const valid=i=>!g.variants[i]||g.variants[i]===phase;
  for(const n of starts)if(valid(n)){open.add(n);distances.set(n,{hits:0,steps:0});}
  while(open.size){
    let u;
    for(const n of open)if(u==null||better(distances.get(n),distances.get(u)))u=n;
    open.delete(u);
    if(goals.includes(u)){
      const path=[];
      for(let n=u;n!=null;n=previous.get(n))path.push(n);
      return {path:path.reverse(),...distances.get(u)};
    }
    const distance=distances.get(u);
    const here=g.nodes[u][0],prev=previous.get(u);
    const transfer=g.stairs[u]&&prev!=null&&g.nodes[prev][0]===here;
    for(const edge of g.links[u]){
      const [v,cost]=Array.isArray(edge)?edge:[edge,1];
      if(!valid(v)||roadsOnly&&!g.variants[v]||transfer&&g.nodes[v][0]===here)continue;
      const next={hits:distance.hits+(g.damage[v]?1:0),steps:distance.steps+cost};
      if(!better(next,distances.get(v)))continue;
      distances.set(v,next);previous.set(v,u);open.add(v);
    }
  }
  return null;
}

function segment(g,{area,points}){
  const [,x,y,w,h]=g.areas[area];
  const corners=points.filter(([u,v],i)=>{
    if(!i||i===points.length-1)return true;
    const [a,b]=points[i-1],[c,d]=points[i+1];
    return Math.abs((u-a)*(d-v)-(v-b)*(c-u))>1e-10;
  });
  return {from:[area,...corners[0]],to:[area,...corners.at(-1)],oneWay:points.length>1,
    via:corners.slice(1,-1).map(([u,v])=>[x+u*w,y+v*h]),
    appearance:{lineColor:'#cda6ff',endpointColor:'#ffffff'}};
}

// Retain the walkthrough's verified opening journey in either direction.
function openingLegs(g,reverse){
  return (reverse?[...g.opening].reverse():g.opening).map(({from,to,via})=>{
    const area=from[0],[,x,y,w,h]=g.areas[area];
    const points=[from.slice(1),...via.map(([u,v])=>[(u-x)/w,(v-y)/h]),to.slice(1)];
    return {area,points:reverse?points.reverse():points};
  });
}

export function directions(g,from,to,phase){
  const empty=message=>({message,routes:[],legs:[],levers:[]});
  if(!from||!to)return empty('');
  if(from===to)return empty('Choose a different destination.');
  const starts=g.ends[from]?.[0],goals=g.ends[to]?.[1];
  if(!starts?.length||!goals?.length)return empty('No verified entrance or exit for this direction.');
  const roadPair=starts.every(n=>g.variants[n])&&goals.every(n=>g.variants[n]);
  if(!phase)phase=g.opening?'normal':'alternate';
  let roadsOnly=roadPair;
  let direct=walk(g,starts,goals,phase,roadsOnly,true);
  if(!direct&&roadsOnly){
    roadsOnly=false;
    direct=walk(g,starts,goals,phase,roadsOnly,true);
  }
  if(!direct)return empty('No verified path connects these pins on this map.');
  // Most journeys need one search. Only compare detours when the shortest
  // walk steps onto at least one damage tile.
  const main=direct.hits?(walk(g,starts,goals,phase,roadsOnly)??direct):direct;
  const result=describe(g,from,to,phase,main);
  if(direct.hits<=main.hits||direct.steps>=main.steps||!result.routes.length)return result;
  const alternative=describe(g,from,to,phase,direct);
  if(!alternative.routes.length)return result;
  if(!result.street&&!alternative.street&&alternative.steps>=result.steps)return result;
  result.alternative=alternative;
  result.firstLeg=comparisonLeg(result,alternative);
  alternative.firstLeg=comparisonLeg(alternative,result);
  return result;
}

// Skip identical approaches when focusing a comparison after the overview.
function comparisonLeg(walk,other){
  if(walk.firstLeg<0)return walk.firstLeg;
  const fork=walk.legs.findIndex(({area,points},i)=>{
    const leg=other.legs[i];
    if(points.length<2)return false;
    if(leg?.area!==area||leg.points.length!==points.length)return true;
    return points.some(([x,y],j)=>leg.points[j][0]!==x||leg.points[j][1]!==y);
  });
  return fork<0?walk.firstLeg:fork;
}

function describe(g,from,to,phase,{path,hits:damage,steps}){
  const legs=[],levers=[],puzzles=new Set();
  for(const n of path){
    const [area,x,y]=g.nodes[n];
    if(legs.at(-1)?.area!==area)legs.push({area,points:[]});
    legs.at(-1).points.push([x,y]);
    if(g.panels[n])puzzles.add(g.panels[n]);
    if(g.requiresLever[n])levers.push(g.requiresLever[n]);
  }
  const street=path.filter(n=>g.variants[n]);
  if(phase==='normal'&&street.length&&g.opening?.length){
    const school=g.ends['st-hermelin'][0],hospital=g.ends['mikage-hospital'][0];
    const a=street[0],b=street.at(-1),reverse=hospital.includes(a)&&school.includes(b);
    if(reverse||school.includes(a)&&hospital.includes(b)){
      const start=legs.findIndex(l=>l.area===g.nodes[a][0]);
      const end=legs.findLastIndex(l=>l.area===g.nodes[b][0]);
      legs.splice(start,end-start+1,...openingLegs(g,reverse));
    }
  }
  // Starting inside a room or passage can put its outside door alone
  // on the previous map. Omit only that departure, never a real walk,
  // an explicit door or stair, or the arrival at the other end.
  if(legs.length>1&&legs[0].points.length===1){
    const type=g.places.find(p=>p[0]===from)?.[3];
    const entering=g.variants[path[0]]&&!g.variants[path[1]];
    if(entering||g.interiors[from]||['room','passage','floor-links','dungeon-links'].includes(type))legs.shift();
  }
  const routes=legs.some(l=>l.points.length>1)?legs.map(l=>segment(g,l)):[];
  const inside=g.interiors[from]||g.interiors[to];
  const eastToWest=legs.some((l,i)=>l.area==='d0d-02'&&legs[i+1]?.area==='d0d-00');
  const message=eastToWest?'The subway closes from the east after Saurva.':path.length===1?'Both pins use the same access point.':
    !routes.length?'Use the connecting entrance.':inside?'Inside rooms, the line stops at the door.':'';
  // The town streets form a continuous map. Floor plans can be separated
  // by many unrelated panels. Skip transfer-only landings on first reveal.
  const firstLeg=legs.length>1&&street.length!==path.length
    ?legs.findIndex(leg=>leg.points.length>1):-1;
  // Transitions cost one in the search but aren't floor squares. Town
  // roads have scaled lengths, so never present those as exact step counts.
  const walked=street.length?undefined:steps-path.slice(1).filter((n,i)=>g.nodes[n][0]!==g.nodes[path[i]][0]).length;
  return {legs,routes,message,levers,damage,steps:walked,puzzles:[...puzzles],street:!!street.length,firstLeg};
}
