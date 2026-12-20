// Keep guide URLs independent of menu order and of straight/curly apostrophes.
export const skillKey=name=>name.toLowerCase().replace(/['’]/g,'').replace(/ /g,'-');
// Match the longest spell first. Stones, tablets and Megido Fire are items.
export function skillPattern(names){
  const terms=[...new Set(names)].sort((a,b)=>b.length-a.length).join('|').replaceAll("'", "(?:['’]|&#39;)");
  return new RegExp('\\b(?:'+terms+')\\b(?! (?:Stone|Tablet|Fire)\\b)','g');
}
export function skillLink(name,esc){
  return '<a class="skill-link" href="#skills/'+skillKey(name)+'">'+esc(name)+'</a>';
}

// Inside a transcript or route, explain the skill without leaving the map.
export function skillMention(name){
  const span=document.createElement('span');
  span.className='skill-mention';
  span.tabIndex=0;
  span.dataset.skillTip=skillKey(name);
  span.textContent=name;
  return span;
}
