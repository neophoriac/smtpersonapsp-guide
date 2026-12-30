import {phaseKind} from './boss-encounter.mjs';
import ailments from './battle-statuses.mjs';
import {node,link} from '../tracker/tracker-dom.mjs';

export const levelStats=['Strength','Vitality','Dexterity','Agility','Luck'];
export function pointInstructions(points){
  const gains=points.flatMap((n,i)=>n?[n+(n===1?' point':' points')+' into '+levelStats[i]]:[]);
  return 'Before wave 2, put '+new Intl.ListFormat('en').format(gains)+'.';
}

const phaseNames={170:'Purple hair',171:'Blue hair',185:'God Kandori',187:'Exposed',188:'Exposed',172:'Elemental spells',173:'Ailments',174:'All Guard'};

function condition(id){
  const text=ailments[id],a=link(text,'statuses/'+text.toLowerCase());
  a.className='status-link';
  return a;
}

const tentacles={189:'Fire',190:'Elec',191:'Fire',192:'Elec'};
export function foeLabel({id,slot},enemies,initial){
  const name=enemies[id]?.name||'Enemy';
  const base=tentacles[id]?name+' · '+tentacles[id]:name;
  const copies=initial.enemies.filter(p=>p.id===id);
  const index=copies.findIndex(p=>p.slot===slot);
  return copies.length>1&&index>=0?base+' '+(1+index):base;
}

export function report({escaped,outcome,initial,opening,rounds,following,second,firstTurn},names,enemies,orders,item){
  const block=node('div',null,'tk-psp-log');
  const end=rounds.at(-1)||opening,summary=node('div',null,'tk-totals');
  let section=summary;
  function group(title){
    if(end.enemies.length===1)return;
    section=node('div',null,'boss-auto-group');
    section.append(node('h4',title));
    summary.append(section);
  }
  const line=(name,value,status,left)=>{
    const row=node('div',name);
    row.append(node('strong',value.toLocaleString('en-US')+' HP'));
    if(left&&!escaped)row.append('Fled');
    if(ailments[status])row.append(condition(status));
    section.append(row);
  };
  const label=(p,lineup=second||initial)=>foeLabel(p,enemies,lineup);
  const phaseName=phaseKind(following)==='form'?'Form':'Wave';
  if(second){
    const summary=node('p',phaseName+' 1 ended in round '+second.round+'. '+phaseName+' 2 started in round '+(second.round+1)+'.');
    block.append(summary);
  }else if(following)block.append(node('p','The fight ended before '+phaseName.toLowerCase()+' 2.'));
  group('Enemies');
  for(const p of end.enemies)line(label(p),p.hp,null,p.left);
  group('Your party');
  names.forEach((name,i)=>line(name,end.hp[i],end.ailments[i]));
  const log=node('details');
  log.append(node('summary',!rounds.length&&firstTurn===2?'HP after the ambush':orders?'Orders and HP by round':rounds.length?'HP by round':'HP before and after the scene'));
  if(orders)log.append(node('p','The guide chooses targets at the start of the round. HP and ailments show how it ended. A fighter can lose a turn before acting.'));
  let before=initial;
  const entry=(heading,row,start=false)=>{
    const group=node('div',null,'boss-auto-round'),list=node('dl');
    const phase=row.transition?(following?phaseName+' 1 cleared':'Kandori falls'):row.enemies.map(p=>phaseNames[p.id]).find(Boolean);
    group.append(node('strong',phase?heading+' · '+phase:heading));
    function pair(name,hp,prev,status,move){
      const dt=node('dt',name);
      if(move)dt.append(' · ',...move);
      if(ailments[status])dt.append(move?' · Ended with ':' · ',condition(status));
      list.append(dt,node('dd',(prev==null||hp===prev?'':prev+' → ')+hp));
    }
    const lineup=second&&(start||row.round>second.round)?second:initial;
    for(const p of row.enemies){
      const prev=!start&&before.enemies.find(a=>a.slot===p.slot);
      pair(label(p,lineup)+(p.left&&!escaped?' · Fled':''),p.hp,prev?.hp??(p.id===185?6500:null));
    }
    names.forEach((name,i)=>{
      if(start){
        const dt=node('dt',name);
        const level=row.levels?.[i],rank=row.ranks?.[i];
        if(level)dt.append(' · Lv '+level.join(' → '));
        if(rank)dt.append(' · Rank '+rank.join(' → '));
        const status=row.ailments[i],prior=before.ailments[i];
        if(ailments[status])dt.append(' · ',condition(status));
        else if(ailments[prior])dt.append(' · ',condition(prior),' cleared');
        list.append(dt,node('dd',row.hp[i]+' HP · '+row.sp[i]+' SP'));
      }else pair(name,row.hp[i],before.hp[i],row.ailments[i],row.round&&orders?.(row.round,i));
    });
    group.append(list);
    if(start&&row.points)group.append(node('p',pointInstructions(row.points)));
    if(start&&row.changes?.length){
      group.append(node('strong','Item counts since the start'));
      const items=node('dl');
      for(const [id,from,to] of row.changes){
        const dt=node('dt');
        dt.append(item?.(id)??('Item '+id));
        items.append(dt,node('dd',from+' → '+to));
      }
      group.append(items);
    }
    log.append(group);
    before=row;
  };
  log.addEventListener('toggle',()=>{
    if(opening)entry(firstTurn===2?'Ambush':rounds.length?'Opening attack':'Scripted fight',opening);
    for(const row of rounds){
      entry('Round '+row.round+(firstTurn===1&&row.round===1?' · First strike':''),row);
      if(second&&row.round===second.round)entry(phaseName+' 2 · Starting HP and SP',second,true);
    }
  },{once:true});
  block.append(summary);
  const survivors=end.hp.flatMap((hp,i)=>hp?[i]:[]);
  if(outcome==='lost'&&survivors.length&&survivors.every(i=>[14,15].includes(end.ailments[i]))){
    const reason=node('p'),effects=[...new Set(survivors.map(i=>end.ailments[i]))];
    reason.append('No one could act. ',condition(effects[0]));
    if(effects.length===2)reason.append(' and ',condition(effects[1]));
    reason.append(' stopped everyone who still had HP.');
    block.append(reason);
  }
  block.append(log);
  return block;
}

export function summaryText(result,enemies){
  const {outcome,rounds}=result,n=rounds.length;
  if(!n&&result.firstTurn===2)return (outcome==='won'?'Victory':outcome==='lost'?'Defeat':'Retreat')+' during the ambush.';
  if(result.escaped)return 'Your party escaped in round '+n+'.';
  if(outcome==='retreat'){
    const left=rounds.at(-1).enemies.filter(p=>p.left);
    const who=left.length===1?enemies[left[0].id]?.name||'An enemy':'Some enemies';
    return who+' fled in round '+n+'.';
  }
  const label=outcome==='won'?'Victory':'Defeat';
  if(result.following){
    const where=phaseKind(result.following);
    if(outcome==='lost')return 'Defeat in the '+(result.second?'second ':'first ')+where+' · Round '+n;
    return 'Victory over both '+where+'s in '+n+' rounds.';
  }
  return n?label+' in '+n+(n===1?' round.':' rounds.'):label+' in the scripted fight.';
}
