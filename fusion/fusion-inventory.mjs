// Read the numbered slot's fusion fields only. Older tracker snapshots may
// predate the inventory, in which case the full calculator still works.
export function fusionData(data,engine,characterCount){
  const f=data?.fusion;
  const ids=(list,limit,catalog)=>Array.isArray(list)&&list.length<=limit&&
    list.every(id=>catalog.has(id));
  if(!f||!ids(f.cards,12,engine.cards)||!ids(f.stock,32,engine.personas)||
     !ids(f.room,16,engine.personas)||!f.room.every(id=>f.stock.includes(id))||
     !f.items||typeof f.items!=='object'||Array.isArray(f.items)||
     !Object.entries(f.items).every(([i,n])=>engine.items.has(+i)&&Number.isInteger(n)&&n>0&&n<=127)||
     !Number.isInteger(data.moon)||data.moon<0||data.moon>15||
     !Array.isArray(data.members)||!data.members.length||
     !data.members.every(m=>Number.isInteger(m?.id)&&m.id>=1&&m.id<=characterCount&&Number.isInteger(m.level)&&m.level>0&&m.level<=99))return null;
  const members=data.members.map(({id,level,personaLevel})=>({id,level,personaLevel}));
  return {members,moon:data.moon,bag:f.items,cards:f.cards,room:f.room,stock:f.stock};
}

// Keep the catalog order of the hand to preserve the engine's pair ordering.
// Check at most 66 pairs per Persona when a new save arrives.
export function readyRecipes(engine,personas,hand,bag){
  const result=new Map();
  for(const p of personas){
    const rows=engine.recipes(p,hand).filter(r=>!r.need.length||r.need.some(id=>bag[id]));
    if(rows.length)result.set(p.id,rows);
  }
  return result;
}
