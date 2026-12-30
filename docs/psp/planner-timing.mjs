// The effect runs once per frame and requests a random draw when the
// global counter is a multiple of four. Count the multiples in [start,end).
function draws({start,frames},delay){
  const first=start+delay;
  return Math.ceil((first+frames)/4)-Math.ceil(first/4);
}
export function sensitive(windows){
  return windows?.some(w=>w.round>0&&w.frames%4!==0)??false;
}
export const openingWaits=()=>[1,2,3].map(delay=>({1:delay}));

// Group effects that share the same order confirmation. A pause shifts
// every effect in that round together, including simultaneous effects.
function effectRounds(windows){
  const groups=new Map();
  for(const window of windows){
    if(!window.round||window.frames%4===0)continue;
    const confirmation=window.confirmation??window.round;
    if(!groups.has(confirmation))groups.set(confirmation,[]);
    groups.get(confirmation).push(window);
  }
  return groups;
}

// Once the first effect has run, the same opening can lead to different
// later effects. Sample one extra pause at a time, keeping earlier orders.
// Distinct alignments can consume the same number of draws, so try only
// the shortest pause for each change within that round.
export function laterWaits(openings){
  const jobs=[];
  for(const {windows,waits} of openings){
    const groups=effectRounds(windows);
    const first=groups.keys().next().value;
    for(const [round,group] of groups){
      // A paired fight can have its only sensitive effect after the
      // second Auto confirmation. Opening delays never test that input.
      if(round===first&&!(group[0].confirmation>1))continue;
      const seen=new Set();
      for(let delay=0;delay<4;delay++){
        const key=group.map(w=>draws(w,delay)).join(',');
        if(seen.has(key))continue;
        seen.add(key);
        if(delay)jobs.push({round,waits:{...waits,[round]:delay}});
      }
    }
  }
  return jobs.sort((a,b)=>a.round-b.round).map(j=>j.waits);
}

// In a long fight a pause can change which effects occur later. Explore
// a second pause on the resulting paths. Count alignment combinations
// only to prioritize tests. These weights are not player probabilities.
export function combinedWaits(samples){
  const visited=new Set(),pending=new Map();
  for(const {windows,waits} of samples){
    let prefix='',weight=1;
    const through=Math.max(1,...Object.keys(waits).map(Number));
    for(const [round,group] of effectRounds(windows)){
      const choices=new Map();
      for(let delay=0;delay<4;delay++){
        const key=prefix+'/'+round+':'+group.map(w=>draws(w,delay)).join(',');
        if(!choices.has(key))choices.set(key,{delay,count:0});
        choices.get(key).count++;
      }
      for(const [key,{delay,count}] of choices){
        if(!delay)visited.add(key);
        else if(through>1&&round>through&&!pending.has(key))
          pending.set(key,{weight:weight*count/4,waits:{...waits,[round]:delay}});
      }
      const [actual,alignment]=choices.entries().next().value;
      prefix=actual;
      weight*=alignment.count/4;
    }
  }
  // Limit the cost on phones. This samples paths, it cannot enumerate
  // every possible sequence of menu pauses in a prolonged battle.
  for(const key of visited)pending.delete(key);
  return [...pending.values()].sort((a,b)=>b.weight-a.weight).slice(0,12).map(v=>v.waits);
}
