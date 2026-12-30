import {node} from '../tracker/tracker-dom.mjs';
import {button,select,skill} from './planner-controls.mjs';
import {openingWaits,laterWaits,combinedWaits,sensitive} from './planner-timing.mjs';
import {outcome} from './planner-trials.mjs';

// Interior points of the four opening waits on every supported device.
// The native simulation measures the actual wait. Never override its clock.
const fades=[.875,.625,.25,.05].map((fieldPhase,i)=>({fieldPhase,openingWait:21+i}));

// Keep timing comparisons separate from Suggested and Try another roll.
// An unchanged visible log can still have a different clock for later tests.
export function comparison({windows,result,casts,positions,openingWait}){
  const buttons=sensitive(windows);
  const audio=fades.some(f=>f.openingWait===openingWait)?{
    pending:fades.filter(f=>f.openingWait!==openingWait),checking:false,note:''
  }:null;
  if(!buttons&&!audio)return null;
  const original={result,casts,positions,windows,openingWait,waits:{}};
  return {logs:[original],samples:buttons?[original]:[],selected:0,later:false,combined:false,audio,
    queue:buttons?openingWaits():[],tried:0,failed:0,working:false,note:''};
}

export function record(state,sample){
  if(sample.waits.fieldPhase!=null){
    const audio=state.audio;
    if(outcome(sample.result)==='incomplete'||sample.openingWait!==sample.waits.openingWait)return;
    audio.pending=audio.pending.filter(f=>f.openingWait!==sample.openingWait);
  }else{
    state.queue.shift();
    state.tried++;
    if(outcome(sample.result)==='incomplete'){state.failed++;return;}
    if(!state.combined)state.samples.push({windows:sample.windows,waits:sample.waits});
  }
  const key=s=>JSON.stringify([s.result,s.casts]);
  const signature=key(sample);
  if(!state.logs.some(s=>key(s)===signature))state.logs.push(sample);
}

export function finish(state){
  if(!state.later){
    state.later=true;
    state.queue=laterWaits(state.samples);
  }else if(!state.combined){
    state.combined=true;
    state.queue=combinedWaits(state.samples);
    state.samples=[];
  }
  state.tried=0;
}

function describeChange(original,other,names){
  const a=original.result.rounds,b=other.result.rounds;
  if(!a.length||!b.length)return 'The results differ before both sides finish the first round.';
  const first=b.findIndex((after,i)=>JSON.stringify(a[i])!==JSON.stringify(after)||
    JSON.stringify(original.casts?.[i])!==JSON.stringify(other.casts?.[i]));
  const hp=b.at(-1).hp.flatMap((n,j)=>{
    const before=a.at(-1).hp[j];
    return n===before?[]:[names[j]+' '+before+' → '+n+' HP'];
  });
  const when=first>=0?'The first difference is in round '+(first+1)+'.':
    b.length<a.length?'The fight ends earlier.':'The final results differ.';
  return when+(hp.length?' Final HP compared with the original · '+hp.join(' · '):'');
}

function logLabel({result,waits},i){
  const n=result.rounds.length;
  const ending=result.outcome==='retreat'?'Escape':result.won||result.outcome==='won'?'Win':'Loss';
  const label=!i?'Original':waits.fieldPhase!=null?'Music fade '+i:'Pause '+i;
  return label+' · '+ending+' · '+n+(n===1?' round':' rounds');
}

function ending(result){
  if(result.escaped)return 'your party escaped';
  if(outcome(result)==='retreat')return 'an enemy fled';
  return outcome(result)==='won'?'you won':'you lost';
}
export function audioSummary({audio,logs}){
  // A later button test must never trigger the music warning.
  const variants=logs.filter(s=>s.waits.fieldPhase!=null);
  const original=ending(logs[0].result);
  const other=[...new Set(variants.map(s=>ending(s.result)))].filter(s=>s!==original);
  const parts=[];
  if(other.length)parts.push('In the first simulation, '+original+'. With the same roll and a different music fade, '+other.join(' or ')+'. Your save doesn’t record the exact timing.');
  if(audio.checking)parts.push('Checking the music fade…');
  else if(audio.pending.length)parts.push(audio.note||'Only '+(4-audio.pending.length)+' of 4 music timings finished. Try the remaining checks again.');
  else if(!other.length)parts.push('All four music timings gave the same outcome.'+
    (variants.length?' Some rounds played out differently.':''));
  return {text:parts.join(' '),warning:!!other.length||!audio.checking&&!!audio.pending.length};
}

export function timingView(state,names,{run,pick,cancel,stopAudio}){
  const box=node('div',null,'bp-timing');
  const {logs,selected,queue,working,later,failed,audio}=state;
  if(audio){
    const summary=audioSummary(state);
    const text=node('small',summary.text,'bp-audio');
    text.classList.toggle('bp-warn',summary.warning);
    text.setAttribute('role','status');
    box.append(text);
    if(audio.checking&&!working)box.append(button('Stop check',stopAudio));
  }
  const action=button(working?'Stop comparison':!queue.length?'Compare timing':state.combined?'Try combined pauses':later?'Check later rounds':'Compare timing',working?cancel:run);
  if(queue.length||working||audio?.pending.length&&!audio.checking)box.append(action);
  if(queue.length||later){
    const explanation=node('small');
    if(later)explanation.textContent='Pause tests keep the original music timing, setup and starting roll.';
    else explanation.append('A pause before ',skill(91),' can change who gets hit. Compare three delays before the first turn with the same roll and music timing.');
    box.append(explanation);
  }
  if(logs.length>1){
    const choices=logs.map((sample,i)=>[i,logLabel(sample,i)]);
    const field=select('Battle log',choices,selected,i=>pick(+i));
    box.append(field);
    if(selected)box.append(node('p',describeChange(logs[0],logs[selected],names)));
    else if(logs.length===2)box.append(node('p',describeChange(logs[0],logs[1],names)));
    else box.append(node('small','Choose an alternative to see where it differs from the original.'));
  }
  if(!working&&later&&queue.length){
    const detail=state.combined?'Try pauses in several rounds together. ':'Try a pause in one later round at a time. ';
    box.append(node('small',detail+queue.length+(queue.length===1?' test left.':' tests left.')+' Long fights may take a while.'));
  }
  if(!working&&later&&logs.length===1&&!failed&&!audio?.pending.length)box.append(node('small','No other battle log was found.'));
  if(failed)box.append(node('small',failed+(failed===1?' test was':' tests were')+' incomplete. Only finished battles appear here.','bp-warn'));
  const progress=node('small',state.note,'bp-progress');
  progress.setAttribute('role','status');
  box.append(progress);
  return box;
}
