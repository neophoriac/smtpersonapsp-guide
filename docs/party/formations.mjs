// The nine rows of each weapon pattern run from the farthest to the
// nearest target. A fixed pattern stays centered even at the edge.
export function weaponReach(pattern,fixed,row,column){
  return Array.from({length:25},(_,i)=>{
    const y=4-row+Math.floor(i/5);
    const x=i%5+(fixed?0:2-column);
    return pattern[y][x]==='1';
  });
}

// Both the weapon checker and the Party tab draw the enemy front row
// at the bottom. Read the row descriptions from nearest to farthest.
export function drawReach(grid,cells,caption=''){
  const rows=[];
  for(const [i,on] of cells.entries()){
    grid.children[i].classList.toggle('reachable',on);
    if(i%5===0)rows.unshift([]);
    if(on)rows[0].push(i%5+1);
  }
  const count=cells.filter(Boolean).length;
  const label=count===0?'Out of range':count+' of 25 squares in reach';
  const detail=count===0||count===25?label:
    'Reachable columns, front to back. '+rows.map((r,i)=>'Row '+(i+1)+', '+(r.join(', ')||'none')).join('. ');
  grid.setAttribute('aria-label',caption?caption+'. '+detail:detail);
  return label;
}

export function setupReach(page,signal){
  const root=page?.querySelector('[data-reach]');
  if(!root)return;
  // The guide uses the URL hash for pages. Keep these jumps within the article.
  page.querySelector('.formation-jumps')?.addEventListener('click',event=>{
    const id=event.target.closest('button')?.getAttribute('aria-controls');
    const heading=id&&page.querySelector('#'+id);
    if(!heading)return;
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'start'});
  },{signal});
  const patterns=JSON.parse(root.dataset.patterns);
  const weapon=root.querySelector('[name=weapon]');
  const row=root.querySelector('[name=row]');
  const column=root.querySelector('[name=column]');
  const link=root.querySelector('[data-gear]');
  const grid=root.querySelector('.formation-grid');
  const output=root.querySelector('output');
  function show(){
    const option=weapon.selectedOptions[0];
    const cells=weaponReach(patterns[option.dataset.range],option.hasAttribute('data-fixed'),+row.value,+column.value);
    link.href=option.dataset.link;
    link.textContent=option.textContent+' details';
    output.textContent=drawReach(grid,cells);
  }
  root.addEventListener('change',show,{signal});
  show();
}
