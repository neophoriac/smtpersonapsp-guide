// A floor can have hundreds of tiles. Merge contiguous dark runs before
// projection and reuse the exact same edges on neighbouring rectangles.
function rectangles(rows,[l,t,w,h]){
  const result=[];
  let previous=new Map();
  for(let y=0;y<24;y++){
    const next=new Map();
    for(let x=0;x<24;){
      if(!(rows[y]&(1<<x))){x++;continue;}
      const start=x;
      while(x<24&&(rows[y]&(1<<x)))x++;
      const key=start*25+x;
      let rect=previous.get(key);
      if(!rect){rect=[l+w*start,t+h*y,l+w*x,0];result.push(rect);}
      rect[3]=t+h*(y+1);
      next.set(key,rect);
    }
    previous=next;
  }
  return result;
}

export function percentage({revealed,total}){
  if(!total)return '—';
  if(revealed===total)return '100%';
  if(revealed>0&&100*revealed<total)return '<1%';
  return Math.min(99,Math.round(100*revealed/total))+'%';
}

// Older snapshots have no map data. Never present those as zero progress.
export function coverage(floors,encoded){
  if(typeof encoded!=='string'||encoded.length!==148*96||/[^a-zA-Z0-9+/]/.test(encoded))return null;
  const bits=atob(encoded),worlds={},seen=new Uint32Array(148*24);
  const result={worlds,total:0,revealed:0};
  for(const {world,grid,area,name,projection,rows} of floors){
    const group=worlds[world]??={floors:[],shading:[],total:0,revealed:0};
    const floor={area,name,grid,total:0,revealed:0};
    const hidden=Array(24).fill(0);
    for(let y=0;y<24;y++){
      const row=grid*24+y;
      for(let x=0;x<24;x++){
        const bit=1<<x;
        if(!(rows[y]&bit))continue;
        const on=!!(bits.charCodeAt(row*3+(x>>3))&(0x80>>(x&7)));
        if(!on)hidden[y]|=bit;
        floor.total++;
        if(on)floor.revealed++;
        // All layouts sharing one automap belong to the same world.
        if(seen[row]&bit)continue;
        seen[row]|=bit;
        group.total++;result.total++;
        if(on){group.revealed++;result.revealed++;}
      }
    }
    group.floors.push(floor);
    if(hidden.some(Boolean))group.shading.push({area,rectangles:rectangles(hidden,projection),color:'#100e25',opacity:.68});
  }
  return result;
}
