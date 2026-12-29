import {hasBit} from '../../saves/save-decode.mjs';
import {marked} from './collection-state.mjs';
import {rewardState} from './reward-state.mjs';
import {eventRoute} from '../tracker-routes.mjs';

// The optional checklist owns the cutoff,
// party/route exclusions and evidence. Only a 'past' row needs a question.
const scenes={
  'opening-errands':{
    hanya:'Did Hanya stop you at the hole in the school wall?',
    play:'Did you hear the Drama Club discuss the festival play?',
    dream:'Did the student in Class 2-2 tell you about her dream of a blue room?',
    homeEc:'Did you hear the girls in the Home Ec Room talk about Yosuke and Chisato?',
    cram:'Did you hear the students in Class 3-7 make plans for cram school?',
    art:'Did you talk to the Art Club member about Maki and Chisato?',
    lunch:'Did you hear the argument about Nurse Natsumi in Class 3-1?',
    shrine:'Did Yukino read about Alaya Shrine before you went to the hospital?',
    history:'Did the girl at the Historical Society tell you about the Expel Mirror?',
    police:'Did you meet the lieutenant at the police station before visiting Maki?',
    bet:'Did Mark mention the bet at Peace Diner?',
    yamaoka:'Did Yamaoka ask you to keep his hospital visit a secret?',
    couple:'Did Mark give directions to the couple at hospital reception?',
    exam:'Did the nurse send you out of the Examination Room?',
    visitor:'Did you listen to the old man who mistook you for Hiroshi on 2F?',
    nurses:'Did the nurses on 2F mention Mark’s earlier visits to Maki?',
    again:'After the hospital, did Mark call for his mother at Rosa Candida?'
  },
  'other-scenes':{
    question:'Did you talk to your party in the Art Room after fighting Ogre?',
    lovecraft:'Did you hear Maki mention Lovecraft at the Historical Society?'
  },
  'spiegel-gear':{tartarus:'Did you enter Tartarus from Thanatos Tower?'},
  'nemesis-shortcuts':{
    five:'Did you take the 5F shortcut straight to Nemesis?',
    six:'Did you take the 6F shortcut straight to Nemesis?'
  }
};

function possibleShortcut({data},rows,id){
  // The late 5F exit is the only way up to 6F. The late 6F exit and
  // the four 7F pickups prove the party took neither shortcut.
  if(hasBit(data.flags,0x153)||[297,298,299,300].some(n=>hasBit(data.pickups,n)))return false;
  if(rows.some(r=>r.id!==id&&r.done))return false;
  return id===(hasBit(data.flags,0x152)?'six':'five');
}

// A shared question can already have an answer in the other playthrough.
// Suppress the repeat in Current route and Story. In Both routes, keep the
// original owner for history and edits. Never copy credit into the other save.
function sharedSource(id,source,answered,runs,editing){
  if(editing?.id===id){
    if(!runs)return null;
    const owner=runs.find(run=>run.history===editing.route);
    if(owner)return owner;
  }
  if(answered(source))return source;
  if(runs)return runs.find(answered)||source;
  return Object.values(source.retained||{}).some(answered)?null:source;
}

export function manualChecks(activities,runs,editing){
  // Put later questions ahead of unanswered ones from the opening so
  // reaching a new cutoff still brings the relevant questions into view.
  const later=[],ward=[],opening=[];
  function add(group,id,prompt,source){
    const answer=marked(source,id)?Number(source.marks[id]):undefined;
    group.push({id,prompt,source,answer,manual:true});
  }
  for(const [page,prompts] of Object.entries(scenes)){
    const item=activities.get(page);
    if(!item)continue;
    const {source,progress:{rows}}=item;
    for(const row of rows){
      if(row.hidden||!prompts[row.id])continue;
      const owner=page==='opening-errands'?
        sharedSource(row.key,source,run=>marked(run,row.key),runs,editing):source;
      // The current save's cutoff controls new prompts, not the history
      // of another save that has already passed this scene.
      if(!owner||(owner===source&&row.status!=='past'))continue;
      if(page==='nemesis-shortcuts'&&!possibleShortcut(source,rows,row.id))continue;
      const group=page!=='opening-errands'||row.id==='again'?later:
        ['yamaoka','couple','exam','visitor','nurses'].includes(row.id)?ward:opening;
      add(group,row.key,prompts[row.id],owner);
    }
  }
  return [...later,...ward,...opening];
}

export function reviews(activities,rewards,w,runs,editing){
  const entries=[];
  for(const {rule,result,source} of rewards){
    if(!rule.question)continue;
    const answer=run=>run===source?result.answer:rewardState(rule,run.data,run.answers).answer;
    const owner=eventRoute(rule)?source:
      sharedSource(rule.id,source,run=>answer(run)!==undefined,runs,editing);
    if(!owner||(owner===source&&result.group!=='need'&&result.answer===undefined))continue;
    entries.push({id:rule.id,prompt:w[rule.question],source:owner,limit:rule.limit,answer:answer(owner)});
  }
  return entries.concat(manualChecks(activities,runs,editing));
}
