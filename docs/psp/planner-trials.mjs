// The displayed battle can be a winner selected by Suggested. Never include it
// in the sample or let Suggested search again when a new roll loses.
export const sampleSize=200;
// Sample elapsed time within the mixer buffer, not a uniform choice of
// wait lengths. The four waits occupy very different parts of the buffer.
export const samplePhase=()=>crypto.getRandomValues(new Uint32Array(1))[0]/0x100000000;
// The per-round controller and timing sample have the same bound.
// Against Throne and the Angels the last fighter can survive 245 rounds.
// Uninterrupted Auto needs only one confirmation and no per-turn orders.
// Some gun-only fights continue past 300 rounds before the last enemy leaves.
export const roundLimit=300;
// Sloth can still fall on turn 567, within the existing time and CPU limits.
export const focusRoundLimit=650;
export const autoRoundLimit=400;

export function confirmationWaits(eachRound,waits){
 if(eachRound||!waits)return waits;
 return [0,waits[1]??0];
}

// The only confirmed timing-sensitive draw checks the clock modulo four.
// One offset per confirmation shifts every effect after it together.
// Auto usually needs just the opening confirmation. A second wave
// can ask again at any round, including after the manual round limit.
// Index 0 is reserved for the scripted opener.
export function trialWaits(eachRound,random=crypto,limit=roundLimit){
 const waits=new Uint8Array((eachRound?limit:1)+1);
 random.getRandomValues(waits.subarray(1));
 for(let i=1;i<waits.length;i++)waits[i]&=3;
 return waits;
}

export function outcome(result){
 if(result?.outcome==='retreat')return 'retreat';
 if(result?.outcome==='won'||result?.won===true)return 'won';
 if(result?.outcome==='lost'||result?.won===false)return 'lost';
 return 'incomplete';
}

export function winRate({won,lost,retreat}){
 const finished=won+lost+retreat;
 return finished?Math.round(1000*won/finished)/10:null;
}

export async function testRolls({trials,save,plan,fight,timing,animation,statPriority,firstTurn,reserve},run,send){
 if(!Number.isInteger(trials)||trials<1||trials>sampleSize||!plan)return send({error:'party'});
 for(let i=0;i<trials;i++){
   const {result,error}=await run({save,plan,fight,timing,animation,statPriority,
     ...(firstTurn!=null?{firstTurn}:{}),...(reserve?{reserve}:{}),another:true,suggest:false,varyTiming:true});
   // A bad setup or missing files affect every roll. A move the simulator
   // cannot finish may be specific to this one battle.
   if(error&&error!=='limit'&&error!=='coverage')return send({error});
   send({trial:outcome(result)});
 }
}
