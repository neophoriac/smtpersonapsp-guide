// Street edges have different lengths. On floors a step is one square.
// A landing can be walked away from, but stepping onto stairs triggers a transfer.
function walk(g,starts,goals,phase,roadsOnly,mode='shortest',transfers){
  const distances=new Map(),previous=new Map(),open=new Set();
  // Both the forward walk and the unrestricted safe walk minimize damage.
  const compare=mode==='shortest'
    ? (a,b)=>a.steps-b.steps||a.hits-b.hits||a.special-b.special
    : (a,b)=>a.hits-b.hits||a.steps-b.steps||a.special-b.special;
  const better=(a,b)=>!b||compare(a,b)<0;
  // A shared room picture can have entrances on both visits. Only a
  // definite late endpoint selects the later layout at a shared street pin.
  const later=pattern=>[starts,goals].some(group=>group.every(n=>pattern.test(g.nodes[n][0])));
  const school=later(/^(d0a-0[345]|d17-|d23-)/);
  const late=school||later(/^(d11-01|d15-00)$/);
  const valid=i=>{
    const area=g.nodes[i][0];
    if(late?area==='d11-00'||area==='d0d-02':area==='d11-01')return false;
    if(area.startsWith('d0a-')&&school!==(area>='d0a-03'))return false;
    return !g.variants[i]||g.variants[i]===phase;
  };
  for(const n of starts)if(valid(n)){open.add(n);distances.set(n,{hits:0,steps:0,special:0});}
  while(open.size){
    let u;
    for(const n of open)if(u==null||better(distances.get(n),distances.get(u)))u=n;
    open.delete(u);
    if(goals.includes(u)){
      const path=[],turns=[];
      for(let n=u;n!=null;n=previous.get(n)){
        path.push(n);
        const turn=g.turns?.[n];
        if(turn&&n!==u)turns.push({...turn,move:previous.has(n)?distances.get(n).move||'forward':'start'});
      }
      return {path:path.reverse(),turns:turns.reverse(),...distances.get(u)};
    }
    const distance=distances.get(u);
    const here=g.nodes[u][0],prev=previous.get(u);
    const transfer=g.stairs[u]&&prev!=null&&g.nodes[prev][0]===here;
    // Multiple hall doors can share a town entrance. Leaving and immediately
    // coming back through that pin cannot move you across the hall.
    const justExited=g.variants[u]&&prev!=null&&!g.variants[prev];
    const landings=transfers?.[u]?.flatMap(t=>t.landings);
    for(const edge of landings?g.links[u].concat(landings):g.links[u]){
      const [v,cost,move]=Array.isArray(edge)?edge:[edge,1];
      if(move&&mode==='forward')continue;
      if(!valid(v)||(roadsOnly||justExited)&&!g.variants[v]||transfer&&g.nodes[v][0]===here)continue;
      const next={hits:distance.hits+(g.damage[v]?1:0),steps:distance.steps+cost,
        special:distance.special+(move?1:0),move};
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
    // Keep the tip of a push when the player must turn around and re-enter.
    return (a===c&&b===d)||Math.abs((u-a)*(d-v)-(v-b)*(c-u))>1e-10;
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
    if(reverse)points.reverse();
    // The opening walk uses hand-drawn bends, but its endpoints are the
    // normal street nodes. Recover their IDs for ward and entrance cues.
    const node=([u,v])=>g.nodes.findIndex(([id,a,b],i)=>id===area&&g.variants[i]==='normal'&&
      Math.abs(u-a)<1e-6&&Math.abs(v-b)<1e-6);
    return {area,points,startNode:node(points[0]),endNode:node(points.at(-1))};
  });
}

const empty=message=>({message,routes:[],legs:[],levers:[]});

function isRide(g,start,end){
  return g.ends[start]?.[1].some(n=>g.transfers?.[n]?.some(ride=>
    ride.type==='elevator'&&ride.stop===start&&ride.landings.some(v=>g.ends[end]?.[0].includes(v))));
}

export function directions(g,from,to,phase,via=[]){
  if(!from||!to)return empty('');
  if(via.length){
    // Bound the number of searches a shared URL can request. Never silently
    // skip a missing stop or substitute a direct path for a broken trip.
    if(via.length>32)return empty('This route has too many stops.');
    const known=new Set(g.places.map(p=>p[0]));
    if(![from,...via,to].every(id=>known.has(id)))return empty('This route has an unknown stop.');
    const parts=[];
    let start=from;
    for(const [index,end] of [...via,to].entries()){
      if(index>0&&index<via.length&&isRide(g,start,end)){
        start=end;
        continue;
      }
      const part=between(g,start,end,phase);
      if(!part.legs.length)return empty(part.message);
      parts.push(part);
      start=part.arrival||end;
    }
    if(!parts.some(p=>p.routes.length))return empty('These stops share an entrance.');
    const result=joinWalks(g,parts);
    if(parts.some(p=>p.alternative)){
      const other=joinWalks(g,parts.map(p=>p.alternative||p));
      result.alternative=other;
      result.firstLeg=comparisonLeg(result,other);
      other.firstLeg=comparisonLeg(other,result);
    }
    return result;
  }
  return between(g,from,to,phase);
}

// Keep each visit, including a return to the same floor or room. A transfer
// can put the stair we just reached at the start of the next walk as well.
function joinWalks(g,parts){
  const legs=[],routes=[];
  for(const part of parts){
    const first=part.legs[0];
    const skip=part.legs.length>1&&first.points.length===1&&first.endNode!=null&&first.endNode===legs.at(-1)?.endNode?1:0;
    // Two rooms can open onto the same square. Keep both instructions
    // and a matching marker for each stop, even if there's no line.
    for(let i=skip;i<part.legs.length;i++){
      legs.push(part.legs[i]);
      routes.push(part.routes[i]??segment(g,part.legs[i]));
    }
    legs[legs.length-1]={...legs.at(-1),stop:part.to};
  }
  const sum=key=>parts.reduce((n,p)=>n+p[key],0);
  const unique=key=>[...new Set(parts.flatMap(p=>p[key]))];
  const street=parts.some(p=>p.street);
  // A shared doorway is a local detail, not a warning about the entire trip.
  const notes=parts.filter(p=>p.routes.length&&p.message).map(p=>p.message);
  return {legs,routes,to:parts.at(-1).to,street,steps:street?undefined:sum('steps'),
    damage:sum('damage'),special:sum('special'),turns:parts.flatMap(p=>p.turns),
    levers:unique('levers'),puzzles:unique('puzzles'),message:[...new Set(notes)].join(' '),
    firstLeg:legs.findIndex(l=>l.points.length>1)};
}

function blockedEndpoint(g,id,starting){
  if(g.locked?.includes(id))return 'This door is locked on this visit. Choose a pin in the corridor outside.';
  if(id.startsWith('boss-alice-'))return 'Alice appears at random. Choose a nearby staircase as your starting point.';
  if(starting&&g.ends[id]?.[1].length)return 'This pin only works as a destination. Choose a starting point outside the room.';
  if(!starting&&g.ends[id]?.[0].length)return 'This door only lets you out. Choose another entrance.';
  return 'No verified entrance or exit for this direction.';
}

function disconnected(g,starts,goals){
  const a=g.nodes[starts[0]][0],b=g.nodes[goals[0]][0];
  if([a,b].includes('d11-00')&&[a,b].some(x=>x==='d11-01'||x==='d15-00'))
    return 'These pins belong to different visits. Choose both pins after Mana Castle or both after Deva Yuga.';
  if([a,b].every(x=>x.startsWith('d0a-'))&&(a<'d0a-03')!==(b<'d0a-03'))
    return 'The school changes between visits. Choose both pins in layout I or both in layout II.';
  if(goals.every(n=>g.transfers?.[n]?.some(t=>t.type==='pit')))
    return 'You can’t walk to this pit from here. Choose a pit beside a clear path.';
  if(/^d1[a-e]-/.test(a)&&/^d(?:1[89f]|2[12])-/.test(b))
    return 'Defeat the tower boss to return to Class 1-1. Choose a pin there to plan the next walk.';
  return 'No verified path connects these pins on this map.';
}

function between(g,from,to,phase){
  if(from===to)return empty('Choose a different destination.');
  const starts=g.ends[from]?.[0],goals=g.ends[to]?.[1];
  if(!starts?.length)return empty(blockedEndpoint(g,from,true));
  if(!goals?.length)return empty(blockedEndpoint(g,to,false));
  if(to.startsWith('boss-alice-')&&starts.some(n=>g.nodes[n][0]===g.nodes[goals[0]][0]))
    return empty('You’re on the right floor. Walk around here for a chance to meet Alice.');
  const roadPair=starts.every(n=>g.variants[n])&&goals.every(n=>g.variants[n]);
  if(!phase)phase=g.opening?'normal':'alternate';
  let roadsOnly=roadPair;
  let direct=walk(g,starts,goals,phase,roadsOnly);
  if(!direct&&roadsOnly){
    roadsOnly=false;
    direct=walk(g,starts,goals,phase,roadsOnly);
  }
  // Use lifts, pits and through rooms only when an ordinary walk cannot
  // reach the goal. This also preserves the walkthrough's explicit stops.
  const transfers=direct?undefined:g.transfers;
  if(transfers)direct=walk(g,starts,goals,phase,roadsOnly,'shortest',transfers);
  if(!direct)return empty(disconnected(g,starts,goals));
  // A forward slide or turn needs no second search or comparison.
  let main=direct.hits||direct.special?(walk(g,starts,goals,phase,roadsOnly,'forward',transfers)??direct):direct;
  // If walking forward still takes us through turn tiles, skip the longer
  // sequence of re-entries. Starting on a tile isn't an entry. Keep a safer
  // choice when damage is at stake, using shortcuts on that walk too.
  if(direct.special&&direct.steps<main.steps&&main.turns.some(t=>t.move==='forward')){
    if(direct.hits>main.hits)main=walk(g,starts,goals,phase,roadsOnly,'safe',transfers)??main;
    else main=direct;
  }
  const result=describe(g,from,to,phase,main);
  if(direct.steps>=main.steps||!result.routes.length)return result;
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

function describe(g,from,to,phase,{path,hits:damage,steps,turns,special}){
  const legs=[],levers=[],puzzles=new Set();
  let turnIndex=0;
  for(const [index,n] of path.entries()){
    const [area,x,y]=g.nodes[n];
    if(legs.at(-1)?.area!==area||legs.at(-1)?.stop)legs.push({area,points:[],startNode:n});
    const leg=legs.at(-1);
    // Keep visits on their actual leg, including a return to the same floor.
    // A turn tile used as the destination needs no onward move.
    if(g.turns?.[n]&&index<path.length-1){
      (leg.turns??=[]).push({...turns[turnIndex++],offset:leg.points.length});
    }
    leg.points.push([x,y]);
    leg.endNode=n;
    const transfer=g.transfers?.[n]?.find(t=>t.landings.includes(path[index+1]));
    if(transfer)leg.stop=transfer.stop;
    if(g.panels[n])puzzles.add(g.panels[n]);
    if(g.requiresLever[n])levers.push(g.requiresLever[n]);
  }
  // Each leg boundary is a transition, even two doors on the same floor.
  // Count before replacing the opening streets or hiding a departure.
  const walked=steps-(legs.length-1);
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
  if(legs.length>1&&legs[0].points.length===1&&!legs[0].stop&&legs[0].area!=='d08-04'){
    const type=g.places.find(p=>p[0]===from)?.[3];
    const entering=g.variants[path[0]]&&!g.variants[path[1]];
    if(entering||g.interiors[from]||['room','passage','floor-links','dungeon-links'].includes(type))legs.shift();
  }
  const routes=path.length>1?legs.map(l=>segment(g,l)):[];
  const arrival=g.shared?.[to]?.find(id=>g.ends[id][1].includes(path.at(-1)));
  const origin=g.interiors[from]||g.shared?.[from]?.find(id=>g.ends[id][0].includes(path[0]))||from;
  const leaving=g.transfers?.[path[0]]?.find(t=>t.type==='room'&&t.stop===origin);
  if(leaving&&legs[0].stop!==origin)legs[0].exit={room:origin,side:leaving.side};
  const inside=g.interiors[from]||g.interiors[to]||arrival||g.shared?.[from];
  const eastToWest=legs.some((l,i)=>l.area==='d0d-02'&&legs[i+1]?.area==='d0d-00');
  const message=eastToWest?'The subway closes from the east after Saurva.':path.length===1?'Both pins use the same access point.':
    !routes.length?'Use the connecting entrance.':inside?'Inside rooms, the line stops at the door.':'';
  // The town streets form a continuous map. Floor plans can be separated
  // by many unrelated panels. Skip transfer-only landings on first reveal.
  const firstLeg=legs.length>1&&street.length!==path.length
    ?legs.findIndex(leg=>leg.points.length>1):-1;
  // Town roads have scaled lengths, so never present those as exact steps.
  return {legs,routes,to,arrival,message,levers,damage,steps:street.length?undefined:walked,turns,special,puzzles:[...puzzles],street:!!street.length,firstLeg};
}
