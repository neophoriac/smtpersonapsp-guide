const directions={
  N:['North',0,-1],S:['South',0,1],W:['West',-1,0],E:['East',1,0]
};

// Frame zero is the untouched board. Store the light mask after each footfall
// so stepping back can undo a repeated visit or an excursion off the board.
export function puzzleWalk({origin,entry,exit,tiles,runs}){
  let x=entry[0]-origin[0],y=entry[1]-origin[1],lights=0;
  const frames=[{x,y,lights}];
  for(const [index,run] of runs.split(' ').entries()){
    const [direction,dx,dy]=directions[run[0]],length=Number(run.slice(1));
    for(let stride=1;stride<=length;stride++){
      x+=dx;y+=dy;
      const inside=x>=0&&x<5&&y>=0&&y<5;
      if(inside){
        const k=y*5+x;
        if(!tiles[k])throw Error('Puzzle path crosses a wall');
        lights^=1<<k;
      }else if(![entry,exit].some(([i,j])=>i===x+origin[0]&&j===y+origin[1])){
        throw Error('Puzzle path leaves the board at the wrong square');
      }
      frames.push({x,y,lights,direction,move:index+1,stride,length});
    }
  }
  if(x+origin[0]!==exit[0]||y+origin[1]!==exit[1])throw Error('Puzzle path misses the exit');
  return frames;
}
