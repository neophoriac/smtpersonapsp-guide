// Keep guide URLs independent of menu order and of straight/curly apostrophes.
export const skillKey=name=>name.toLowerCase().replace(/['’]/g,'').replace(/ /g,'-');
export function skillLink(name,esc){
  return '<a class="skill-link" href="#skills/'+skillKey(name)+'">'+esc(name)+'</a>';
}
