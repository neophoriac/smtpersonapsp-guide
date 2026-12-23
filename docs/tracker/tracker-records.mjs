import {node,link} from './tracker-dom.mjs';
import {listNames} from './tracker-lists.mjs';
import {setupBossRecords} from './checklists/boss-records.mjs';

const automatic=['shards','towers','spellCards','movies','routes'];
const systemList=id=>id==='movies'||id==='routes';
const help={shards:'shardHelp',spellCards:'spellHelp',movies:'movieHelp',routes:'routeHelp'};
const status={
  shards:['Missing','Collected'],towers:['Not cleared','Cleared'],spellCards:['No credit','Credited'],
  movies:['Locked','Available'],routes:['Not cleared','Cleared']
};

// The order here is the decoded bank order, never alphabetical or a guess
// based on the story checkpoint. Filtering only hides rows.
export function setupRecords(panels,data){
  const drawBosses=setupBossRecords(panels.get('bosses'),data);
  const {w,towers,milestones,shards,completion}=data;
  const names={...completion,shards:shards.map((_,i)=>'Mirror shard '+(i+1)),towers:towers.map(t=>milestones[t.id])};
  for(const id of automatic){
    const panel=panels.get(id);
    if(help[id])panel.append(node('p',w[help[id]]));
    if(id==='spellCards')panel.append(node('strong',null,'avatar-status'));
    const rows=node('div',null,'record-rows');
    for(const [index,name] of names[id].entries()){
      const row=node('div',null,'record-row');
      const title=id==='towers'?link(name,towers[index].page):node('span',name);
      if(id==='movies'||id==='spellCards')title.prepend(node('small',String(index+1).padStart(2,'0')));
      row.append(title,node('span',null,'record-result'));
      rows.append(row);
    }
    panel.append(rows);
  }
  for(const [id,panel] of panels){
    const waiting=node('button',systemList(id)?'Open system save':'Open numbered save','save-btn wait-file');
    waiting.type='button';
    waiting.dataset[systemList(id)?'systemAction':'saveAction']='import';
    const tools=node('div',null,'record-tools');
    const search=node('input');
    search.type='search';
    search.name=id+'-search';
    search.autocomplete='off';
    search.setAttribute('aria-label','Search '+listNames[id].toLowerCase());
    const examples={boxes:'Hospital',traps:'Hospital',rewards:'Medicine',optional:'Reiji',bosses:'Takeda',
      shards:'Shard 2',towers:'Hypnos',spellCards:'Jack Frost',movies:'01',routes:'SEBEC'};
    search.placeholder='e.g. '+examples[id]+'…';
    const filter=node('button','Remaining','board-action');
    filter.type='button';filter.dataset.pending='';
    tools.append(search,filter);
    panel.prepend(waiting,tools);
    const feedback=node('p',null,'record-empty');
    feedback.setAttribute('role','status');
    feedback.dataset.empty=w.empty;
    panel.append(feedback);
  }
  return view=>{
    for(const list of view.lists){
      const {id,available}=list;
      const panel=panels.get(id);
      panel.querySelector('.wait-file').hidden=available;
      panel.querySelector('.record-tools').hidden=!available&&id==='traps';
      if(id==='bosses')drawBosses(view.bosses);
      if(id==='optional'){
        for(const group of panel.querySelectorAll('[data-side-list]')){
          const record=view.activities.get(group.dataset.sideList);
          group.toggleAttribute('data-outside',!record);
          if(!record)group.querySelector('[data-side-count]').textContent='Outside route · Not counted';
          group.hidden=!record;
          group.dataset.opened=!!record?.done;
        }
      }
      if(!automatic.includes(id))continue;
      if(id==='spellCards'){
        const avatar=panel.querySelector('.avatar-status');
        avatar.hidden=!available;
        avatar.textContent=view.avatar?'Avatar awarded':'Avatar not awarded';
      }
      panel.querySelectorAll('.record-row').forEach((row,index)=>{
        const position=list.indices?list.indices.indexOf(index):index;
        const outside=position<0||position>=list.total;
        row.toggleAttribute('data-outside',outside);
        row.hidden=outside;
        row.dataset.opened=!outside&&available&&list.flags[position];
        row.lastElementChild.textContent=!outside&&available?status[id][Number(list.flags[position])]:'—';
      });
    }
  };
}

export function filterRecords(panel,pending,reference){
  const term=panel.querySelector('input[type=search]').value.toLowerCase().trim();
  const button=panel.querySelector('[data-pending]');
  button.setAttribute('aria-pressed',pending);
  const rows=panel.querySelectorAll('.tracked-box,.reward-row,[data-side-list],.record-row');
  let matches=0;
  for(const row of rows){
    const outside=row.hasAttribute('data-outside')&&row!==reference;
    const category=row.closest('[data-boss-group]')?.dataset.bossGroup||'';
    row.hidden=outside||(pending&&(row.dataset.opened==='true'||row.dataset.counted==='false'))||
      !!(term&&!(category+' '+row.textContent).toLowerCase().includes(term));
    if(!row.hidden)matches++;
  }
  for(const group of panel.querySelectorAll('[data-box-list] details,[data-trap-list] details,[data-reward-list] details,[data-boss-group]')){
    group.hidden=!group.querySelector('[data-opened]:not([hidden])');
    if(term&&!group.hidden)group.open=true;
  }
  const trap=panel.querySelector('[data-scripted-trap]');
  if(trap)trap.hidden=!trap.querySelector('.reward-row:not([hidden])');
  const feedback=panel.querySelector('.record-empty');
  const empty=!matches&&rows.length;
  feedback.classList.toggle('sr-only',!empty);
  feedback.textContent=empty?feedback.dataset.empty:term?matches+(matches===1?' match':' matches'):'';
}
