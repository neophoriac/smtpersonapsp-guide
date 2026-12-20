// Fusion calculations. Pure functions over the guide tables: no DOM, no state.
// The rules and code offsets are in private-research/fusion/README.md; check-calculator.cjs there runs
// these functions against the game's own code.
//
// Card A is the first card picked and card B the second. Type pair codes: 0 unaffected by Types,
// 1 same Type, 2 opposed Types. Order pair codes: 0 no skill, 1 same order, 2 compatible, 3 incompatible.

export const STAT_KEYS=['St','Vi','Dx','Ag','Lu'];

export function createEngine(D){
  const F=D.fusion;
  const personas=new Map(D.personas.map(p=>[p.id,p]));
  const cards=new Map(D.cards.map(c=>[c.id,c]));
  const items=new Map(D.items.map(i=>[i.id,i]));
  const roster=new Set(F.roster);

  const arcanaOf=(a,b)=>a.id===b.id?0:F.chart[a.raceId-1][b.raceId-1];
  const typePair=(a,b)=>F.typePair[4*(F.raceType[a.raceId-1]-1)+F.raceType[b.raceId-1]-1];
  const orderPair=(a,b)=>F.orderPair[8*F.orderClass[a.raceId-1]+F.orderClass[b.raceId-1]];

  // The lowest-level Persona of the arcana above floor((L1+L2)/2)+3, else the highest; totem Personas are
  // never picked here (0xE3A10-0xE3ACC).
  function plain(a,b,arcana=arcanaOf(a,b)){
    if(!arcana)return 0;
    const [first,count]=F.blocks[arcana-1],target=Math.floor((a.level+b.level)/2)+3;
    let found=0;
    for(let id=first+count-1;id>=first;id--){
      if(roster.has(id))continue;
      found=id;
      if(personas.get(id).level>target)return id;
    }
    return found;
  }

  // The result with an item: a paired totem needs both of its cards, any other totem its own arcana, and
  // a gem steps the plain result within the arcana. Returns null for a prohibited pair.
  function resolve(a,b,itemId=0){
    const arcana=arcanaOf(a,b);
    if(!arcana)return null;
    const item=items.get(itemId);
    const base=plain(a,b,arcana);
    if(item?.class==='totem'){
      const p=personas.get(D.totems[item.id]);
      const met=p.totem.pair?p.totem.pair.includes(a.id)&&p.totem.pair.includes(b.id):p.arcanaId===arcana;
      if(met)return {id:p.id,base,via:'totem'};
    }
    if(item?.class==='gem'){
      const to=D.gemMap[base]?.[item.id];
      if(to)return {id:to,base,via:'gem'};
    }
    return {id:base,base,via:null};
  }

  // The skill a card passes on (0xE4A78): its demon type orders the groups to try; the first listed skill
  // the card knows, the Persona lacks and accepts wins.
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
  const accepts=(p,skill)=>!p.skills.some(s=>s.id===skill)&&!!p.accepts[F.skills[skill].category];

  // Everything a fusion of card A then card B makes, without an accident.
  function outcome({a,b,itemId=0,moon=0}){
    const r=resolve(a,b,itemId);
    if(!r)return null;
    const p=personas.get(r.id),item=items.get(itemId)??null;
    const type=typePair(a,b),order=orderPair(a,b);
    const base=[...p.stats];
    const parts={type:[0,0,0,0,0],order:[0,0,0,0,0],item:[0,0,0,0,0]};
    let ma=p.ma,md=p.md,maType=0,maItem=0,mdItem=0;
    if(type===1){
      maType=F.rules.sameType.ma;
      let best=0;
      for(let k=1;k<5;k++)if(base[k]>base[best])best=k;
      parts.type[best]=F.rules.sameType.best;
    }
    if(order===1||order===3)parts.order.fill(order===1?1:-1);
    // Whether the item does something (result +8): it is used up only then.
    let applies=false,itemSkill=0;
    if(item){
      if(item.class==='stat'){applies=true;parts.item[STAT_KEYS.indexOf(item.stat)]=item.amount;}
      else if(item.class==='magic'){applies=true;maItem=item.ma;mdItem=item.md;}
      else if(item.class==='skill'&&item.skill){applies=accepts(p,item.skill);if(applies)itemSkill=item.skill;}
      else if(item.class==='gem'||item.class==='totem')applies=r.via===item.class;
    }
    const stats=base.map((v,k)=>Math.max(1,v+parts.type[k]+parts.order[k]+parts.item[k]));
    ma+=maType+maItem;md+=mdItem;
    const passer=order===2?a:order?b:null;
    const cardSkill=passer?inherited(p,passer):0;
    const potential=p.fixedPotential?16:F.potential[D.moon.fold[moon&15]][b.raceId-1];
    const accident=roster.has(p.id)?null:accidentOdds(type);
    return {persona:p,a,b,item,applies,random:item?.class==='random',via:r.via,plainId:r.base,
      type,order,stats,baseStats:base,parts,ma,md,maType,maItem,mdItem,
      skill:itemSkill||cardSkill,skillFrom:itemSkill?item:cardSkill?passer:null,cardSkill,passer,
      potential,accident,needs:Math.max(1,p.level-10)};
  }

  // Accident chance and the share of each kind once one happens (0xE5284-0xE52C0, rules.accidentShares):
  // skill mix-up, St..Lu +2, St..Lu -5, a Fool, a random arcana.
  function accidentOdds(type){
    const shares=F.rules.accidentShares[type];
    return {inN:F.rules.accidentOdds[type],shares:{mixup:shares[0],plus:shares[1],minus:shares[2],fool:shares[3],arcana:shares[4]}};
  }

  // Random-effect items: chances out of 256 and the skills the moon offers (16 entries, repeats count twice).
  function randomEffect(moon,persona){
    const list=D.random.skills[D.moon.fold[moon&15]];
    const counts=new Map();
    for(const id of list)counts.set(id,(counts.get(id)??0)+1);
    // Known or incompatible skills still take up rolls. The game doesn't reroll them.
    const skills=[],noEffect=[];
    for(const [id,n] of counts){
      const group=persona&&!accepts(persona,id)?noEffect:skills;
      group.push({id,name:F.skills[id].name,n});
    }
    return {odds:D.random.odds,skills,noEffect};
  }

  // A Persona's recipes: every unordered card pair that makes it, with the item it needs (gem or totem).
  function recipes(p,list=D.cards){
    const out=[];
    const gemsTo=new Map();
    for(const [from,byItem] of Object.entries(D.gemMap))for(const [item,to] of Object.entries(byItem))
      if(to===p.id)(gemsTo.get(+from)??gemsTo.set(+from,[]).get(+from)).push(+item);
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
      const a=list[i],b=list[j];
      let need=[];
      if(p.totem?.pair){if(!(p.totem.pair.includes(a.id)&&p.totem.pair.includes(b.id)))continue;need=[p.totem.item];}
      else if(p.totem){if(arcanaOf(a,b)!==p.arcanaId)continue;need=[p.totem.item];}
      else{
        const id=plain(a,b);
        if(!id)continue;
        if(id!==p.id){if(!gemsTo.has(id))continue;need=gemsTo.get(id);}
      }
      out.push({a,b,need,via:p.totem?'totem':need.length?'gem':null,type:typePair(a,b),order:orderPair(a,b),
        skills:[inherited(p,a),inherited(p,b)]});
    }
    return out.sort((x,y)=>x.need.length-y.need.length||x.a.level+x.b.level-(y.a.level+y.b.level)||x.a.level-y.a.level||x.a.id-y.a.id||x.b.id-y.b.id);
  }

  // Every second card for one first card, with the result the item gives.
  function fusions(a,itemId=0){
    const out=[];
    for(const b of D.cards){
      if(b.id===a.id)continue;
      const r=resolve(a,b,itemId);
      if(!r){out.push({a,b,p:null});continue;}
      const p=personas.get(r.id);
      out.push({a,b,p,via:r.via,type:typePair(a,b),order:orderPair(a,b),skill:orderPair(a,b)?inherited(p,orderPair(a,b)===2?a:b):0});
    }
    return out.sort((x,y)=>(x.p?0:1)-(y.p?0:1)||(x.p?.level??0)-(y.p?.level??0)||x.b.level-y.b.level||x.b.id-y.b.id);
  }

  return {personas,cards,items,arcanaOf,typePair,orderPair,plain,resolve,inherited,outcome,randomEffect,recipes,fusions};
}
