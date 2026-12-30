import {node,link} from '../tracker/tracker-dom.mjs';
import {targetMask} from '../party/formation-planner.mjs';

// Equal counts may refer to different enemies. Group by the actual set.
function fightReason(member,cell,enemies,skillsFirst,listActions){
  const info=node('p',null,'formation-reason');
  const attacks=member.actions.filter(a=>a.kind==='skill'||member.auto!==2);
  const tier=a=>a.auto?(skillsFirst?1:0):a.kind==='skill'?(skillsFirst?0:1):2;
  const groups=new Map();
  for(const a of attacks.sort((a,b)=>tier(a)-tier(b))){
    const mask=targetMask([a],cell);
    const foes=enemies.filter(e=>mask[e.cell]);
    const key=foes.map(e=>e.cell).join(',');
    if(!groups.has(key))groups.set(key,{actions:[],foes});
    groups.get(key).actions.push(a);
  }
  if(!attacks.length){
    info.textContent=member.auto===2?'Guard needs no target. This spot leaves room for the others.':
      'No attack depends on this position. It leaves room for the others.';
  }
  for(const {actions,foes} of groups.values()){
    const sameName=foes.length===1&&enemies.filter(e=>e.name===foes[0].name).length>1;
    const who=foes.length===1?(sameName?'one ':'')+foes[0].name:
      foes.length===enemies.length?(foes.length===2?'both enemies':'all '+foes.length+' enemies'):
      foes.length+' of '+enemies.length+' enemies';
    info.append(listActions(actions),foes.length?' can reach '+who+'. ':' can’t reach any enemy from here. ');
  }
  return info;
}

// Keep the encounter catalogue out of the initial Party page load.
export function chooseEncounter(controls,save,refresh){
  const shortcut=link('Plan for a specific fight','battle-planner');
  const box=node('details',null,'formation-fight');
  const summary=node('summary','Choose a fight');
  const body=node('div');
  const status=node('small');
  status.setAttribute('role','status');
  box.append(summary,body,status);
  controls.append(box);
  let loading=false,selected=null,solve;
  box.addEventListener('toggle',async()=>{
    summary.textContent=!box.open&&selected?selected.label:'Choose a fight';
    if(!box.open||loading||solve)return;
    loading=true;
    status.textContent='Loading fights…';
    try{
      const {encounters,unavailable,matchup,matchesFight,fightLabel,fightCategories}=await import('./party-matchup.mjs');
      if(!box.isConnected)return;
      const search=node('input'),picker=node('select');
      search.type='search';
      search.autocomplete='off';
      search.placeholder='Boss, demon or place';
      search.setAttribute('aria-label','Find a boss, demon or place');
      picker.setAttribute('aria-label','Fight for this formation');
      const entries=encounters.map(row=>({...row,reason:unavailable(save,row.fight)}));
      function filter(){
        const query=search.value.toLowerCase().trim();
        const list=entries.filter(row=>matchesFight(row.search,query));
        picker.replaceChildren(new Option('Any fight',''));
        if(selected&&!list.includes(selected)){
          const current=new Option('Keep current fight','current');
          current.disabled=true;
          picker.add(current);
        }
        for(const [category,title] of Object.entries(fightCategories)){
          const group=node('optgroup');
          group.label=category==='demon'?'Demon groups':title;
          for(const row of list){
            if(row.category!==category)continue;
            const label=query?fightLabel(row.fight,query):row.label;
            const option=new Option(label+(row.reason?' · '+row.reason:''),row.fight.n);
            option.disabled=!!row.reason;
            group.append(option);
          }
          if(group.childElementCount)picker.append(group);
        }
        picker.value=selected&&!list.includes(selected)?'current':selected?.fight.n??'';
        const available=list.filter(row=>!row.reason);
        status.textContent=!list.length?'No matches. Try another name or place.':
          !available.length?list[0].reason:query?available.length+(available.length===1?' fight':' fights')+' found.':
          selected?.fight.unused?'Practice only. This group doesn’t appear in normal play.':
          selected?'Choose “Any fight” to check all 25 squares again.':
          'Check your reach against the enemies’ starting positions.';
        return available;
      }
      function select(row){
        if(row&&search.value)row.label=fightLabel(row.fight,search.value);
        selected=row;
        search.value='';
        summary.textContent='Choose a fight';
        filter();
        refresh();
      }
      search.addEventListener('input',filter);
      search.addEventListener('keydown',e=>{
        if(e.key!=='Enter'||e.isComposing)return;
        e.preventDefault();
        const matches=filter();
        if(matches.length===1)select(matches[0]);
        picker.focus();
      });
      picker.addEventListener('change',()=>select(entries.find(row=>String(row.fight.n)===picker.value)));
      filter();
      body.append(search,picker);
      solve=matchup;
    }catch{
      status.textContent='Couldn’t load fights. Close and reopen this section to try again.';
    }finally{
      loading=false;
    }
  });
  return {shortcut,preview(skillsFirst){
    shortcut.href='#battle-planner'+(selected?'/'+selected.fight.n:'');
    shortcut.textContent=selected?'Open this fight in Battle Planner':'Plan for a specific fight';
    const result=selected&&solve(save,selected.fight,skillsFirst);
    if(result)result.explain=(m,cell,list)=>fightReason(m,cell,result.enemies,skillsFirst,list);
    return result;
  }};
}
