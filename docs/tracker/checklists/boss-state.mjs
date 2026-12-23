import {hasBit} from '../../saves/save-decode.mjs';
import {chamberWin,priorChamber} from '../../saves/save-evidence.mjs';
import {minimumWins} from '../../saves/save-history.mjs';

export const TAKEDA_CLEAR=0x30;

// Two possible opponents share one courtyard and one roaming encounter
// has several locations. Resolve the visible encounter by the pin it links to.
export function bossAt(groups,pin){
  const rows=groups.flatMap(g=>g.rows).filter(row=>row.links.some(place=>place.id===pin));
  if(!rows.length)return null;
  return {id:rows[0].id,status:rows.length>1?'Pending choice':rows[0].status};
}

// Each entry is one encounter, including phased bosses and two-wave chambers.
// Decisions come from the numbered file. Never let a movie from a different
// playthrough pick the route, the quiz result or the courtyard opponent.
export function bossRecords(pins,scope,system,activities){
  const groups=[];
  const {short,passed,spared,fought,failed,continuing}=scope.branches;
  const movies=system?.movies;
  const valid=save=>hasBit(save?.flags,0x21)&&hasBit(save.flags,0x22)?null:save;
  const group=name=>{
    const rows=[];
    groups.push({name,rows});
    return rows;
  };
  const optional=(id,key)=>activities.get(id)?.progress.rows.find(r=>r.id===key);
  function record(rows,id,done,status,options={}){
    const pin=pins['boss-'+id];
    const {name=pin?.name,links=[pin],manual,waiting=null}=options;
    const counted=!waiting;
    if(manual?.manual&&counted){
      done=manual.done;
      status=done?'Marked done':'Marked incomplete';
    }
    if(waiting==='slot')status='Needs numbered save';
    if(waiting==='system')status='Needs system save';
    if(waiting==='choice')status=done&&options.profile?'System clear · Not counted':'Pending choice';
    const row={id,name,links,statsKey:options.statsKey??id,counted,done:counted&&!!done,waiting,status};
    if(row.done&&options.minimum)row.minimum=options.minimum;
    rows.push(row);
  }
  function story(owner,name){
    const rows=group(name);
    const save=valid(scope.source(owner).data);
    const set=n=>hasBit(save?.flags,n);
    function fight(id,done,options={}){
      const waiting=options.pending?'choice':!save?'slot':null;
      record(rows,id,done,done?'Cleared':'Not cleared',{...options,waiting});
    }
    function ending(id,indices,pending,name,statsKey){
      const done=indices.every(i=>movies?.[i]);
      const waiting=pending?'choice':!movies?'system':null;
      record(rows,id,done,done?'Cleared · System save':'No clear · System save',{name,waiting,profile:true,statsKey});
    }
    return {set,fight,ending};
  }

  if(scope.available('sebec')){
    const {set,fight,ending}=story('sebec','SEBEC');
    fight(57,set(TAKEDA_CLEAR));
    fight(68,set(0x36));
    fight(92,set(0x44)&&set(0x3d));
    // Both audiences set 47 before battle. The return scene clears 167.
    const queen=set(0x3c)&&set(0x47)&&!set(0x167);
    const level=queen?(set(0x40)?40:50):null;
    fight(100,queen,{name:level?'Harem Queen · Lv. '+level:undefined,statsKey:level===50?'queen-50':100});
    if(!passed)fight(118,set(0x143)&&set(0x54),{pending:!short,manual:optional('alternate-battles','bear')});
    fight(134,set(0x59));
    if(!spared)fight(137,fought,{pending:!fought,manual:optional('alternate-battles','hariti')});
    fight(147,set(0x67),{name:'Kandori → God Kandori'});
    if(!short)ending(213,[16,17,18,19],!passed);
  }
  if(scope.available('snow')){
    const {set,fight,ending}=story('snow','Snow Queen');
    fight(262,set(0x8b));
    fight(329,set(0x91));
    fight(342,set(0x92));
    fight(384,set(0x93));
    if(!continuing)ending(401,[39],!failed,'Lady Snow','lady-snow');
    if(!failed){
      fight(401,set(0x95),{name:'Lady Masquerade',pending:!continuing,statsKey:'lady-masquerade'});
      ending(458,[41],!continuing);
    }
  }

  const ruins=scope.available('sebec')&&!short,peak=scope.available('snow');
  if(ruins||peak){
    // A roaming encounter has several pin targets and one defeat credit.
    const links=Object.values(pins).filter(p=>p.id.startsWith('boss-alice-')&&(p.world==='snow'?peak:ruins));
    const runs=(short?[scope.source('snow')]:scope.runs).map(run=>valid(run.data));
    // The shared optional record already resolves manual overrides per route.
    // A raw species bit from a corrected slot must not restore a refused win.
    const manual=optional('alice','alice');
    const alice=manual?.done;
    const waiting=manual?.manual||runs.some(save=>save?.evidence?.alice!==undefined)?null:'slot';
    record(group('Rare encounters'),'alice',alice,alice?'Defeated':'Not defeated',{name:'Alice',links,manual,waiting});
  }
  function chambers(owner,name,activity,start,count){
    const rows=group(name),save=valid(scope.source(owner).data);
    for(let i=0;i<count;i++){
      const id=start+i,won=hasBit(save?.flags,chamberWin(id)),prior=priorChamber(save,id);
      const manual=activities.get(activity)?.progress.rows.find(row=>row.chamber===id);
      const minimum=minimumWins(save,id);
      record(rows,id,won||prior,won?'Won this visit':prior?'Won on an earlier visit':'No win recorded',
        {manual,minimum,waiting:save||manual?.manual?null:'slot'});
    }
  }
  if(ruins)chambers('sebec','Mikage Ruins · B12 rematches','mikage-ruins',1216,7);
  if(peak)chambers('snow','Devil’s Peak · Two-wave battles','devils-peak',1225,10);
  return groups;
}
