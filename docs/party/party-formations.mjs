import {setArtwork} from '../guide/art-size.mjs';
// The preset selector only changes the preview. The save owns the active
// preset and a single set of Auto commands shared by all four layouts.
import {node,link} from '../tracker/tracker-dom.mjs';
import party from './party-data.mjs';
import {actionLink,reachDetails} from './party-reach.mjs';
import {readPartyReach,suggestFormation,placementReason,targetRows} from './formation-planner.mjs';

const commands=['Weapon','Gun','Guard','Manual'];
const position=cell=>'Row '+(Math.floor(cell/5)+1)+' · Column '+(cell%5+1);
const portrait=person=>{
  const image=node('img');
  setArtwork(image,person.image);
  image.alt='';
  return image;
};

function choices(grids,active,show,suggestion){
  const presets=node('fieldset',null,'formation-choices');
  presets.append(node('legend','Preview a formation','sr-only'));
  const previews=suggestion?[...grids,suggestion]:grids;
  previews.forEach((grid,i)=>{
    const suggested=i===grids.length;
    const label=node('label'),input=node('input',null,'sr-only');
    input.type='radio';
    input.name='party-formation';
    input.value=String(i);
    input.checked=i===(active??0);
    input.setAttribute('aria-label',suggested?'Suggested formation':'Formation '+(i+1)+(i===active?', active in save':''));
    input.addEventListener('change',()=>show(i));
    const mini=node('span',null,'formation-mini');
    mini.setAttribute('aria-hidden','true');
    for(let n=0;n<25;n++)mini.append(node('i',null,grid?.includes(n)?'occupied':null));
    if(suggested)label.className='formation-suggest';
    label.append(input,suggested?'Suggested formation':String(i+1),mini);
    presets.append(label);
  });
  return presets;
}

function board(grid,people){
  const field=node('div',null,'formation-field');
  if(!grid||grid.every(cell=>cell<0)){
    field.append(node('p',grid?'No positions saved for this formation.':'This formation couldn’t be read.','party-note'));
    return field;
  }
  const cells=node('div',null,'formation-grid');
  for(let n=0;n<25;n++){
    const person=people[grid.indexOf(n)];
    if(!person){
      cells.append(node('span'));
      continue;
    }
    const a=link(null,'party/'+person.id);
    a.setAttribute('aria-label',person.name+', '+position(n));
    a.dataset.tip=person.name+' · '+person.command;
    a.append(portrait(person));
    cells.append(a);
  }
  field.append(node('span','Front','formation-edge'),cells,node('span','Back','formation-edge'));
  return field;
}

function commandList(people,grid,plan,{suggested=false,skillsFirst=false,fight}={}){
  const list=node('dl',null,'formation-orders');
  const placed=grid?.some(n=>n>=0);
  people.forEach((person,i)=>{
    const row=node('div'),dt=node('dt'),a=link(null,'party/'+person.id);
    const name=node('span',person.name);
    if(placed)name.append(node('small',grid[i]<0?'Unplaced':position(grid[i])));
    a.append(portrait(person),name);
    dt.append(a);
    row.append(dt,node('dd',person.command));
    if(grid?.[i]>=0){
      const facts=suggested?placementReason(plan,grid,i,skillsFirst):null;
      const reason=fight?fight.explain(plan[i],grid[i],listActions):
        facts&&explain(facts,plan[i],grid[i],person.name);
      row.append(reachDetails(plan[i],grid[i],person,reason,facts?.action,fight?.enemies));
    }
    list.append(row);
  });
  return list;
}

const reachHelp='Select a number to see an attack’s reach. Each dot marks a possible target. “All listed attacks” counts each square once, even if several attacks can reach it.';

const numbers=['zero','one','two','three','four','five'];
const squaresInReach=n=>n+(n===1?' enemy square':' enemy squares');
function spot(cell){
  const row=Math.floor(cell/5),col=cell%5;
  if(cell===0)return 'the front left';
  if(cell===2)return 'the center of the front row';
  if(cell===4)return 'the front right';
  if(row===4&&col===2)return 'the center of the back row';
  return 'row '+(row+1)+', column '+(col+1);
}

// Describe actual target squares, not the number of enemies hit.
function coverage(rows,count){
  if(count===25)return 'all 25 enemy squares';
  // Bows can reach the back rows while missing the rows nearest the party.
  const [first,second]=rows,depth=rows.filter(r=>r.length).length;
  const side=first.length?'front':'back';
  if(depth===1){
    if(count===5)return 'the entire enemy '+side+' row';
    const cells=first.length?first:rows[4];
    if(count===2&&cells[1]===cells[0]+1&&(cells[0]===1||cells[1]===5)){
      return 'the two '+(cells[0]===1?'leftmost':'rightmost')+' squares in the enemy '+side+' row';
    }
    return numbers[count]+' of the five squares in the enemy '+side+' row';
  }
  if(count===depth*5)return 'every square in the '+(first.length?'first ':'last ')+numbers[depth]+' enemy rows';
  if(depth===2&&first.length&&second.length){
    const edge=first.every((n,i)=>n===i+1)?'leftmost':first.every((n,i)=>n===6-first.length+i)?'rightmost':'';
    const width=first.length===5?'all five':edge?'the '+numbers[first.length]+' '+edge:numbers[first.length];
    return width+' squares in the enemy front row and '+numbers[second.length]+' in the next';
  }
  if(depth===5)return count+' squares across all five enemy rows';
  return count+' squares across the '+(first.length?'first ':'last ')+numbers[depth]+' enemy rows';
}

function listActions(actions){
  const names=document.createDocumentFragment();
  actions.forEach((action,i)=>{
    if(i)names.append(i===actions.length-1?' and ':', ');
    names.append(actionLink(action));
  });
  return names;
}

// Group only identical patterns. Equal counts can cover different squares.
function skillGroups(skills){
  const groups=new Map();
  for(const skill of skills){
    if(!groups.has(skill.pattern))groups.set(skill.pattern,[]);
    groups.get(skill.pattern).push(skill);
  }
  return groups;
}

function explain(facts,member,cell,name){
  const {action,reason,out,rows,second,front,tied}=facts;
  const info=node('p',null,'formation-reason');
  const place=spot(cell),count=action?.range[cell],stays=member.current===cell;
  if(reason==='free'||reason==='unreachable'){
    if(action)info.append(actionLink(action),count===25?' reaches all 25 enemy squares from anywhere':' has the same reach from every square');
    else if(member.auto===2)info.append('Guard works from any square');
    else if(reason==='free')info.append('Position doesn’t affect any available attack');
    if(front){
      if(info.hasChildNodes())info.append('. ');
      info.append(name+' fills the party’s required spot in the front row.');
    }else if(tied&&info.hasChildNodes()){
      info.append(stays?', so '+name+' can stay in '+place+'.':', so '+place+' is one of several spots that work for '+name+'.');
    }else{
      if(info.hasChildNodes())info.append('. ');
      info.append('This spot leaves the required gap between party members.');
    }
  }else{
    const groups=skillGroups(facts.skills);
    const lead=[action,...(groups.get(action.pattern)??[])];
    groups.delete(action.pattern);
    const targets=coverage(rows,count);
    if(cell>=5&&rows[0].length===count){
      info.append('From '+place+', '+name+' can still reach '+targets+' with ',listActions(lead),'.');
    }else if(reason==='only'){
      info.append('With the others in place, only '+place+' keeps ',listActions(lead),' in range. ',
        lead.length===1?'It reaches ':'Each reaches ',targets+'.');
    }else{
      info.append('From '+place+', ',listActions(lead),' can reach '+targets+'.');
    }
    for(const [i,group] of [...groups.values()].entries()){
      const n=group[0].range[cell];
      const reach=groups.size>1?squaresInReach(n):coverage(targetRows(group[0],cell),n);
      if(i===0)info.append(' '+name+' can also reach ');
      else info.append(i===groups.size-1?' and ':', ');
      info.append(reach+' with ',listActions(group));
      if(i===groups.size-1)info.append('.');
    }
    if(second)info.append(' ',actionLink(second),' can reach '+squaresInReach(second.range[cell])+' from here.');
    else if(reason==='widest'&&!tied&&!groups.size)info.append(' That’s the widest reach available with the others in place.');
    if(tied)info.append(stays?' This keeps '+name+' in place without losing reach.':
      ' Another spot gives '+name+' the same reach.');
  }
  if(out.length){
    info.append(' ',listActions(out));
    if(out.every(a=>a.range.slice(5).every(n=>!n)))info.append(out.length===1?' needs the front row.':' need the front row.');
    else info.append(out.length===1?' is out of range.':' are out of range.');
  }
  return info;
}

function priorityPicker(onChange){
  const picker=node('fieldset',null,'formation-priority');
  picker.append(node('legend','Give priority to','sr-only'));
  for(const [i,text] of ['Auto first','Skills first'].entries()){
    const radio=node('input',null,'sr-only'),label=node('label');
    radio.type='radio';
    radio.name='formation-priority';
    radio.value=i===0?'auto':'skills';
    radio.checked=i===0;
    radio.addEventListener('change',()=>onChange(radio.value==='skills'));
    label.append(radio,text);
    picker.append(label);
  }
  return picker;
}

export function drawFormations(root,save,cast,chooseFight){
  root.replaceChildren();
  if(!save)return;
  if(!save.formations){
    const note=node('p','Refresh your slot save in the ','party-note');
    note.append(link('Save Tracker','tracker'),' to see formations and Auto commands.');
    root.append(note);
    return;
  }
  const {active,grids,auto}=save.formations;
  const people=save.members.map((m,i)=>({
    id:m.id,image:cast[m.id].image,name:m.name||cast[m.id].name,command:commands[auto[i]]??'Unknown',
  }));
  const layout=node('div',null,'formation-layout'),preview=node('section'),orders=node('section');
  const title=node('h2'),view=node('div'),rows=node('div'),controls=node('div');
  const heading=node('h2'),summary=node('p',null,'party-note');
  orders.append(heading,summary,rows);
  title.setAttribute('aria-live','polite');
  const placed=grids.some(grid=>grid?.some(n=>n>=0));
  const plan=readPartyReach(save,party.reach);
  const hasAuto=plan.some(m=>m.actions.some(a=>a.auto));
  const hasSkills=plan.some(m=>m.actions.some(a=>a.kind==='skill'));
  const canSuggest=plan.some(m=>m.actions.length);
  const best=canSuggest?suggestFormation(plan):null;
  const alternate=hasAuto&&hasSkills?suggestFormation(plan,true):null;
  const differs=alternate?.some((v,i)=>v!==best[i]);
  const match=node('p','Your party has the same positions in all four formations.','party-note formation-match');
  const priorityControl=differs||chooseFight&&hasAuto&&hasSkills?priorityPicker(suggest):null;
  if(priorityControl)controls.append(priorityControl);
  const encounter=chooseFight?.(controls,save,()=>show(grids.length));
  function suggest(skillsFirst){
    const fight=encounter?.preview(skillsFirst);
    if(priorityControl)priorityControl.hidden=!differs&&!fight;
    const team=fight?fight.indices.map(i=>people[i]):people;
    const members=fight?.members??plan;
    const grid=fight?.grid??(skillsFirst?alternate:best);
    const moves=members.filter((m,i)=>m.current!==grid[i]).length;
    const compare=members.every(m=>m.current>=0);
    const change=!compare?'Preview only':moves===0?'Matches your active formation':
      'Move '+moves+(moves===1?' member':' members');
    title.replaceChildren('Suggested ',node('span',change,'formation-status'));
    heading.textContent=fight?'Enemies in reach':'Attack reach';
    summary.textContent=(fight?fight.note+'Select a number to see which enemies you can target. Solid dots are in reach. Rings are out of reach.':reachHelp)+
      (moves&&members.some(m=>m.current>=0)?` Arrows show changes from your active formation (${active+1}).`:'');
    const priority=!skillsFirst&&members.some(m=>m.actions.some(a=>a.auto))?'auto':
      members.some(m=>m.actions.some(a=>a.kind==='skill'))?'skill':'weapon';
    const method=node('details',null,'formation-method');
    const first=priority==='skill'?'your equipped Personas’ skills':priority==='auto'?'your Auto attacks':'your equipped weapons';
    method.append(node('summary','How the guide chooses positions'),
      node('p','The guide gives '+first+' priority. It keeps as many of those attacks in range as possible, then looks for the most '+(fight?'enemies':'enemy squares')+' they can reach.','party-note'),
      node('p','A skill counts if its reach depends on position, your equipped Persona has learned it and you have enough SP to use it. Guard and Manual leave you without an automatic attack.','party-note'),
      node('p','The guide uses your other attacks to break ties and keeps your current positions where it can. '+(fight?
        'Each enemy counts once per attack, even if it stands between two squares. Range alone doesn’t tell you how many enemies you’ll hit or how much damage you’ll do.':
        'Enemy placement and damage vary by fight.'),'party-note'));
    view.replaceChildren(board(grid,team),
      node('p',fight?'Only positions change in this preview. Your Personas, equipment and Auto commands stay the same.':
        'This is a preview. Change your formation in the game.','party-note'),method);
    rows.replaceChildren(commandList(team,grid,members,{suggested:true,skillsFirst,fight}));
    preview.querySelectorAll('.formation-suggest i').forEach((el,i)=>el.classList.toggle('occupied',grid.includes(i)));
  }
  function show(i){
    controls.hidden=i!==grids.length;
    match.hidden=i===grids.length;
    if(i===grids.length){
      suggest(controls.querySelector('input:checked')?.value==='skills');
      return;
    }
    const showReach=grids[i]?.some((c,j)=>c>=0&&plan[j].actions.length);
    heading.textContent=showReach?'Auto commands and reach':'Auto commands';
    summary.textContent='Auto uses the same commands in all four formations. With Manual, you choose that member’s action each turn.'+
      (showReach?' '+reachHelp:'');
    if(!placed){
      title.textContent='Formations';
      view.replaceChildren();
      rows.replaceChildren(commandList(people,null));
      return;
    }
    const status=active===null?'Active preset unknown':i===active?'Active':'Formation '+(active+1)+' active';
    title.replaceChildren('Formation '+(i+1)+' ',node('span',status,i===active?'party-badge':'formation-status'));
    view.replaceChildren(board(grids[i],people));
    rows.replaceChildren(commandList(people,grids[i],plan));
  }
  if(placed){
    preview.append(title,choices(grids,active,show,best),controls,view);
    if(grids.every(grid=>grid?.every((cell,i)=>cell===grids[0][i]))){
      preview.append(match);
    }
    show(active??0);
  }else{
    preview.append(title,node('p',grids.every(Boolean)?
      'This save has no battle positions yet.':'No formation could be read from this save.','party-note'));
    if(best){
      const toggle=node('button','Suggested formation','formation-start');
      toggle.type='button';
      toggle.setAttribute('aria-pressed','false');
      toggle.addEventListener('click',()=>{
        const suggested=toggle.getAttribute('aria-pressed')==='false';
        toggle.setAttribute('aria-pressed',String(suggested));
        show(suggested?grids.length:0);
      });
      preview.append(toggle,controls);
    }
    preview.append(view);
    show(0);
  }
  if(encounter)preview.append(encounter.shortcut);
  layout.append(preview,orders);
  root.append(layout);
}
