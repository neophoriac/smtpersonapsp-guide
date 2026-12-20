// --- Fusion, as the game resolves it without an item (0xE33B8) --------------
// The arcana comes from the cards' races; the result is the lowest-level
// Persona of that arcana above floor((L1+L2)/2)+3 that needs no totem, else
// the highest one that needs none. A totem Persona comes from any pair of its
// arcana with its totem; a paired one only from its two cards and totem.
// Exported for the tests (tools/tests/personas.test.cjs), which check its rows against the game.
export function fusionTools(data){
  const F=data.fusion,byId=new Map(data.personas.map(p=>[p.id,p]));
  const gated=new Set(F.roster);
  const arcanaOf=(a,b)=>F.chart[a.raceId-1][b.raceId-1];
  function result(a,b){
    const A=arcanaOf(a,b);
    if(!A)return 0;
    const [first,count]=F.blocks[A-1],target=Math.floor((a.level+b.level)/2)+3;
    let found=0;
    for(let id=first+count-1;id>=first;id--){
      if(gated.has(id))continue;
      found=id;
      if(byId.get(id).level>target)return id;
    }
    return found;
  }
  // The skill a card passes on (0xE4A78): the card demon's type orders the
  // inheritable groups; the first listed skill the demon knows, the Persona
  // lacks and accepts is the one.
  function inherited(p,card){
    const type=F.raceType[card.raceId-1];
    for(const g of F.inherit.byType[type-1]){
      const [start,count]=F.inherit.groups[g];
      for(let k=start;k<start+count;k++){
        const id=F.inherit.list[k];
        if(!card.skills.includes(id)||p.skills.some(s=>s.id===id)||!p.accepts[F.skills[id].category])continue;
        return id;
      }
    }
    return 0;
  }
  const typePair=(a,b)=>F.typePair[4*(F.raceType[a.raceId-1]-1)+F.raceType[b.raceId-1]-1];
  const orderPair=(a,b)=>F.orderPair[8*F.orderClass[a.raceId-1]+F.orderClass[b.raceId-1]];
  // A Persona's recipes, then its gem routes: pairs that make another Persona of its arcana, which a gem moves
  // onto this one. The card's skill is checked against this Persona, the final result (0xE4A78 after the shift).
  function recipes(p){
    const cards=F.cards,out=[];
    const pair=p.totem?.pair,via=new Map(p.gems.map(r=>[r.from,r.names]));
    for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++){
      const a=cards[i],b=cards[j];
      let gems=null;
      if(pair){if(!(pair.includes(a.id)&&pair.includes(b.id)))continue;}
      else if(p.totem){if(arcanaOf(a,b)!==p.arcanaId)continue;}
      else{const id=result(a,b);if(id!==p.id){if(!via.has(id))continue;gems=via.get(id);}}
      out.push({a,b,gems,type:typePair(a,b),order:orderPair(a,b),skills:[inherited(p,a),inherited(p,b)]});
    }
    return out.sort((x,y)=>x.a.level+x.b.level-(y.a.level+y.b.level)||x.a.level-y.a.level||x.a.id-y.a.id||x.b.id-y.b.id);
  }
  // Every plain fusion of one card with each other card, weakest result first.
  function fusions(own){
    const out=[];
    for(const b of F.cards){
      if(b.id===own.id)continue;
      const id=result(own,b);
      if(!id)continue;
      const p=byId.get(id);
      out.push({a:own,b,p,type:typePair(own,b),order:orderPair(own,b),skills:[inherited(p,own),inherited(p,b)]});
    }
    return out.sort((x,y)=>x.p.level-y.p.level||x.b.level-y.b.level||x.b.id-y.b.id);
  }
  return {recipes,fusions,byId};
}

// Keep the main search and the recipe table in sync, including the skill
// the card can actually pass and the gem needed for a shifted result.
export function recipeText(row,data,separator=' '){
  const {a,b,type,order,skills,gems}=row;
  const labels=data.copy.page;
  return [a.name,b.name,a.race,b.race,...(gems||[]),labels.typeLabels[type],
    labels.orderLabels[order],...(order?skills.filter(Boolean).map(id=>data.fusion.skills[id].name):[])].join(separator);
}
