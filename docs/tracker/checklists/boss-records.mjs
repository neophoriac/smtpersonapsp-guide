import {node,mapLink,button,link} from '../tracker-dom.mjs';

function bossRow(entry,profiles){
  const row=node('div',null,'record-row boss-row');
  row.dataset.boss=entry.id;
  row.dataset.bossProfile=entry.statsKey;
  row.dataset.opened=entry.done;
  row.dataset.counted=entry.counted;
  const title=node('div',null,'boss-name');
  if(entry.id==='alice'){
    title.append(node('strong',entry.name));
    const links=node('div',null,'boss-areas');
    for(const place of entry.links)links.append(mapLink(place));
    title.append(links);
  }else{
    const place=entry.links[0];
    const a=mapLink({...place,label:entry.name});
    a.dataset.tip=place.label;
    title.append(a);
  }
  const stats=link('Stats',profiles[entry.statsKey]);
  stats.setAttribute('aria-label','Stats for '+entry.name);
  stats.className='boss-stats';
  const result=node('span',entry.status,'record-result');
  if(entry.minimum){
    result.prepend(node('strong','At least '+entry.minimum+(entry.minimum===1?' win':' wins'),'boss-minimum'));
  }
  row.append(title,stats,result);
  return row;
}

// Keep groups mounted during save refreshes. The shared search and Remaining
// filter apply to individual encounters, never to the group as a single row.
export function setupBossRecords(panel,data){
  const list=node('div',null,'boss-groups');
  const system=button('systemAction','import','Open system save','save-btn wait-file');
  panel.append(node('p',data.w.bossHelp),system,list);
  return groups=>{
    const rows=groups.flatMap(g=>g.rows);
    panel.querySelector('[data-save-action=import]').hidden=!rows.some(r=>r.waiting==='slot');
    system.hidden=!rows.some(r=>r.waiting==='system');
    const collapsed=new Set([...list.children].filter(g=>!g.open).map(g=>g.dataset.bossGroup));
    const focused=document.activeElement;
    const focus=list.contains(focused)&&focused.closest('[data-boss-group]');
    const link=focus&&focused.getAttribute('href');
    list.replaceChildren(...groups.map(({name,rows})=>{
      const group=node('details');
      group.dataset.bossGroup=name;
      group.open=!collapsed.has(name);
      const summary=node('summary',name);
      const counted=rows.filter(r=>r.counted);
      const result=counted.length?counted.filter(r=>r.done).length+' / '+counted.length:'—';
      summary.prepend(node('span',result));
      group.append(summary,...rows.map(entry=>bossRow(entry,data.bossProfiles)));
      return group;
    }));
    if(focus){
      const section=[...list.children].find(g=>g.dataset.bossGroup===focus.dataset.bossGroup);
      const target=link&&[...list.querySelectorAll('a')].find(a=>a.getAttribute('href')===link);
      (target||section?.querySelector('summary')||list.querySelector('summary'))?.focus({preventScroll:true});
    }
  };
}
