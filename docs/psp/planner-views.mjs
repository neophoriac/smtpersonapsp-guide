import {actions,decimal,difficulty,esc,format,movement,square} from './planner-replay.mjs';
import {orderMode} from './planner-diff.mjs';
const paths={
 lanes:'M3 5h18M3 12h18M3 19h18M8 3v4m9 3v4m-6 3v4',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 play:'M6 4v16l13-8Z',pause:'M8 5v14M16 5v14',back:'m15 6-6 6 6 6',next:'m9 6 6 6-6 6',
 repeat:'M3 11a9 9 0 1 1 2 7M3 4v7h7',x:'M5 5l14 14M5 19 19 5',go:'M4 12h16m-6-6 6 6-6 6',
 guard:'M12 2 3 6v5q1 7 9 11 8-4 9-11V6Z',magic:'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z',
 heal:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',bag:'M4 8h16l1 12H3ZM9 8V5q0-3 3-3t3 3v3M9 12h6',
 gun:'M12 2v4m0 12v4M2 12h4m12 0h4M4 12a8 8 0 1 1 16 0 8 8 0 1 1-16 0M11 12h2',
 blade:'M4 20l5-5m-4-4 8 8m-6-6L17 3h4v4L11 17',
 swap:'M3 8h17l-5-5m6 13H4l5 5',inactive:'M6 12h12',
 check:'m4 12 5 5L20 6',flash:'m14 2-11 12h8l-1 8 11-13h-8Z',
 sliders:'M3 6h4m5 0h9M3 18h9m5 0h4M7 3v6h5V3ZM12 15v6h5v-6Z',
 info:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 11v5m0-9v.5',down:'m6 9 6 6 6-6',
 list:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
 chart:'M5 20V9m7 11V4m7 16v-7'
};
export const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${k==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="${k==='pause'?4:2}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
export const btn=(act,body,cls='',label='',extra='')=>`<button type="button" class="${cls}" data-do="${act}" ${label?'aria-label="'+esc(label)+'" title="'+esc(label)+'"':''} ${extra}>${body}</button>`;
const pressed=on=>'aria-pressed="'+on+'"';
const face=m=>`<img class="pm-face" alt="" src="${m.img}">`;
const meter=(v,max)=>`<span class="pm-bar"><i style="width:${Math.min(100,v*100/Math.max(1,max))}%"></i></span>`;
const delta=d=>`<span class="pm-delta ${d>0?'plus':d<0?'minus':''}">${d>0?'+'+d:d<0?'−'+Math.abs(d):'·'}</span>`;
const mark=t=>`<span class="pm-mark t-${t}">${icon(t)}</span>`;
const orderTitle=o=>[o.m.name,o.label,o.target,o.note,o.hp+' HP'].filter(Boolean).join(' · ');
const strategies=['Reliable','Fastest','Conserve'];
export function header(s,d){
 const mode=s.mode==='suggested';
 return `<div class="pm-head">
 <div role="group" aria-label="Planner mode" class="pm-modes">
 ${btn('suggested',icon('magic')+'Find a strategy','','Find a strategy with the saved party, equipment and Personas',pressed(mode))}
 ${btn('battle',icon('blade')+'Test my setup','','Test my setup with custom equipment, formation and orders',pressed(!mode))}</div>
 <div class="pm-vs"><img src="${d.art}" alt="">${btn('fight','<span>'+esc(s.title)+'</span>'+icon('down'),'pm-fight','Choose encounter · '+s.title,'aria-haspopup="dialog"')}</div>
 <span class="pm-meta">${d.plan?difficulty[d.plan.difficulty]:''}<span>${s.slot?' · '+esc(s.slot):''}</span></span>
 ${btn('info',icon('info'),'pm-icon','How to use the planner')}
 </div>`;
}
function suggestions(s){
 const {examples,choices,tried}=s.report;
 if(!choices.length)return `<div class="pm-custom"><strong>No win found</strong><span>${tried} setups tested</span></div>`;
 return `<div class="pm-strategies" role="group" aria-label="Saved strategies">${strategies.map((label,j)=>{
   const stats=examples[choices[j]].stats;
   const val=[stats.wins+'/'+stats.trials+' wins',decimal(stats.turns)+' rounds',decimal(stats.items)+(stats.items===1?' item':' items')][j];
   return btn('goal-'+j,icon(['guard','flash','bag'][j])+`<strong>${label}</strong> <span>${val}</span>`,'','',pressed(s.goal===j));
 }).join('')}${btn('compare',icon('chart')+'<span>Results</span>','pm-compare','Compare the three strategies')}</div>`;
}
export function tools(s,d){
 const mode=s.mode==='suggested';
 const who=d.team.map(face).join('');
 const caption=mode?'Saved party':orderMode(d.plan)+' · '+d.team.length+(d.team.length===1?' member':' members');
 return `<div class="pm-tools">${mode&&s.report?suggestions(s):`<div class="pm-custom">${who}<span>${caption}</span></div>`}
 <div class="pm-pair"></div></div>`;
}
function playback(s,d){
 const n=d.rounds.length,r=s.round;
 const jog=(k,l,t)=>btn(k,icon(l),'pm-icon',t,n===1?'disabled':'');
 return `<div class="pm-player">
 ${jog('prev','back','Previous round')}${jog('play',s.playing?'pause':r===n?'repeat':'play',s.playing?'Pause':r===n?'Replay':'Play rounds')}${jog('next','next','Next round')}
 <b aria-label="Round ${r} of ${n}">${n>999?'':'Round '}${r}<span> / ${n}</span></b>
 <input data-field="round" type="range" min="1" max="${n}" value="${r}" aria-label="Round" style="--pct:${(r-1)/Math.max(n-1,1)*100}%" ${n===1?'disabled':''}>
 ${btn('speed',s.speed+'×','pm-speed','Change playback speed',n===1?'disabled':'')}
 ${btn('detail',icon('list')+'<span>Details</span>','pm-more','Round details')}
 </div>`;
}
function head(d){
 const n=d.rounds.length;
 const changed=d.diff.parts.length>0||d.diff.settings.length>0;
 const summary=d.diff.parts.join(' · ')||(changed?'Only orders change':d.sample?'Matches sample':'Matches save');
 return `<div class="pm-heading">
 ${btn('changes',icon(changed?'swap':'check')+`<span>${changed?(d.sample?'<small>From sample</small>':'<small>From save</small>'):''}${summary}</span>`+icon('next'),'pm-changes'+(changed?' changed':''),(d.sample?'Compare setup with sample · ':'Compare setup with save · ')+summary)}
 <span class="pm-outcome ${d.key}">${icon(d.key==='won'?'check':d.key==='lost'?'x':'info')} ${d.status}</span><span>${n} ${n===1?'round':'rounds'}</span></div>`;
}
function ranges(n,pageSize,at){
 const count=Math.ceil(n/pageSize);
 const label=i=>Math.min(n,i*pageSize+1)===Math.min(n,(i+1)*pageSize)?String(n):(i*pageSize+1)+'–'+Math.min(n,(i+1)*pageSize);
 const indices=Array.from({length:count},(_,i)=>i);
 const max=pageSize>=8?6:4;
 let choices;
 if(count===1)choices=`<span class="pm-single">${n===1?'Only round':'All '+n+' rounds'}</span>`;
 else if(count>max)choices=`${btn("earlier",icon("back"),"pm-icon","Previous group of rounds",at?"":"disabled")}<select aria-label="Jump to rounds" data-field="range">${indices.map(i=>`<option value="${i*pageSize+1}" ${i===at?'selected':''}>Rounds ${label(i)}</option>`).join('')}</select>${btn("later",icon("next"),"pm-icon","Next group of rounds",at===count-1?"disabled":"")}`;
 else choices=indices.map(i=>btn('page-'+(i*pageSize+1),label(i),'','Rounds '+label(i),pressed(at===i))).join('');
 return `<div class="pm-ranges" role="group" aria-label="Jump to rounds"><span>${icon('lanes')} Timeline</span>${choices}</div>`;
}
export function line(o){
 return `<div class="pm-line">${face(o.m)}<div class="pm-who"><b>${esc(o.m.name)}</b>${meter(o.hp,o.max)}</div>
 ${mark(o.type)}<div class="pm-order">${o.link||esc(o.label)}<small>${esc([o.target,o.note].filter(Boolean).join(' · '))}</small></div>
 <div class="pm-hp"><b>${o.hp||'KO'}</b>${delta(o.delta)}</div></div>`;
}
function trail(u){
 const angle=Math.atan2(Math.floor(u.cell/5)-Math.floor(u.from/5),u.cell%5-u.from%5);
 return `<span class="pm-trail${u.from%1?' wide':''}" title="${esc(movement(u))}" aria-hidden="true" style="--direction:${angle}rad">${icon('go')}</span>`;
}
export function ready(s,d){
 const layout=d.orders.length&&d.foes.length?field(s,d):'';
 return `<section class="pm-ready">${layout}<div class="pm-lineup">
 <h2>${esc(s.title)}</h2>${s.note?'<small>'+esc(s.note)+'</small>':''}
 <small>${s.mode==='suggested'?'Compare formations, Personas and equipment from your save. Your test setup stays separate.':'Use Edit setup to change positions, equipment or orders.'}</small>
 ${d.orders.map(o=>`<div>${face(o.m)}<b>${esc(o.m.name)}</b><span>${esc(o.m.persona)}</span><small>${o.hp} HP</small></div>`).join('')}
 </div></section>`;
}
function field(s,r){
 const when=r.tracked?'after round '+r.n:'at the start of battle';
 const ally=r.orders[s.actor]||r.orders[0];
 const foe=r.foes.find(a=>a.slot===s.foe&&a.cell!=null)
   ||r.foes.find(a=>a.hp&&!a.left&&a.cell!=null)||r.foes.find(a=>a.cell!=null)||r.foes[0];
 const board=hostile=>{
   const units=hostile?r.foes:r.orders;
   const squares=Array.from({length:25},(_,i)=>{
     const unit=units.find(a=>a.cell!=null&&Math.floor(a.cell)===i);
     if(!unit){
       const moved=units.find(a=>a.from!=null&&a.cell!=null&&Math.floor(a.from)===i);
       return moved?trail(moved):'<span></span>';
     }
     const {hp,left,max}=unit;
     const c=unit.cell;
     const origin=unit.from==null?'':' · Moved from '+square(unit.from,hostile);
     const label=(hostile?unit.label:unit.m.name)+' · '+square(c,hostile)+' · '+(hp==null?'':left?'Fled':hp?hp+' HP':'KO')+origin;
     const button=hostile?'foe-'+unit.slot:'actor-'+unit.i;
     const number=unit.number?`<small>${unit.number}</small>`:'';
     const photo=hostile?`<img src="${unit.img}" alt="">`:face(unit.m);
     return btn(button,photo+number+(hp==null?'':hp&&!left?meter(hp,max):'<b>'+(left?'Out':'KO')+'</b>'),(hp==null||hp&&!left?'':'pm-ko ')+(unit.from==null?'':'pm-moved ')+(c%1?'wide':''),label,pressed(unit===(hostile?foe:ally)));
   });
   return `<div class="pm-board ${hostile?'pm-foes':'pm-allies'}" role="group" aria-label="${hostile?'Enemy':'Party'} positions ${when}">${squares.join('')}</div>`;
 };
 const info=(text,unit)=>`<div class="pm-caption"><b title="${esc(text)}">${esc(text)}</b><span>${unit.hp==null?'Enemy':unit.left?'Fled':unit.hp?format(unit.hp)+' / '+format(unit.max)+' HP':'KO'}</span></div>`;
 return `<aside class="pm-field" aria-label="Positions ${when}${r.n?' and HP after round '+r.n:''}">
 ${info(foe.label,foe)}${board(true)}
 <div class="pm-front" title="${r.tracked?'The two front rows face each other. Arrows mark the previous squares.':'Starting positions'}">${r.tracked?'Front':'Start'}</div>
 ${board(false)}${info(ally.m.name+' · '+ally.m.persona,ally)}
 </aside>`;
}
export function timeline(s,d,r){
 const n=d.rounds.length;
 const columns=s.columns;
 const page=Math.floor((r.n-1)/columns);
 const start=page*columns;
 const visible=d.rounds.slice(start,start+columns);
 const types=Object.keys(actions).filter(t=>d.rounds.some(k=>k.orders.some(o=>o.type===t)));
 const slot=round=>btn('round-'+round.n,`<b>${round.n}</b>${round.orders.map(o=>`<span data-actor="${o.i}" title="${esc(orderTitle(o))}">${mark(o.type)}</span>`).join('')}<i><em style="height:${round.boss/d.max*100}%"></em></i>`,'pm-slot','Round '+round.n,pressed(round===r));
 return `<section class="pm-stage">
 ${field(s,r)}
 <div class="pm-lanes">
 ${head(d)}${ranges(n,columns,page)}
 <div class="pm-graph" style="--fighters:${r.orders.length}">
 <div class="pm-labels"><small>Round / HP</small>${r.orders.map(o=>`<div>${face(o.m)}<b title="${esc(o.m.name)}">${esc(o.m.name)}</b><span>${o.hp||'KO'}</span></div>`).join('')}<div><img src="${d.art}" alt=""><b>${r.foes.length>1?'Foes':d.fight.boss?'Boss':'Foe'}</b><span>${format(r.boss)}</span></div></div>
 <div class="pm-tracks" style="--span:${Math.min(n,columns)}">${visible.map(slot).join('')}</div>
 </div>
 <div class="pm-key">${types.map(t=>`<span>${mark(t)}${actions[t]}</span>`).join('')}</div>
 ${playback(s,d)}</div>
 <div class="pm-readout">${r.orders.map(o=>`<div class="pm-brief" data-active="${o.i===s.actor}" title="${esc(orderTitle(o))}">${mark(o.type)}<div><small><bdi>${esc(o.m.name)}</bdi> ${delta(o.delta)}</small><b>${o.link||esc(o.label)}</b><span>${esc(o.target||'')}</span></div></div>`).join('')}</div></section>`;
}
