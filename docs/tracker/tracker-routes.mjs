import {hasBit} from '../saves/save-decode.mjs';
import {committedRoute} from '../saves/save-session.mjs';
import {matches} from './checklists/reward-state.mjs';

// US PSP object bank, verified by room rather than by world. Mikage-cho
// includes both the common opening and several SEBEC-only dungeons.
export function boxRoute(bit){
  if(bit<=10)return null;
  if((bit>=288&&bit<=330)||(bit>=352&&bit<=365))return 'snow';
  return 'sebec';
}
export const movieRoute=index=>index<7?null:index<20?'sebec':'snow';
// One-based demon IDs absent even after allowing optional areas, town
// encounters and scripted grants. The native Avatar target stays at 142.
const shortMissing=new Set([1,2,27,35,36,37,44,45,51,52,58,64,65,69,76,77,84,98,104,105,111,112,135]);
const lateCityOnly=new Set([3,29,46,53,78,85,91,136]);
// Allow the entire clear-gated Peak: a route clear can unlock the upper
// floors when this same numbered save is reloaded with an updated SYSI.
const frozenMissing=new Set([59,70,99,113,119]);
export function eventRoute(rule){
  // The slot predicates also contain party and ending tests. Only the
  // explicit opposing route gate determines ownership across playthroughs.
  const gate=rule.excluded;
  if(gate===0x21||gate?.any?.includes(0x21))return 'sebec';
  if(gate===0x22||gate?.any?.includes(0x22))return 'snow';
  return null;
}

export function routeScope(state,both=false){
  const current=committedRoute(state.data);
  const route=both?null:current;
  const archived=both?Object.entries(state.retained||{}).map(([history,run])=>({...run,history})):[];
  // When the newest file is an opening save, it still controls the story.
  // Do not mix a third playthrough into the two route scores from SAVEDATA.
  const runs=state.routeSlots&&!current&&archived.length?archived:[state,...archived];
  const available=owner=>!route||!owner||owner===route;
  const missing={data:null,marks:state.marks,answers:{}};
  function source(owner,positive){
    // Resolve each record independently. Do not combine flag banks: an
    // AND condition must be proved in a single run. Shared records count once.
    if(!both||owner===current&&owner)return state;
    if(!owner)return runs.find(positive)||runs[0];
    // Keep unsaved manual checks usable without reading the wrong slot's
    // object, party or story bits as evidence for the missing route.
    return archived.find(run=>run.history===owner)||(current||state.routeSlots?missing:state);
  }
  // Evaluate alternatives against their own slot even with both lists open.
  // A gallery unlock can belong to another run and never selects a branch.
  const branch=owner=>{
    const data=source(owner).data;
    return committedRoute(data)===owner?data:null;
  };
  const sebecSlot=branch('sebec'),snowSlot=branch('snow');
  const sebecFlag=n=>hasBit(sebecSlot?.flags,n);
  const snowFlag=n=>hasBit(snowSlot?.flags,n);
  const short=sebecFlag(0x54)&&!sebecFlag(0x53);
  const passed=sebecFlag(0x53)&&!sebecFlag(0x54);
  const set=n=>hasBit(state.data?.flags,n);
  const lateCity=set(0x6e)||set(0x24d);
  const snow=route==='snow';
  // Room 339 takes the place of Toro's pair. In room 354 either chest
  // locks the other. Keep ordinary missed checks in the denominator.
  const toro=snow&&set(0x150)&&!set(0x14f);
  const alternate=snow&&set(0x14f);
  const trap=snow&&set(0xd3)&&!set(0x163);
  const shardLimit=12-Number(alternate)-Number(trap);
  const shardCount=Array.from({length:12},(_,i)=>snowFlag(0xad+i)).filter(Boolean).length;
  const possible=shardCount+(snowFlag(0x92)&&!snowFlag(0x150)?2:0);
  const failed=snowFlag(0x94)&&!snowFlag(0x95)&&possible<8;
  const continuing=snowFlag(0x95)||shardCount>=8;
  const branches={short,passed,spared:sebecFlag(0x46),fought:sebecFlag(0x63),failed,continuing};
  const noSpiegel=failed||shardLimit<12||snow&&set(0x95)&&!set(0x12f);
  const rival=set(0x28)||set(0x29)||set(0x2a);
  function reward(rule){
    if(short&&(/^reward-12(1[6-9]|2[0-2])-/.test(rule.id)||rule.excluded?.any?.includes(0x54)))return false;
    if(failed&&/^reward-(406|416|778|804)-/.test(rule.id))return false;
    if(!route)return true;
    if(matches(state.data,rule.excluded))return false;
    const id=rule.id;
    if(route==='sebec'){
      if(id==='reward-51-16-7'&&!set(0x29)&&(set(0x28)||set(0x2a)||set(0x35)))return false;
    }else{
      if(noSpiegel&&/^reward-(406|804)-/.test(id))return false;
      if(toro&&id==='reward-339-7-6')return false;
      if(alternate&&id==='reward-219-11-3')return false;
      if(trap&&id==='reward-354-4-2'||set(0x163)&&rule.trap)return false;
    }
    if(id==='reward-18-12-3'&&set(0x13))return false;
    return true;
  }
  function activity(a){
    if(!available(eventRoute(a)))return false;
    if(short&&(['mikage-ruins','alaya-rewards'].includes(a.id)||a.id==='alice'&&!both))return false;
    if(route==='sebec'&&a.id==='recruiting-reiji'&&!set(0x35)&&(rival||set(0x12)&&!set(0x13)))return false;
    if(a.id==='alternate-battles'&&passed&&branches.spared)return false;
    if(failed&&['ambrosia-exchanges','raiho-ride','masked-girl'].includes(a.id))return false;
    if(noSpiegel&&a.id==='spiegel-gear')return false;
    return true;
  }
  function step(id,key){
    if(id==='alternate-battles'&&((key==='bear'&&passed)||(key==='hariti'&&branches.spared)))return false;
    if(id==='alaya-rewards'&&key==='hariti'&&branches.fought)return false;
    if(failed&&id==='snow-gifts'&&key==='friend')return false;
    return true;
  }
  function movie(i){
    if(!available(movieRoute(i)))return false;
    if(short&&i>10&&i<20)return false;
    if(continuing&&i===39||failed&&i>=40)return false;
    if(snow&&i>=27&&i<=38&&i>26+shardLimit)return false;
    return true;
  }
  function box(entry){
    const bit=entry.bit;
    if(bit>=297&&bit<=300&&(snowSlot?.evidence?.five||snowSlot?.evidence?.six))return false;
    return available(boxRoute(bit))&&!(short&&bit>=86&&bit<=107)&&!(failed&&bit>=354&&bit<=365);
  }
  function card(i){
    if(both)return true;
    if(state.data?.spellCards?.[i])return true;
    if(short)return !shortMissing.has(i+1)&&(lateCity||!lateCityOnly.has(i+1));
    return !failed||!frozenMissing.has(i+1);
  }
  return {current,route,both,runs,available,source,box,reward,activity,step,movie,card,shardLimit,branches};
}
