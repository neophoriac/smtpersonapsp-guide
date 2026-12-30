import {spent} from './planner-strategy.mjs';
import {protectedOrders} from './planner-items.mjs';
import {loadNative} from './takeda-package.mjs';
import {runNative,confirmed} from './native-menu.mjs';
import {battleOptions} from './boss-encounter.mjs';
import {battlePositions} from './boss-auto-result.mjs';
import {controller,db} from './controller.mjs';
import {prepareFight} from '../compendium/bosses/takeda-battle.mjs';
import {planTakeda} from '../compendium/bosses/takeda-plan.mjs';
import {battleBytes,unavailable,hasCommandCursors} from './takeda-slot.mjs';

export async function test({save,timing,animation,another,recalculate=false,policy,reserve,waits,loadPack,record,seed=null,trackPositions=false},send){
  if(unavailable(save))return send({error:'party'});
  // Match the decision policy used in the emulator comparisons.
  const tables={...db,spells:Object.fromEntries(Object.entries(db.spells).filter(([id])=>id<156))};
  const initial=prepareFight(planTakeda(save,false,tables),save,tables);
  if(!initial)return send({error:'party'});
  let pack;
  try{
    pack=await (loadPack||loadNative)();
  }catch{return send({error:'load'});}
  if(another)seed=Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,'0')).join('');
  const pilot=controller(seed,initial,policy);
  const rounds=[];
  const opts={...battleOptions(5,pack.options),timing,animation,recalculate,compareTiming:!!loadPack};
  opts.commandCursors=hasCommandCursors(save.battleInput);
  const battle=await runNative(pack,battleBytes(save.battleInput),opts,{
    ...record,roll:seed,waits,
    decide:protectedOrders(v=>{
      if(v.round>80)throw Error('limit');
      if(v.party[10].id||v.round===1&&v.party.slice(5,10).some((p,i)=>p.id!==(i===2?181:186)))throw Error('formation');
      return pilot.choose(v)[1];
    },reserve),
    onOrder(v,requests){
      if(v.round>80)throw Error('limit');
      rounds.push({moves:confirmed(v,requests??save.members.map(()=>null))});
      record?.committed?.(v);
      send({round:v.round});
    }
  });
  if(!['won','lost'].includes(battle.reason)||!rounds.length)return send({error:'coverage'});
  // Reject stale or inconsistent tracker snapshots instead of labeling
  // a result with the wrong members, loadout or grid.
  if(!battle.setup||save.members.some((m,i)=>{
    const p=battle.setup.party[i],pos=battle.setup.pos[i];
    return p.id!==m.id||p.hp!==m.hp[0]||p.sp!==m.sp[0]||battle.setup.ranks[i]?.id!==m.personas[m.equipped].id||
      !pos||pos[0]/2+5*pos[1]!==save.formations.grids[save.formations.active][i];
  }))return send({error:'stale'});
  const foes=v=>v.party.slice(5,10).map((p,slot)=>({id:p.id,hp:p.hp,slot}));
  const hp=v=>v.party.slice(0,save.members.length).map(p=>p.hp);
  const end=battle.events.at(-1);
  if(end?.type!==battle.reason||end.round!==rounds.length)return send({error:'coverage'});
  for(const v of battle.events){
    if(v.type==='end'||v===end){
      const row=rounds[v.round-1];
      row.hp=hp(v);
      if(trackPositions)row.enemies=foes(v);
      row.boss=v.party[7].hp;
      row.agents=v.party.slice(5,10).filter(p=>p.id===186&&p.hp>0).length;
    }
  }
  if(rounds.some(r=>!r.hp))return send({error:'coverage'});
  send({...(loadPack?{windows:battle.windows}:{}),...(trackPositions?{positions:battlePositions(battle)}:{}),
    usage:spent(battle.setup,end),result:{won:battle.reason==='won',opening:hp(battle.opener.at(-1)),...(trackPositions?{initial:{enemies:foes(battle.opener.at(-1))}}:{}),rounds}});
}
