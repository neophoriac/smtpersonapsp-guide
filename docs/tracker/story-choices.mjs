import {hasBit} from '../saves/save-decode.mjs';

// Only the numbered slot supplies these details. The checkpoint picker and
// manual marks can change what the guide shows as done, never the game's score.
const bonusItems=[
  [0x28,'Victorian Rune'],[0x29,'Judgement Contract'],[0x2a,'Stuffed Deer'],
];
const list=new Intl.ListFormat('en',{type:'conjunction'});

function alayaReward(set){
  // The game advances a separate counter by setting the next consecutive bit.
  // The checklist has a seventh step for the visit to B8.
  let points=0;
  for(let n=0x15b;n<=0x160;n++){
    if(!set(n))continue;
    if(n!==0x15b+points)return null;
    points++;
  }
  // The B8 scene can finish without a payout. The Rosetta Stone flag is
  // common to every actual grant, even if the player has since used it.
  const collected=set(0x6f),closed=set(0x166)||set(0x7b);
  const items=[];
  if(points>=4)items.push('Rosetta Stone');
  if(points>=5)items.push('Pasque Flower');
  if(points===6){
    // The game uses the fourth reward when no invitation was accepted.
    const bonus=bonusItems.find(([flag])=>set(flag))?.[1]??'Babylonian Coffin';
    items.push('Purified Water','Amber Glasses',bonus);
  }
  let detail;
  if(!set(0x22)){
    detail='This score only counts on the SEBEC route.';
  }else if(items.length){
    const label=collected?'Collected on B8':closed?'Missed on B8':'Available on B8';
    detail=label+' · '+list.format(items);
  }else if(closed||set(0x6c)){
    detail='No B8 reward. You needed at least 4 points.';
  }else{
    detail='At 4 points, you earn the Rosetta Stone.';
  }
  return points+'/6 points · '+detail;
}

export function storyChoices(save){
  const set=n=>hasBit(save?.flags,n);
  const snow=set(0x21),sebec=set(0x22);
  if(!save||snow&&sebec)return {};
  const choices={};
  // Event 0 commits the bet before setting the opening checkpoint. This
  // doesn't establish whether the player spoke to Mark at Peace Diner.
  if(set(1))choices.bet=set(0x184)?'You bet on Mark.':'You bet on Brown.';
  if(snow)return choices;
  if(!sebec){
    if(set(0x111)&&!set(0x11)&&!set(5)&&!set(0x14))
      choices.reiji='Reiji is waiting at the Abandoned Factory.';
    // The hospital choice comes before the two routes split.
    if(set(0x16)||set(0x17))choices.alaya=alayaReward(set);
    return choices;
  }
  if(set(0x17f)){
    if(set(0x174))choices.school='You checked the school before meeting Ayase at the factory.';
    else if(set(0x26))choices.school='You first checked the school after meeting Ayase at the factory.';
  }else if(set(0x26)){
    choices.school='You went to the factory without checking the school first.';
  }
  // A retry resets all three answers. Only show a committed set. Two
  // different choices can pass question 2, so never reconstruct the wording.
  const passed=set(0x53),short=set(0x54);
  if(passed&&short)return choices;
  if(passed||short){
    const answers=[0x4e,0x4f,0x50].map(set);
    if(answers.every(Boolean)===passed)choices.quiz={answers,passed};
  }
  if(short)return choices;
  if(set(0x29)&&set(0x182)){
    choices.reply=set(0x154)?'You told Elly “I like the old way.”':'You told Elly “I like the new way.”';
  }else if(set(0x2a)&&set(0x183)){
    choices.reply=set(0x155)?'You told Ayase “Sure, put me down.”':'You told Ayase “Don’t you dare.”';
  }
  choices.alaya=alayaReward(set);
  return choices;
}
