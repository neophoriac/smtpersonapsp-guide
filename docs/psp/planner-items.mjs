import {kind,allyTarget} from './planner-targets.mjs';

// US Item menu. IDs 26–34 use their own commands instead of the usual skill field.
export const supplies=[1,2,3,4,5,10,11,16,27,34];
export const effects={
 1:95,2:96,3:97,4:107,5:108,6:105,7:104,8:103,9:106,10:101,11:102,12:92,13:93,14:94,16:95,17:114,
 26:243,27:237,28:241,29:244,30:245,31:236,32:229,33:232,34:246,
 ...Object.fromEntries(Array.from({length:32},(_,i)=>[36+i,3+6*Math.floor(i/4)+i%4])),
 68:51,69:54,70:71,71:72,72:73,73:74,74:75,75:76,76:79,77:82,
 78:97,79:100,80:103,81:104,82:105,83:106,84:108,85:110
};
export const itemCode=id=>2000+id;
export const itemId=code=>effects[code-2000]?code-2000:0;
export const itemKind=id=>kind(effects[id])??([29,30].includes(id)?'allies':id>=31&&id<=33?'foes':'ally');

// Leave the actual bag intact. Only the decision sees the spendable quantity.
// Reserve against all orders in the round even when the PSP would accept a
// second command for the same last copy.
export function protectedOrders(decide,reserve){
 const limits=Object.entries(reserve||{});
 if(!limits.length)return decide;
 if(limits.some(([id,n])=>!effects[id]||!Number.isInteger(n)||n<0||n>99))throw Error('Invalid item limit');
 return v=>{
   const bag={...v.bag};
   for(const [id,n] of limits)bag[id]=Math.max(0,(bag[id]||0)-n);
   const orders=decide({...v,bag});
   return orders.map(o=>{
     if(o?.[0]!==2||!reserve[o[2]])return o;
     if(!bag[o[2]])return [5];
     bag[o[2]]--;
     return o;
   });
 };
}
export function requestItem(id,preferred,v,i,foes){
 if(!v.bag[id])return [5];
 const mode=itemKind(id);
 if(mode==='ally'||mode==='revive'){
   const target=allyTarget(effects[id],v.party,i,preferred);
   if(!target)return [5];
   return [2,0,id,target[0]];
 }
 if(mode==='enemy'||mode==='area'){
   if(!foes.length)return [5];
   if(foes.some(f=>f[2]===preferred))return [2,0,id,5+preferred];
 }
 // Let the game place fixed and automatic cursors and calculate the mask.
 return [2,0,id];
}
