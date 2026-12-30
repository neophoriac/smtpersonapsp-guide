// Party only previews positions. Use the planner's Fit orders / Fit skills
// calculations without placing reserves or writing back any cells.
import catalog from './planner-data.mjs';
import {activeIndices,canGuide,fromSave,reach} from './planner-party.mjs';
import {targets} from './planner-targets.mjs';
import {suggestFormation} from '../party/formation-planner.mjs';

export const fightCategories={boss:'Bosses',demon:'Demons',unused:'Unused encounters'};
export const fightCategory=fight=>fight.boss?'boss':fight.unused?'unused':'demon';
export function fightPlaces({places=[]},query=''){
  const words=query.toLowerCase().split(/\s+/).filter(Boolean);
  const score=s=>words.filter(w=>s.toLowerCase().includes(w)).length;
  return words.length?[...places].sort((a,b)=>score(b)-score(a)):places;
}
export function fightLabel(fight,query=''){
  if(fight.boss)return fight.title;
  if(fight.unused)return '#'+fight.n+' · Unused · '+fight.title;
  return [fight.title,...fightPlaces(fight,query),'#'+fight.n].join(' · ');
}
export function matchesFight(search,query){
  const normalize=s=>s.toLowerCase().replaceAll('’',"'").replace(/[×x]\s*(?=\d)/g,'×');
  const text=normalize(search);
  return normalize(query).split(/\s+/).every(word=>{
    if(/^[×#]?\d+$/.test(word)){
      const fields=text.split(/\s+/);
      return fields.includes(word)||fields.includes('#'+word)||fields.includes('×'+word);
    }
    return text.includes(word);
  });
}
export const encounters=catalog.rows.filter(canGuide).map(fight=>{
  const {n,title,places=[]}=fight;
  const names=targets(fight).map(([id])=>catalog.foes[id].name);
  const label=fightLabel(fight);
  const category=fightCategory(fight);
  return {fight,label,category,search:[title,...names,...places,'#'+n,fight.unused?fightCategories.unused:''].join(' ').toLowerCase()};
});

export function unavailable(save,fight){
  const has=id=>save.members.some(m=>m.id===id);
  if(!canGuide(fight))return 'The story sets the positions in this scene.';
  if(fight.n===5&&!has(4))return 'Takeda’s opening scene needs Nanjo.';
  if(fight.n===10&&(!has(1)||!has(2)))return 'This version needs both Maki and the protagonist.';
  if(fight.n===14&&save.members.every(m=>m.id===2))return 'Maki sits out this fight.';
  return '';
}

export function matchup(save,fight,skillsFirst){
  if(unavailable(save,fight))return null;
  const plan=fromSave(save);
  const indices=activeIndices(plan,fight.n);
  const members=reach(plan,fight);
  const grid=suggestFormation(members,skillsFirst);
  if(!grid)return null;
  const enemies=targets(fight).map(([id,c])=>({cell:Math.floor(c),name:catalog.foes[id].name}));
  const note=fight.n===10?'Only the protagonist and Maki fight. ':fight.n===14?'Maki sits this one out. ':'';
  return {indices,members,grid,enemies,note};
}
