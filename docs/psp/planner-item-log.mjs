import {A,B,W} from './loop.mjs';

// Read the branch the US game actually took. Zero damage alone is ambiguous.
// No writes to the guest or extra random draws. Slots are captured before
// the game clears defeated actors. Leave unobserved reasons unspecified.
export const itemSites=[0xab55c,0xab5b4,0x860fc,0x86138,0xab5f0,0xa85b4,0xa8c28,0xa8d68];
export function itemObserver(casts,observe){
 return ctx=>{
   observe?.(ctx);
   const {rel,rb,r}=ctx;
   if(!itemSites.includes(rel))return;
   const i=rb(W-0xb68+rb(W-0xb6c));
   if(i>=5)return;
   const move=casts.at(-1)?.[i],actor=A+i*280;
   if(!move?.item||rb(actor+0xe7)!==2||rb(actor+0xdc)!==move.item)return;
   let outcome,target=r[16];
   if(rel===0xab55c&&(r[18]|0)<=0)outcome='blocked';
   if(rel===0xab5b4&&!r[2])outcome='miss';
   if(rel===0xab5f0&&r[2])outcome='applied';
   if(rel===0x860fc||rel===0x86138){
     if(r[31]-B!==0xab5f0||r[4])return;
     target=r[7];outcome=rel===0x860fc?'immune':'condition';
   }
   if(rel===0xa8c28||rel===0xa8d68||rel===0xa85b4){
     target=r[19];
     if(rel===0xa85b4&&r[2])return;
     outcome=rel===0xa8c28?'absorbed':rel===0xa8d68?'reflected':'miss';
   }
   const slot=(target-A)/280-5;
   if(outcome&&Number.isInteger(slot)&&slot>=0&&slot<9){
     (move.effects??={})[slot]={id:rb(target+62),outcome};
   }
 };
}

// Compare adjacent turns, including the final observation if combat ended
// before another turn. An accepted menu choice need not consume a copy.
export function markSpending(casts,events){
 let pending;
 for(const moves of casts)for(const m of moves)if(m?.item)m.spent=false;
 for(const v of events){
   if(pending&&v.type!=='aim'){
     const {move,qty}=pending;
     move.spent=v.bag[move.item]<qty;
     pending=null;
   }
   if(v.type!=='turn')continue;
   const i=v.queue[v.index],move=casts[v.round-1]?.[i];
   if(!move?.item||v.party[i]?.order!==2||v.party[i].item!==move.item)continue;
   const qty=v.bag[move.item];
   if(!qty)move.empty=true;
   else pending={move,qty};
 }
}
