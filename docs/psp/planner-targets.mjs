import catalog from './planner-data.mjs';
import shapes from './planner-skill-data.mjs';
import party from '../party/party-data.mjs';
import {weaponReach} from '../party/formations.mjs';

// Stock Persona skills plus Desanga (inheritance), Omega Cluster and
// Alpha Blaster (tablets). Dungeon actions have no battle menu entry.
const learnable=new Set([...catalog.stock.flatMap(p=>p.skills),64,76,110]);
for(const id of [0,115,243,244])learnable.delete(id);
export const battleSkill=id=>learnable.has(id)&&!!shapes[id];
export function kind(id){
 if(!battleSkill(id))return null;
 if(id===66||id===107||id===108)return 'revive';
 if(id>=65&&id<=70||id>=95&&id<=97||id===101||id>=103&&id<=106||id===116)return 'ally';
 if(id===86||id>=87&&id<=90||id>=92&&id<=94||id>=98&&id<=100||id===102||id===109||id>=140&&id<=143)return 'allies';
 if(id===114||id===162)return 'party';
 if(id===76)return 'lowest';
 if(shapes[id]==='side')return 'foes';
 if(Array.isArray(shapes[id]))return 'area';
 return shapes[id]==='one'?'enemy':shapes[id];
}
export const cellOf=pos=>pos?pos[0]/2+5*pos[1]:-1;
export const valid=id=>id!==184&&id!==194&&!!catalog.foes[id]?.resist;
export const targets=fight=>fight.units.filter(([id])=>valid(id));
export function reachable(id,cell,foes){
 const pattern=party.reach.patterns[party.reach.abilities[id]];
 if(!pattern)return foes;
 if(cell<0)return [];
 const mask=weaponReach(pattern.rows,pattern.fixed,Math.floor(cell/5),cell%5);
 // US 0x84e18 converts a half-column to the left square for reach.
 // Keep the original coordinates for cursor distance and area effects.
 return foes.filter(([,c])=>mask[Math.floor(c)]);
}
// US menu routine 0x8ec88 scans enemy slots in order. A candidate
// replaces the last one only if it is at least as far forward AND at
// least as close to the user's column. Exact ties go to the later slot.
export function menuAim(foes,cell){
 let best,front=0,distance=Infinity;
 for(const foe of foes){
   const row=Math.floor(foe[1]/5),dx=Math.abs(foe[1]%5-cell%5);
   if(row<front||dx>distance)continue;
   best=foe;front=row;distance=dx;
 }
 return best;
}
export function affected(id,foes,aim){
 const mode=kind(id);
 if(['foes','reach-many','lowest','party'].includes(mode))return foes;
 if(mode!=='area')return [aim];
 const rows=shapes[id],origin=aim[1];
 return foes.filter(([,c])=>{
   const y=2+Math.floor(c/5)-Math.floor(origin/5),x=2+c%5-origin%5;
   return x>=0&&x<=4&&!!(rows[y]&(1<<Math.round(4-x)));
 });
}
export function allyTarget(id,party,index,preferred){
 const mode=kind(id),dead=mode==='revive';
 const candidates=party.slice(0,5).flatMap((a,i)=>a.id&&(dead?!a.hp&&a.ail===17&&i!==index:a.hp>0)?[i]:[]);
 if(!candidates.length)return;
 const score=i=>{
   const a=party[i];
   if(id>=103&&id<=106)return a.ail===id-90?0:1;
   if(id===101)return a.ail?0:1;
   if(id>=95&&id<=97)return a.hp/Math.max(1,a.max);
   return i===index?0:1;
 };
 if(mode==='allies')return [index,candidates.reduce((n,i)=>n|1<<i,0)];
 const chosen=candidates.includes(preferred)?preferred:candidates.sort((a,b)=>score(a)-score(b))[0];
 return [chosen,1<<chosen];
}
