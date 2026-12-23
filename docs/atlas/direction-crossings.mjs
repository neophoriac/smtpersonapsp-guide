// Use the street end of the actual crossing. Several buildings have more
// than one exit, and a single exit can span two adjacent corridor squares.
function streetDoor(graph,leg,next,placeId){
  const entering=!!graph.variants[leg.endNode];
  if(entering===!!graph.variants[next.startNode])return;
  const building=entering?next.area:leg.area;
  const street=entering?placeId:graph.places.find(([id,,area])=>
    area===next.area&&graph.ends[id]?.[0].includes(next.startNode))?.[0];
  const side=street?.match(/-(north|south|east|west)$/)?.[1];
  if(side){
    if(street.startsWith('subway-')){
      const ward=street.includes('1st')?'1st':'2nd';
      return entering?'Enter the subway at the '+ward+' Ward’s '+side+' entrance.':
        'Take the '+side+' exit to the '+ward+' Ward.';
    }
    const name=building==='d0e-00'?'the Black Market':graph.areas[building][0].split(' · ')[0];
    return entering?'Enter '+name+' through the '+side+' entrance.':
      'Leave '+name+' through the '+side+' exit.';
  }
  if(entering){
    if(street==='mikage-hospital')return 'Enter Mikage Hospital and go to reception on 1F.';
    if(street==='lost-forest')return 'Go back into the Lost Forest through the north entrance.';
  }else{
    if(street==='st-hermelin'||street==='st-hermelin-high')return 'Leave the school through the Entrance Hall on the west side of 1F.';
    if(street==='police-station')return 'Leave the police station through the west door on 1F.';
    if(street==='mana-castle')return 'Leave Mana Castle through the south door on 1F.';
    if(street==='mikage-ruins')return 'Take the southwest exit on B1 back to the 3rd Ward.';
  }
}

const passages={
  'hermelin-gym>hermelin-1f':'Take the north passage back to the main school building.',
  'd24-00>d24-03':'Take the passage in the southeast corner of 1F to the gym wing.',
  'd24-03>d24-00':'Take the north passage back to the main school building.',
  'd0b-00>d0b-01':'Take the passage on the north side of Maze 1 into Maze 2.',
  'd0b-01>d0b-02':'Take the east passage into Maze 3.',
  'd0c-10>d0c-11':'Take the east passage to the other side of B2, toward the stairs to B1.',
  'd0c-11>d0c-10':'Take the west passage to the other side of B2, toward the stairs to B3.',
  'd0d-02>d0d-00':'Go through the west door to the west half of Mikage Subway.',
  'd0d-00>d0d-02':'Go through the south door to the east half of Mikage Subway.',
  'd1e-00>d1d-01':'Leave Tartarus through the north door in the southeast corner to return to Thanatos Tower 2F.'
};

export function crossingText(leg,next){
  if(!next)return;
  const pair=leg.area+'>'+next.area;
  if(passages[pair])return passages[pair];
  if(leg.stop==='black-market-north'&&next.area==='d0e-00')return 'Enter the Black Market through the north door.';
  if(leg.stop==='d0e-00-exit-28-10'&&next.area==='other-4')return 'Walk past Rosa Candida and leave through the east door.';
  if(pair==='d08-04>d09-01')return 'After the battle in the President’s Office, press the desk switch to open the hidden passage.';
  if(pair==='d1a-02>d1b-00')return 'Choose Yes at the stained-glass door to enter the Dream World.';
  if(pair==='d1b-00>d1a-02')return 'Go back through the stained-glass door to Hypnos Tower 3F.';
  if(pair==='d1d-01>d1e-00')return 'Use the door in the south room to enter Tartarus.';
  if(pair==='d0a-05>d17-00')return 'Bring all three compacts to the Library and leave through the north exit.';
}

export function townInstruction(graph,leg,next,placeId,destination){
  const door=streetDoor(graph,leg,next,placeId);
  if(door)return door;
  const road=graph.wardRoads?.[leg.endNode];
  if(!road||!graph.variants[next.startNode]||leg.area===next.area)return;
  const {side,direction}=road;
  const from=id=>graph.ends[id]?.[0].includes(leg.startNode);
  if(from('lost-forest')&&side==='middle')
    return 'Go west at the junction, then south past the Agastya Tree into the 1st Ward.';
  if(next.stop==='himeno-mansion'&&side==='western')
    return 'Take the western road south toward Himeno Mansion.';
  if(from('kaneda-residence')&&side==='eastern'&&destination==='lost-forest')
    return 'Leave Kaneda Residence and take the eastern road north toward the Lost Forest.';
  if(from('mikage-sun-mall-south')&&next.stop==='shop-719-14-6'&&side==='middle')
    return 'Take the middle road south toward Yin & Yan.';
  if(next.stop==='lost-forest'&&side==='eastern'&&graph.wardRoads[leg.startNode]?.direction==='south')
    return 'Follow the eastern road north past both subway entrances into the 3rd Ward.';
  if(next.stop==='lost-forest'&&side==='middle'&&from('mikage-sun-mall-north'))
    return 'Go north past the Doctor’s Office and take the middle road into the 3rd Ward.';
  const ward=graph.areas[next.area][0].split(' · ')[0];
  const same=graph.areas[leg.area][0].split(' · ')[0]===ward;
  return 'Take the '+(side?side+' ':'')+'road '+direction+(same?' through the ':' into the ')+ward+'.';
}
