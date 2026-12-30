// Observe committed menu orders only. We compare the start of two turns,
// so 65 observations cover 64 full rounds. Never skip a turn or decide a
// result here. A later hit, summon, retreat or status can still end a fight.
const span=64;
export function trackOrders(){
 const history=[];
 let key='';
 return {
   observe(v,moves){
     const living=v.party.slice(0,5).filter(m=>m.id&&m.hp);
     const actor=living[0],slot=v.party.indexOf(actor),move=moves[slot];
     const guard=move?.guard,gun=move?.cmd===3;
     const foes=v.party.slice(5).filter(m=>m.id&&m.hp);
     if(living.length!==1||actor.ail||!foes.length||(!guard&&!gun)){
       history.length=0;
       return;
     }
     const next=[slot,actor.id,actor.hp,actor.sp,guard?'guard':'gun',...foes.map(m=>m.id)].join('/');
     if(key!==next||history.at(-1)?.round!==v.round-1)history.length=0;
     key=next;
     history.push({round:v.round,slot,guard:!!guard,hp:foes.reduce((sum,m)=>sum+m.hp,0)});
     if(history.length>span+1)history.shift();
   },
   diagnosis(){
     if(history.length!==span+1)return;
     const {hp,guard,slot,round}=history.at(-1),start=history[0].hp;
     // This is a label for unfinished runs. Require at most 1% net damage
     // and exclude last-minute recoveries from a nearly finished battle.
     if(hp<(guard?start:start*.99)||history.some(s=>s.hp<start*.95))return;
     return {guard,slot,round,span,start,hp};
   }
 };
}

export const retryRounds=60;
// All squares use the same coordinates as the player's formation editor.
// Swapping active members preserves spacing and leaves reserves alone.
export function otherPositions(cells,actors,slot,fitted){
 const survivor=actors[slot],options=[];
 if(!survivor)return options;
 function add(grid){
   if([cells,...options].some(old=>old.every((n,i)=>n===grid[i])))return;
   options.push(grid);
 }
 add(fitted);
 for(const row of [0,1]){
   const other=actors.filter(m=>Math.floor(m.cell/5)===row&&m!==survivor)
     .sort((a,b)=>Math.abs(a.cell%5-2)-Math.abs(b.cell%5-2))[0];
   if(!other)continue;
   const grid=cells.slice();
   grid[other.i]=cells[survivor.i];
   grid[survivor.i]=cells[other.i];
   add(grid);
 }
 return options;
}

// Let another attacker take the survivor's place, even when the party
// already has an optimal front row. Reserve members keep their squares.
export function swapToBack(cells,actors,slot){
 const survivor=actors[slot];
 if(!survivor)return;
 const row=m=>Math.floor(m.cell/5);
 const center=m=>Math.abs(m.cell%5-2);
 const other=actors.filter(m=>row(m)>row(survivor))
   .sort((a,b)=>row(b)-row(a)||center(a)-center(b))[0];
 if(!other)return;
 const grid=cells.slice();
 grid[other.i]=cells[survivor.i];
 grid[survivor.i]=cells[other.i];
 return grid;
}

export function progressText(stall,who,running=false){
 const {round,guard,hp,start,span}=stall;
 const action=guard?'Guard':'gun attacks';
 const member=who==='Protagonist'?'the protagonist':who;
 const total=n=>n.toLocaleString('en-US');
 const delta=hp===start?'stayed at '+total(hp):(hp<start?'fell':'rose')+' from '+total(start)+' to '+total(hp);
 const title=running?'Little progress by round '+round:stall.stopped?
   'You stopped the test. At round '+round+' the fight was unfinished':'Fight unfinished at round '+round;
 let detail='';
 if(guard&&stall.limits?.noMelee)detail+=' No enemy is in melee range.';
 if(guard&&stall.limits?.reflected)detail+=' Every shot would include an enemy that reflects gunfire.';
 if(!guard&&stall.limits?.unlikely)detail+=' The guide estimates less than a 2% chance to hit per bullet.';
 return title+'. With only '+member+' left, the guide chose '+action+
   ' for '+span+' rounds. Total enemy HP '+delta+'.'+detail;
}
