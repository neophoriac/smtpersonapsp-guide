import {playerIcon} from './direction-player.mjs';
import {crossingText,townInstruction} from './direction-crossings.mjs';

// One stop per transfer, turn manoeuvre or destination. Keep the planner's
// original points (including forced moves) for framing the active section.
function letter(index){
  let label='';
  do{
    label=String.fromCharCode(65+index%26)+label;
    index=Math.floor(index/26)-1;
  }while(index>=0);
  return label;
}

function turnInstruction({move,facing,offset},area,points){
  if(move==='start')return {text:'Start on the turn tile facing '+facing+'.'};
  const [x,y]=points[offset-1],[u,v]=points[offset];
  const heading=x===u?(y>v?'north':'south'):(x>u?'west':'east');
  const action=move==='left'?'sidestep left ('+heading+') with L':
    move==='back'?'step backward ('+heading+')':'step forward';
  const text='Face '+facing+' and '+action+' onto the tile.';
  return {text,cue:{area,x,y,icon:playerIcon(facing,heading),name:'Face '+facing+' · Move '+heading}};
}

// A door and its room can share a corridor square. Prefer the actual
// threshold on a transfer and the chosen pin for a destination.
function stopPlace(graph,leg,to){
  if(to&&to.startsWith('junction-'))return;
  if(to&&to!=='outside-room-0'&&!to.startsWith('boss-alice-')){
    const door=graph.shared?.[to]?.find(id=>graph.ends[id][1].includes(leg.endNode));
    return door||graph.interiors[to]||to;
  }
  const [u,v]=leg.points.at(-1);
  let candidate;
  for(const [id,,area,type] of graph.places){
    if(area!==leg.area||id==='outside-room-0'||type==='junction')continue;
    const matches=graph.ends[id]?.[1].some(n=>{
      if(leg.endNode!==undefined)return n===leg.endNode;
      const [,x,y]=graph.nodes[n];
      return Math.abs(x-u)<1e-6&&Math.abs(y-v)<1e-6;
    });
    if(!matches)continue;
    if(type==='doorway'||type==='stairs')return id;
    candidate??=id;
  }
  return candidate;
}

// Distinguish adjacent holes on the palace map, including the side trips.
const pitNames={
  'd0f-08-point-9-3':'the northern pit',
  'd0f-08-point-7-12':'the southern pit',
  'd0f-07-point-10-15':'the western pit',
  'd0f-07-point-16-15':'the eastern pit',
  'd0f-06-point-5-7':'the upper pit on the west side',
  'd0f-06-point-5-12':'the lower pit on the west side',
  'd0f-06-point-19-13':'the pit on the far east side',
  'd0f-06-point-13-16':'the southernmost pit',
  'd0f-05-point-6-4':'the northwest pit',
  'd0f-05-point-20-8':'the easternmost pit',
  'd0f-05-point-18-9':'the western pit of the southeast pair',
  'd0f-04-point-7-0':'the western pit along the north wall',
  'd0f-04-point-9-0':'the eastern pit along the north wall',
  'd0f-04-point-14-3':'the northeast pit',
  'd0f-04-point-4-6':'the pit on the west side',
  'd0f-03-point-3-0':'the pit in the northwest corner',
  'd0f-03-point-7-2':'the middle pit on the north side',
  'd0f-03-point-20-1':'the northeast pit',
  'd0f-02-point-9-12':'the southern pit',
  'd0f-02-point-10-3':'the northernmost pit',
  'd0f-02-point-2-7':'the pit on the west side',
  'd0f-01-point-7-2':'the eastern pit of the northern pair',
  'd0f-01-point-5-2':'the western pit of the northern pair',
  'd0f-01-point-2-13':'the southwest pit',
  'd0f-01-point-13-11':'the return pit northeast of the stairs',
  'd0c-04-point-16-18':'the southwest pit',
  'd1c-02-point-10-19':'the western return pit',
  'd1c-02-point-15-20':'the eastern pit',
  'd1c-03-point-19-9':'the pit on the east side',
  'd1c-04-point-13-4':'the pit on the north side',
  'd1f-02-point-0-21':'the pit at the west dead end',
  'd1f-01-point-3-12':'the pit east of the exchange room'
};

const rides={
  'd18-00-room-266-23-25':'Use the north door in Class 1-1 to enter Devil’s Peak.',
  'd19-00-room-266-38-18':'Return through Class 1-1 to Ice Castle 1F.',
  'd18-00-room-778-27-39':'After the courtyard, touch the luminous ball and choose Yes to reach 2F.',
  'd1f-00-room-802-21-43':'Touch the luminous ball and choose Yes to return to 1F.',
  'd1f-02-room-806-39-43':'Talk to Raiho/Reiho in the classroom. Agree to be friends, then accept the ride to 5F.',
  'd21-00-room-809-39-43':'Ask Raiho/Reiho in the classroom for a ride back to 4F.',
  'd21-03-room-456-27-7':'Enter the Stage to reach 9F. On later visits, ask the masked man for a ride.'
};

function roomInstruction(id,enter,exit){
  if(id==='d1c-02-room-337-18-20'){
    const door={north:'left',south:'right',west:'center'}[exit];
    return 'Enter the Torture Chamber from the '+enter+'. Take the '+door+' exit to the '+exit+'.';
  }
  if(id==='d1a-02-room-290-4-8'&&exit==='north')
    return 'Enter the northwest room from the east. The bottom doorway leads north.';
  if(id==='d1d-00-room-352-18-26'&&enter==='south')
    return 'Use the right candle to keep the protagonist’s Persona. Answer Yes at the candle and the east door.';
  if(id==='d1d-05-room-354-10-12'&&enter==='south')
    return 'Enter the chest room from the south and leave on the right. You can skip both chests.';
  if((id==='d1c-04-room-852-27-24'||id==='d1c-05-room-853-15-14')&&enter==='east'){
    const limit=id.startsWith('d1c-04')?'21 minutes':'61 minutes';
    return 'To continue west, choose Yes at the north door after '+limit+'. Any earlier and you face Nemesis.';
  }
  const room=id.startsWith('d0f-')?'Art Gallery':id.startsWith('d09-')?'Warehouse':
    id.startsWith('d0b-')?'Art Room':id.startsWith('d14-')?'treasure room':
    id==='d1a-02-room-289-20-24'?'south room':'room';
  return 'Enter the '+room+' through the '+enter+' door. Leave through the '+exit+' door.';
}

function transferInstruction(graph,leg,next,name){
  if(!next)return;
  const entry=graph.transfers?.[leg.endNode]?.find(t=>t.stop===leg.stop&&t.landings.includes(next.startNode));
  if(!entry)return;
  const target=graph.areas[next.area][0];
  if(entry.type==='room'){
    const exit=graph.transfers[next.startNode].find(t=>t.stop===entry.stop).side;
    return roomInstruction(entry.stop,entry.side,exit);
  }
  if(entry.type==='gate'){
    const room=name==='Class 2-1'?name:'the '+name;
    return 'Use the north door in '+room+' to enter '+target+'. Choosing Yes starts the timer.';
  }
  if(entry.stop==='d22-00-room-812-25-7')return 'Ask the masked man to take you back to '+target+'.';
  if(entry.type==='ride')return rides[entry.stop];
  if(entry.type==='pit'){
    if(entry.stop==='d14-04-point-11-15')return 'Pull the west lever on 5F, then drop through the central pit to 4F.';
    if(entry.stop==='d14-03-point-11-19')return 'After the 6F battle, drop through the pit at the south end to reach 3F.';
    const pit=pitNames[entry.stop]||'the highlighted pit';
    const floor=target.match(/Maze \d+|B\d+|\d+F/)?.[0]||target;
    return 'Drop through '+pit+' to reach '+floor+'.';
  }
}

function stairsLabel(destination){
  return 'Stairs to '+destination.replace(/^St\. Hermelin · (?=Maze )/,'');
}

// On north-up plans, describe where the stairs are, not every bend on
// the way there. A short loop around a divider leads to the next flight.
function stairInstruction(graph,placeId,points,target){
  const type=graph.places.find(p=>p[0]===placeId)?.[3];
  if(type!=='stairs-up'&&type!=='stairs-down')return 'Take the stairs to '+target+'.';
  const direction=type==='stairs-up'?'up':'down';
  const floor=target.match(/\b(?:Maze \d+|B\d+|\d+F)\b/)?.[0]||target;
  const action=direction+' to '+floor;
  if(points.length===1)return 'Take these stairs back '+action+'.';
  const [x,y]=points.at(-1);
  if(points.length<=4)return 'Take the stairs '+action+'.';
  if(points.length<=11){
    // The corridor can start in the opposite direction from the stairs.
    const [startX,startY]=points[0];
    const bearing=(y<startY?'north':y>startY?'south':'')+(x<startX?'west':x>startX?'east':'');
    if(bearing)return 'The stairs '+action+' are '+bearing+' of here.';
  }
  const side=(y<1/3?'north':y>2/3?'south':'')+(x<1/3?'west':x>2/3?'east':'');
  return 'Take the '+(side||'central')+' stairs '+action+'.';
}

// A returning player leaves the room, even if the last objective was
// someone inside it. After a transfer, name the floor they came from.
function stepOrigin(graph,previous,area,startName){
  if(!previous)return startName;
  if(previous.pin)return previous.title.split(' · ')[0];
  if(previous.fit.at(-1).area!==area){
    if(previous.pinLabel?.startsWith('Stairs to '))
      return previous.floor.match(/\b(?:B\d+|\d+F)\b/)?.[0]||previous.floor;
    return previous.floor;
  }
  return graph.places.find(p=>p[0]===previous.placeId)?.[1]||previous.title;
}

export function directionSteps(graph,walk,destination,actions,startName){
  const steps=[];
  // Match authored stops by pin, independent of extra turns and transfers.
  // A return visit can have a different task at the same pin.
  const stopVisits=new Map();
  function objective(id){
    const action=actions?.[id];
    // Both manually planned walks and multi-stop chapters end at the same
    // approach square, one step short of the first switch.
    if(!action&&id==='d14-05-point-10-14')return 'Start just east of the middle row. Light a plus sign and exit north.';
    if(!action&&id==='d21-03-point-11-10')return 'Start just south of the middle column. Light a diamond around the blocked center and exit north.';
    if(!Array.isArray(action))return action;
    const visit=stopVisits.get(id)||0;
    stopVisits.set(id,visit+1);
    return action[visit];
  }
  let tile=0;
  for(const [legIndex,leg] of walk.legs.entries()){
    const {area,points}=leg;
    const floor=graph.areas[area][0];
    let start=0;
    function add(end,title,instruction,extra={}){
      const fit=points.slice(start,end+1).map(([x,y])=>({area,x,y}));
      if(legIndex===0&&start===0&&leg.exit){
        const {room,side}=leg.exit;
        const door=room==='d1c-02-room-337-18-20'?{north:'left',south:'right',west:'center'}[side]+' exit ('+side+')':side+' door';
        instruction={...instruction,text:'Leave by the '+door+'. '+instruction.text};
      }
      const step={letter:letter(steps.length),legIndex,floor,title,fit,...instruction,...extra};
      if(startName&&fit.length>1)step.originLabel='From '+stepOrigin(graph,steps.at(-1),area,startName);
      // Some goals, including the locked classroom, stop outside the room.
      // Label the approach dot without moving it onto the room's interior pin.
      if(!step.placeId&&!step.pinLabel)step.pinLabel=title;
      steps.push(step);
    }
    const turns=leg.turns||[];
    for(let i=0;i<turns.length;){
      const first=turns[i];
      let end=i+1;
      while(end<turns.length&&turns[end].pin===first.pin&&turns[end].offset===turns[end-1].offset+2)end++;
      tile++;
      for(let j=i;j<end;j++){
        const turn=turns[j],entry=j-i+1,visits=end-i;
        const title='Turn tile '+tile+(visits>1?' · '+entry+' of '+visits:'');
        add(turn.offset,title,turnInstruction(turn,area,points),{pin:turn.pin,placeId:turn.pin,visits,entry});
        start=turn.offset;
      }
      i=end;
    }
    const next=walk.legs[legIndex+1];
    if(leg.stop){
      const [,name,,type]=graph.places.find(p=>p[0]===leg.stop);
      const transfer=next&&next.area!==area&&graph.areas[next.area][0];
      let text=(points.length===1?'Arrive at ':'Follow the path to ')+name+'.';
      // The entrance pins on both visits are named "Lost Forest" even when leaving it.
      if(leg.stop==='d11-00-room-117-22-2'||leg.stop==='d11-01-room-160-22-2'){
        text='Head for the north exit of the Lost Forest.';
      }
      if(transfer&&type.startsWith('stairs'))text='Take the stairs to '+transfer+'.';
      if(transfer&&type==='elevator')text='Ride the elevator to '+transfer+'.';
      const instruction=transferInstruction(graph,leg,next,name)||crossingText(leg,next);
      add(points.length-1,transfer||instruction?floor:name,{text:objective(leg.stop)||instruction||text,placeId:stopPlace(graph,leg,leg.stop),
        ...(transfer&&leg.stop==='d0e-00-exit-28-10'&&{pinLabel:'East exit'}),
        ...(transfer&&type.startsWith('stairs')&&{pinLabel:stairsLabel(transfer)})});
      continue;
    }
    const target=next?graph.areas[next.area][0]:destination;
    const stairs=next&&graph.stairs[leg.endNode];
    const placeId=stopPlace(graph,leg,!next&&walk.to);
    let text=stairs?'Take the stairs to '+target+'.':next?'Continue to '+target+'.':points.length===1?'Arrive at '+target+'.':'Follow the path to '+target+'.';
    if(stairs&&actions)text=stairInstruction(graph,placeId,points.slice(start),target);
    else if(next)text=crossingText(leg,next)||townInstruction(graph,leg,next,placeId,walk.to)||text;
    else if(walk.to?.startsWith('boss-alice-'))text='Walk around '+floor+' for a chance to meet Alice. She appears at random.';
    else if(walk.to==='boss-134')text='Enter the chamber at the south end of 5F to face Saurva.';
    else if(walk.to==='boss-213')text='Walk north through the center door to enter Pandora’s Nest.';
    else if(walk.to==='boss-458')text='Enter the 11F passage when you’re ready for the final battle.';
    else if(walk.to==='room-9'||graph.interiors[walk.to]==='room-9')
      text='Talk to the male teacher first, then enter the empty classroom on 2F.';
    else if(walk.to==='reward-201-12-6')text='Go north through the B9 door to receive the Blue Compact.';
    else if(['room-536','d24-03-room-40-46-29','reward-40-7-5'].includes(walk.to))
      text='Enter the Gym and go through to Gym Storage.';
    if(!next)text=objective(walk.to)||text;
    const pinLabel=stairs?stairsLabel(target):!placeId&&next?'To '+target:
      !next&&walk.to?.startsWith('junction-')?destination:undefined;
    add(points.length-1,walk.legs.length===1?destination:floor,{text,placeId,...(pinLabel&&{pinLabel})});
  }
  return steps;
}

// A variant can skip a stop, or visit one on another floor. Match the same
// turn or exit on this visit before falling back to the nearest common floor.
export function correspondingStep(previous,steps){
  if(!previous)return 0;
  const area=previous.fit[0].area;
  const sameStop=s=>s.placeId===previous.placeId&&s.pin===previous.pin&&s.fit[0].area===area;
  const sameVisit=s=>sameStop(s)&&s.legIndex===previous.legIndex;
  for(const matches of [s=>sameVisit(s)&&s.entry===previous.entry,sameVisit,sameStop,s=>s.fit[0].area===area]){
    const index=steps.findIndex(matches);
    if(index>=0)return index;
  }
  return 0;
}
