// The Stats and Growth pages' calculators and chart readouts (src/guide/stats.cjs).
// The formulas are the rules the pages state; private-research/stats holds the code evidence.
// Pure functions come first so the build (stats-charts.cjs) and the tests share them; setupStats
// wires a shown page's forms and charts and lets go of them when the page's signal aborts.
import {loadValues,saveValues,forgetValues} from './stats-memory.js';

export const STATS=['St','Vi','Dx','Ag','Lu'];
export const STAT_NAMES={St:'Strength',Vi:'Vitality',Dx:'Dexterity',Ag:'Agility',Lu:'Luck'};

// The plan's order: Dexterity, Agility, Luck, then Vitality, and Strength only if needed.
export const PLAN=[2,3,4,1,0];

const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const whole=(value,lo,hi,fallback)=>{const n=Math.trunc(Number(value));return Number.isFinite(n)&&String(value).trim()!==''?clamp(n,lo,hi):fallback;};

// Each stat in battle: base plus gear, against the Persona's, the higher one, up to 99.
// A point counts once base plus gear has reached the Persona's value, until gear takes it to 99.
export function battleStats(base,gear,persona){
  return STATS.map((key,i)=>{
    const own=base[i]+gear[i],theirs=persona?persona[i]:0,battle=Math.min(99,Math.max(own,theirs));
    const point=base[i]>=99||own>=99?'done':own>=theirs?'counts':'short';
    return {key,name:STAT_NAMES[key],base:base[i],own,persona:theirs,battle,point,short:Math.max(0,theirs-own)};
  });
}
// The first stat in the plan's order that gear doesn't yet take to 99.
export function planNext(rows){
  const next=PLAN.map(i=>rows[i]).find(r=>r.point!=='done');
  return next??null;
}

// Hit roll: threshold = clamp(229 + 2 × (hit − evasion), 0, 255); the side with more fighters
// removes part of the remaining misses. Returns the winning draws out of 256.
export function hitDraws(hit,evasion,attackers=1,defenders=1){
  const t=clamp(229+2*(hit-evasion),0,255);
  const bonus=attackers>=defenders?Math.min(attackers-defenders,255)*Math.floor((255-t)/attackers):0;
  return Math.min(t+bonus,255)+1;
}
// Critical chance out of 256: 16 + ⌊(Ag + Dx + Lu) ÷ 3⌋ − the target's, kept between 0 and 41.
// Against a Stoned target, only Luck: ⌊1.25 × (16 + Lu − its Lu)⌋, never below 0.
export function critDraws(you,target,stoned=false){
  if(stoned)return Math.max(0,Math.floor(1.25*(16+you.lu-target.lu)));
  const sum=s=>Math.floor((s.ag+s.dx+s.lu)/3);
  return clamp(16+sum(you)-sum(target),0,41);
}

// Ambush: S + 1 out of 256 special starts (one regular encounter in eight) go your way.
// moon: the HUD's phase, 0 for the new moon to 8 for the full moon, waxing or waning alike.
export function ambushS(level,ag,lu,moon){
  const s=4*(Math.floor((ag+lu)/2)-Math.floor((3*level+30)/5))+64+128-16*moon;
  return clamp(s,0,255);
}

// Escape: each side's Agility and Luck averaged over its fighters, rounding down; then the
// base chance from how far the party is ahead, compared without sign, and the bonus for counted
// ✕ presses (at most 30). escapeDraws returns the winning draws out of 256.
const ESCAPE_BONUS={3:[0,13,25,38,51,64],4:[0,11,22,33,44,55],5:[0,9,18,27,37,46]};
export const sideAverage=fighters=>({
  ag:Math.trunc(fighters.reduce((sum,f)=>sum+f.ag,0)/fighters.length),
  lu:Math.trunc(fighters.reduce((sum,f)=>sum+f.lu,0)/fighters.length),
});
export const escapeLead=(party,enemy)=>Math.trunc((party.ag+party.lu)/2)-Math.trunc((enemy.ag+enemy.lu)/2);
export function escapeBase(party,enemy){
  const d=escapeLead(party,enemy);
  return d<0||d>=25?147:d>=17?126:d>=9?105:84;
}
const points=n=>n+(n===1?' point':' points');
const leadText=d=>d>0?`your party is ${points(d)} ahead`:d<0?`your party is ${points(-d)} behind`:'the two sides are even';
// The bonus from counted presses: one step for each six, up to 30.
export const PRESS_STEPS=[0,6,12,18,24,30];
const pressBonus=(base,presses)=>{
  const row=base>=126?5:base===105?4:3,column=presses<=5?0:presses<=11?1:presses<=17?2:presses<=23?3:presses<=29?4:5;
  return ESCAPE_BONUS[row][column];
};
export function escapeDraws(party,enemy,presses){
  const base=escapeBase(party,enemy);
  return Math.min(base+pressBonus(base,presses),256);
}

// Item drops: only the finisher's Luck above the enemy's counts.
export const DROP_CLASSES=[
  {key:'common',name:'Common',threshold:d=>64+4*d},
  {key:'standard',name:'Standard',threshold:d=>32+2*d},
  {key:'scarce',name:'Scarce',threshold:d=>16+d},
  {key:'rare',name:'Rare',threshold:d=>Math.floor((16+d)/8)},
];
export function dropDraws(kind,luck,enemyLuck){
  const lead=Math.max(0,luck-enemyLuck),c=DROP_CLASSES.find(x=>x.key===kind);
  return Math.min(c.threshold(lead),255)+1;
}

// A share of 256 draws as the calculators print it: one decimal, none for 0% and 100%.
export const percent=draws=>{
  const p=draws/256*100;
  return (p>=99.95||p===0?p.toFixed(0):p.toFixed(1).replace(/\.0$/,''))+'%';
};
const inTimes=draws=>draws>=256?'every time':draws+' in 256';

// What each calculator shows for its form's values. Returns {name: text} for the form's outputs;
// the points calculator also returns rows for its table.
export function results(kind,v){
  if(kind==='points'){
    const rows=battleStats(v.base,v.gear,v.persona);
    return {rows,next:planNext(rows)};
  }
  if(kind==='hit'){
    const d=hitDraws(v.hit,v.evasion,v.attackers,v.defenders);
    return {result:percent(d),detail:inTimes(d)};
  }
  if(kind==='crit'){
    const d=critDraws(v.you,v.target,v.stoned);
    return {result:percent(d),detail:inTimes(d)};
  }
  // The odds lead; S, which the page's formula gives, is the detail. moon0 to moon8 are the odds
  // each moon on the picker would give with the same level, Agility and Luck.
  if(kind==='ambush'){
    const s=ambushS(v.level,v.ag,v.lu,v.moon),moons={};
    for(let m=0;m<=8;m++)moons['moon'+m]=percent(ambushS(v.level,v.ag,v.lu,m)+1);
    return {result:percent(s+1),detail:`S = ${s}, so ${inTimes(s+1)}`,overall:percent((255-s)/8),ambush:`${percent(255-s)} of special starts`,...moons};
  }
  // party and enemy list each fighter's {ag, lu}; the averages are shown under each list. why
  // gives the base chance and what the presses add to it.
  if(kind==='escape'){
    const party=sideAverage(v.party),enemy=sideAverage(v.enemy),base=escapeBase(party,enemy),bonus=pressBonus(base,v.presses),d=Math.min(base+bonus,256);
    return {pag:String(party.ag),plu:String(party.lu),eag:String(enemy.ag),elu:String(enemy.lu),result:percent(d),detail:inTimes(d),
      why:`Base chance ${percent(base)}, as ${leadText(escapeLead(party,enemy))}; ${bonus?`the presses add ${percent(bonus)}.`:'6 or more presses would add to it.'}`};
  }
  if(kind==='drop'){
    const d=dropDraws(v.kind,v.luck,v.enemyLuck);
    return {result:percent(d),detail:inTimes(d)};
  }
  throw Error('Unknown calculator '+kind);
}

// Where a chart marks its calculator's values: {x, series}, or null when they fall off the chart.
// The chance to hit is flat beyond both ends of the hit chart, so its mark stops at the edge. A Luck
// lead past the drop chart's end has no point on it.
export function chartMark(kind,v,range){
  if(kind==='hit')return {x:clamp(v.hit-v.evasion,range.min,range.max),series:0};
  if(kind==='drop'){
    const lead=Math.max(0,v.luck-v.enemyLuck);
    return lead>range.max?null:{x:lead,series:DROP_CLASSES.findIndex(c=>c.key===v.kind)};
  }
  return null;
}
// A chart's x value as its axis prints it, and the chances at one of its points as the slider
// reads them out, such as "−32: 64.8% Chance to hit".
export const chartX=(data,x)=>data.signed&&x>0?'+'+x:x<0?'−'+-x:String(x);
const chartFormat=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});
const chartPercent=v=>chartFormat.format(v/100);
export const chartValueText=(data,i)=>chartX(data,data.x[i])+': '+data.series.map(s=>chartPercent(s.values[i])+' '+s.name).join(', ');

// The mark's label sits in the top margin beside its dashed line: to the right while it fits
// within the plot, otherwise to the left. width is the label's estimated width in drawing units.
export const markLabel=(frame,px,width)=>px+6+width<=frame.right?{x:px+6,anchor:'start'}:{x:px-6,anchor:'end'};

// ---- Page wiring ----

// Reads a form's values, clamping each number to its field's own min and max.
function read(form){
  const n=name=>{const f=form.elements[name];return whole(f.value,Number(f.min),Number(f.max),Number(f.defaultValue));};
  const kind=form.dataset.calc;
  if(kind==='points'){
    const persona=form.elements.persona.value==='none'?null:STATS.map(s=>n('p'+s));
    // Each gear slot's chosen item carries its bonuses as data-bonus="St,Vi,Dx,Ag,Lu".
    const gear=[0,0,0,0,0];
    for(const slot of form.querySelectorAll('select[data-slot]'))
      slot.selectedOptions[0].dataset.bonus.split(',').forEach((b,i)=>{gear[i]+=Number(b);});
    return {base:STATS.map(s=>n('b'+s)),gear,persona};
  }
  if(kind==='hit')return {hit:n('hit'),evasion:n('evasion'),attackers:n('attackers'),defenders:n('defenders')};
  if(kind==='crit')return {you:{ag:n('ag'),dx:n('dx'),lu:n('lu')},target:{ag:n('tag'),dx:n('tdx'),lu:n('tlu')},stoned:form.elements.stoned.checked};
  if(kind==='ambush')return {level:n('level'),ag:n('ag'),lu:n('lu'),moon:Number(form.elements.moon.value)};
  if(kind==='escape'){
    // Each side's first N rows, N from its Fighters choice.
    const side=s=>Array.from({length:Number(form.elements[s+'count'].value)},(_,i)=>({ag:n(s+'ag'+(i+1)),lu:n(s+'lu'+(i+1))}));
    return {party:side('p'),enemy:side('e'),presses:Number(form.elements.presses.value)};
  }
  if(kind==='drop')return {kind:form.elements.kind.value,luck:n('luck'),enemyLuck:n('eluck')};
  throw Error('Unknown calculator '+kind);
}

// Why a number box's text can't be used, or '' when it can: a whole number in the box's range.
// The calculators never guess a value the reader didn't enter.
export const numberProblem=(value,min,max)=>
  /^\d+$/.test(value)&&Number(value)>=min&&Number(value)<=max?'':`use a whole number from ${min} to ${max}`;

// A Persona whose five stats are the same at every Rank (data-ranks lists them per Rank), and
// the note that replaces its Rank choice. stats.cjs prints the note for the starting Odin.
export const flatRanks=ranks=>new Set(ranks.split('|')).size===1;
export const rankNote=name=>`${name}’s five stats are the same at every Rank, so Rank doesn’t change them here.`;

// The points table's text: what a point in each stat does now, and the plan's next step.
// stats.cjs prints the same text for the starting values, so the page reads the same before
// the script runs.
export const pointText=row=>row.point==='done'?'Nothing: 99 with gear'
  :row.point==='counts'?'Counts now':`Counts after ${row.short} more`;
export const planText=next=>!next?'Every stat the plan raises is already 99 with gear.'
  :next.point==='counts'?`Next, the plan raises ${next.name}, and a point there counts now.`
  :`Next, the plan raises ${next.name}. The Persona covers it for now, so the first ${next.short} ${next.short===1?'point does':'points do'} nothing.`;
function showPoints(form,{rows,next}){
  for(const row of rows){
    const cells=form.querySelector(`tr[data-stat="${row.key}"]`).cells;
    cells[1].textContent=row.own;
    cells[2].textContent=row.persona||'—';
    cells[3].textContent=row.battle;
    cells[4].textContent=pointText(row);
    const tr=cells[0].parentElement;
    tr.dataset.point=row.point;
    tr.toggleAttribute('data-next',row===next);
  }
  form.querySelector('[data-out="plan"]').textContent=planText(next);
}

// A form's own fields: number boxes, selects, the moon radios and the Stoned box.
const fieldsOf=form=>[...form.elements].filter(f=>f.name&&f.matches('input,select'));
// A box's name: its full name (a stat box's data-name), its label, or the row and column headers
// that name a fighter's box.
const fieldName=field=>{
  const label=field.dataset.name??field.labels[0]?.textContent.trim()??field.getAttribute('aria-labelledby').split(' ')
    .map(id=>field.ownerDocument.getElementById(id).textContent.trim()).join(' ');
  const legend=field.closest('fieldset')?.querySelector(':scope > legend');
  return legend?`${label} (${legend.textContent.trim()})`:label;
};

// Marks each unusable number box and lists them in the form's error line. Returns whether any is.
function checkFields(form){
  const error=form.querySelector('.calc-error'),lines=[];
  for(const field of fieldsOf(form)){
    if(field.type!=='number')continue;
    const problem=field.disabled?'':numberProblem(field.value,Number(field.min),Number(field.max));
    field.toggleAttribute('aria-invalid',Boolean(problem));
    if(problem){field.setAttribute('aria-describedby',error.id);lines.push(`${fieldName(field)}: ${problem}.`);}
    else field.removeAttribute('aria-describedby');
  }
  error.textContent=lines.join(' ');
  return lines.length>0;
}

// While a box can't be used, the results show a dash rather than a guess.
function showBlank(form){
  if(form.dataset.calc==='points'){
    for(const tr of form.querySelectorAll('tbody tr')){
      for(const cell of [...tr.cells].slice(1))cell.textContent='—';
      delete tr.dataset.point;tr.removeAttribute('data-next');
    }
    form.querySelector('[data-out="plan"]').textContent='Correct the marked value to see the plan.';
    return;
  }
  for(const el of form.querySelectorAll('[data-out]'))el.textContent=el.matches('.calc-detail,.calc-why')?'':'—';
}

// Recomputes the results. Returns the values read, or null while a box can't be used.
function update(form){
  if(checkFields(form)){showBlank(form);return null;}
  const values=read(form),out=results(form.dataset.calc,values);
  if(form.dataset.calc==='points'){showPoints(form,out);return values;}
  for(const [name,text] of Object.entries(out)){
    const el=form.querySelector(`[data-out="${name}"]`);
    if(el)el.textContent=text;
  }
  return values;
}

// Choosing a Persona and Rank fills its five stats. "Other values" leaves them to edit by hand.
// "No Persona" turns them off and empties them, so no old number looks as if it counts; their
// values come back if the reader then picks "Other values".
// A Persona whose stats don't change with Rank turns Rank off and says so.
function fillPersona(form){
  const choice=form.elements.persona.value,option=form.elements.persona.selectedOptions[0],ranks=option?.dataset.ranks;
  const flat=Boolean(ranks)&&flatRanks(ranks),note=form.querySelector('[data-rank-note]');
  for(const s of STATS){
    const box=form.elements['p'+s],off=choice==='none';
    if(off&&!box.disabled&&box.value!==''){box.dataset.kept=box.value;box.value='';}
    if(!off&&box.value===''&&box.dataset.kept)box.value=box.dataset.kept;
    box.disabled=off;
  }
  form.elements.rank.disabled=!ranks||flat;
  note.hidden=!flat;
  if(flat)note.textContent=rankNote(option.textContent);
  if(!ranks)return;
  const stats=ranks.split('|')[Number(form.elements.rank.value)-1].split(',');
  STATS.forEach((s,i)=>{form.elements['p'+s].value=stats[i];});
}

// The escape calculator shows as many fighter rows on each side as its Fighters choice; the
// rest are hidden and off, so they neither count nor get checked.
function fillFighters(form){
  for(const side of ['p','e']){
    const count=Number(form.elements[side+'count'].value);
    for(const row of form.querySelectorAll(`tr[data-side="${side}"]`)){
      const off=Number(row.dataset.fighter)>count;
      row.hidden=off;
      for(const input of row.querySelectorAll('input'))input.disabled=off;
    }
  }
}

// Against a Stoned target only Luck counts, so both sides' Agility and Dexterity turn off.
function fillStoned(form){
  const stoned=form.elements.stoned.checked;
  for(const name of ['ag','dx','tag','tdx'])form.elements[name].disabled=stoned;
  form.querySelector('[data-stoned-note]').hidden=!stoned;
}

// Saved values go back only where their field can hold them: an existing option or radio, a
// checkbox's true or false, a number box's text (checkFields then judges it).
function applyValues(form,values){
  for(const field of fieldsOf(form)){
    const value=values[field.name];
    if(field.type==='checkbox'){if(typeof value==='boolean')field.checked=value;continue;}
    if(typeof value!=='string'||value.length>8)continue;
    if(field.type==='radio'){if(fieldsOf(form).some(f=>f.name===field.name&&f.value===value))field.checked=field.value===value;}
    else if(field.tagName==='SELECT'){if([...field.options].some(o=>o.value===value))field.value=value;}
    else field.value=value;
  }
}
function valuesOf(form){
  const values={};
  for(const field of fieldsOf(form)){
    if(field.type==='radio'){if(field.checked)values[field.name]=field.value;}
    else values[field.name]=field.type==='checkbox'?field.checked:field.value;
  }
  return values;
}
// Whether any field differs from the example the page starts with.
const changed=form=>fieldsOf(form).some(f=>f.type==='checkbox'||f.type==='radio'?f.checked!==f.defaultChecked
  :f.tagName==='SELECT'?[...f.options].some(o=>o.selected!==o.defaultSelected):f.value!==f.defaultValue);

// A chart's crosshair: the pointer or the slider's keys pick an x, and the readout lists every
// series there. The figure holds a wide and a narrow drawing; both follow the same index.
function setupChart(figure,signal){
  const data=JSON.parse(figure.dataset.chart),readout=figure.querySelector('.stats-chart-readout');
  const input=figure.querySelector('.stats-chart-input');
  // A touch screen gets its own wording for the hint (data-hint-touch).
  const coarse=matchMedia('(pointer: coarse)');
  const hint=()=>coarse.matches&&readout.dataset.hintTouch||readout.dataset.hint;
  const plots=[...figure.querySelectorAll('svg')].map(svg=>({svg,frame:JSON.parse(svg.dataset.frame)}));
  const xOf=(frame,v)=>frame.left+(v-data.min)/(data.max-data.min)*(frame.right-frame.left);
  // markIndex is the calculator's point, where the slider rests while nothing is being read.
  let markIndex=null;
  const resting=()=>markIndex??data.start;
  const setValue=i=>{input.value=String(data.x[i]);input.setAttribute('aria-valuetext',chartValueText(data,i));};
  const show=i=>{
    const index=clamp(i,0,data.x.length-1);
    for(const {svg,frame} of plots){
      const x=xOf(frame,data.x[index]),line=svg.querySelector('.cross');
      line.setAttribute('x1',x);line.setAttribute('x2',x);line.style.display='';
      svg.querySelectorAll('.cross-dot').forEach((dot,s)=>{
        dot.setAttribute('cx',x);
        dot.setAttribute('cy',frame.bottom-data.series[s].values[index]/100*(frame.bottom-frame.top));
        dot.style.display='';
      });
    }
    const head=document.createElement('span');
    head.className='at';head.textContent=data.label+' = '+chartX(data,data.x[index]);
    readout.replaceChildren(head);readout.dataset.state='value';
    for(const s of data.series){
      const row=document.createElement('span'),value=document.createElement('strong');
      value.textContent=chartPercent(s.values[index]);
      // Spaces between the parts, so the readout's text doesn't run the numbers together.
      row.append(value,' '+s.name);readout.append(' ',row);
    }
    setValue(index);
  };
  const hide=()=>{
    readout.textContent=hint();readout.dataset.state='hint';
    for(const el of figure.querySelectorAll('.cross,.cross-dot'))el.style.display='none';
    setValue(resting());
  };
  const indexOfInput=()=>data.x.indexOf(Number(input.value));
  for(const {svg,frame} of plots){
    const point=event=>{
      const r=svg.getBoundingClientRect(),x=(event.clientX-r.left)/r.width*svg.viewBox.baseVal.width;
      const value=data.min+(x-frame.left)/(frame.right-frame.left)*(data.max-data.min);
      let best=0;
      data.x.forEach((v,i)=>{if(Math.abs(v-value)<Math.abs(data.x[best]-value))best=i;});
      show(best);
    };
    svg.addEventListener('pointermove',point,{signal});
    // A press also gives the slider focus, so the keys carry on from the point pressed. Cancelling
    // the press stops the mouse's own mousedown from moving focus straight back to the page;
    // touch-action still lets a swipe scroll.
    svg.addEventListener('pointerdown',event=>{event.preventDefault();point(event);input.focus({preventScroll:true});},{signal});
    // A mouse leaving clears the readout; a tap keeps it until the next one.
    svg.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse'&&document.activeElement!==input)hide();},{signal});
  }
  // The range input's own keys: arrows step by one, Page Up and Page Down by more, Home and End to the ends.
  input.addEventListener('input',()=>show(indexOfInput()),{signal});
  input.addEventListener('focus',()=>show(indexOfInput()),{signal});
  input.addEventListener('blur',hide,{signal});
  coarse.addEventListener('change',()=>{if(readout.dataset.state==='hint')readout.textContent=hint();},{signal});
  hide();
  // Moves the dashed line, ring and label that mark the calculator's values (chartMark), or hides them.
  const mark=m=>{
    markIndex=m?data.x.indexOf(m.x):null;
    for(const {svg,frame} of plots){
      const group=svg.querySelector('.calc-mark');
      group.style.display=m?'':'none';
      if(!m)continue;
      const x=xOf(frame,m.x),y=frame.bottom-data.series[m.series].values[markIndex]/100*(frame.bottom-frame.top);
      const rule=group.querySelector('.calc-rule'),ring=group.querySelector('.calc-ring'),label=group.querySelector('.calc-label');
      rule.setAttribute('x1',x);rule.setAttribute('x2',x);
      ring.setAttribute('cx',x);ring.setAttribute('cy',y);
      const at=markLabel(frame,x,Number(label.dataset.width));
      label.setAttribute('x',at.x);label.setAttribute('text-anchor',at.anchor);
    }
    if(document.activeElement!==input)setValue(resting());
  };
  return {range:{min:data.min,max:data.max},mark};
}

// Fills the fields that follow from others, recomputes, and keeps the values (or forgets them
// once they match the example again). The reset button shows only while there is something to undo.
// source is the field the reader changed; without one (start, reset) everything is filled.
// Typing over a listed Persona's stats switches the choice to "Other values", so a later Rank
// change can't overwrite the edit; speaker, when given, says so with the next announcement.
function refresh(form,source,chart,speaker){
  const kind=form.dataset.calc;
  if(kind==='points'){
    const typed=Boolean(source)&&/^p(St|Vi|Dx|Ag|Lu)$/.test(source.name)&&Boolean(form.elements.persona.selectedOptions[0]?.dataset.ranks);
    if(typed){form.elements.persona.value='custom';speaker?.note('Persona set to Other values.');}
    if(!source||typed||source.name==='persona'||source.name==='rank')fillPersona(form);
  }
  if(kind==='crit')fillStoned(form);
  if(kind==='escape')fillFighters(form);
  const values=update(form);
  chart?.mark(values&&chartMark(kind,values,chart.range));
  const differs=changed(form);
  if(differs)saveValues(kind,valuesOf(form));else forgetValues(kind);
  form.querySelector('[data-calc-reset]').hidden=!differs;
}

// What a form's status line says: the unusable boxes if any, else the points plan, else each
// result with its detail, and the explanation line when there is one.
function spokenText(form){
  const error=form.querySelector('.calc-error').textContent;
  if(error)return error;
  if(form.dataset.calc==='points')return form.querySelector('[data-out="plan"]').textContent;
  const rows=[...form.querySelectorAll('.calc-results > div')].map(row=>
    `${row.querySelector('dt').textContent}: ${[...row.querySelectorAll('dd [data-out]')].map(el=>el.textContent).filter(Boolean).join(', ')}.`);
  return [...rows,form.querySelector('.calc-why')?.textContent].filter(Boolean).join(' ');
}
// Each form speaks once its values have stayed put for a moment, not after every keystroke.
// note() adds a line to the next announcement. The timer stops with the page's signal.
const SPEAK_AFTER=700;
function announcer(form,signal){
  const status=form.querySelector('[data-announce]');
  let timer=0,lead='';
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  return {
    note(text){lead=text;},
    soon(){
      clearTimeout(timer);
      timer=setTimeout(()=>{status.textContent=[lead,spokenText(form)].filter(Boolean).join(' ');lead='';},SPEAK_AFTER);
    },
  };
}

// The screenshots' larger view: one dialog per page, made on first use. A picture shows at up to
// twice the screen's width and never past its own size, so a phone scrolls across it and a wide
// screen shows it whole. Its button or the picture itself opens it; Close, Escape, a press outside
// it or leaving the page closes it, and focus returns to what opened it.
function setupViewer(page,signal){
  if(!page.querySelector('.stats-zoom'))return;
  // opener gets focus back on close: WebKit doesn't focus a clicked button, so the dialog alone
  // would hand focus to the page.
  let dialog=null,opener=null;
  const make=()=>{
    const title='stats-viewer-'+page.dataset.page;
    dialog=document.createElement('dialog');
    dialog.className='cast-dialog stats-viewer';
    dialog.setAttribute('aria-labelledby',title);
    dialog.innerHTML=`<header><h3 id="${title}"></h3><button type="button" data-dismiss autofocus>Close</button></header>`+
      `<div class="stats-viewer-frame" tabindex="0" role="group" aria-labelledby="${title}"><img alt=""></div>`+
      '<p class="stats-viewer-hint" hidden>Scroll or drag across the picture to see the rest.</p>';
    page.append(dialog);
    dialog.addEventListener('click',event=>{
      if(event.target.closest('[data-dismiss]'))return dialog.close();
      if(event.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
    },{signal});
    dialog.addEventListener('close',()=>{
      dialog.querySelector('img').removeAttribute('src');
      if(opener?.isConnected&&document.activeElement!==opener)opener.focus({preventScroll:true});
    },{signal});
  };
  const open=button=>{
    if(!dialog)make();
    opener=button;
    const source=button.parentElement.querySelector('img'),img=dialog.querySelector('img');
    const frame=dialog.querySelector('.stats-viewer-frame'),scrollHint=dialog.querySelector('.stats-viewer-hint');
    // The picture's own width caps the view (--natural in stats.css); its size attributes keep the
    // frame's height right before the image has decoded.
    img.alt=source.alt;img.setAttribute('width',source.getAttribute('width'));img.setAttribute('height',source.getAttribute('height'));
    img.style.setProperty('--natural',source.getAttribute('width')+'px');
    img.src=source.currentSrc||source.src;
    dialog.querySelector('h3').textContent=button.dataset.zoom;
    dialog.showModal();
    frame.scrollTo(0,0);
    scrollHint.hidden=frame.scrollWidth<=frame.clientWidth+1&&frame.scrollHeight<=frame.clientHeight+1;
  };
  page.addEventListener('click',event=>{
    const button=event.target.closest('.stats-zoom')??event.target.closest('.stats-pic')?.querySelector('.stats-zoom');
    if(button)open(button);
  },{signal});
  page.closest('#guide').addEventListener('reader-leave',()=>{if(dialog?.open)dialog.close();},{signal});
}

// A chart that follows a calculator (data-follows) marks that calculator's values on it. app.js
// calls this each time a Stats page is shown; a page is wired once.
const wired=new WeakSet();
export function setupStats(page,signal){
  if(wired.has(page))return;
  wired.add(page);
  setupViewer(page,signal);
  const charts=new Map();
  for(const figure of page.querySelectorAll('.stats-chart')){
    const chart=setupChart(figure,signal);
    if(figure.dataset.follows)charts.set(figure.dataset.follows,chart);
  }
  for(const form of page.querySelectorAll('form.stats-calc')){
    const kind=form.dataset.calc,resetButton=form.querySelector('[data-calc-reset]'),chart=charts.get(kind),speaker=announcer(form,signal);
    form.addEventListener('submit',event=>event.preventDefault(),{signal});
    // Persona and Rank refill the Persona's stats; typing in those stats afterwards keeps the edit.
    const changedBy=event=>{refresh(form,event.target,chart,speaker);speaker.soon();};
    form.addEventListener('input',changedBy,{signal});
    form.addEventListener('change',changedBy,{signal});
    resetButton.addEventListener('click',()=>{
      if(!confirm('Reset this calculator to the example? This will clear your saved values for this calculator.'))return;
      form.reset();
      for(const box of form.querySelectorAll('[data-kept]'))delete box.dataset.kept;
      refresh(form,null,chart);
      speaker.soon();
      // The button hides itself; the form's first box takes the focus.
      fieldsOf(form).find(f=>!f.disabled)?.focus();
    },{signal});
    const saved=loadValues(kind);
    if(saved)applyValues(form,saved);
    refresh(form,null,chart);
  }
}
