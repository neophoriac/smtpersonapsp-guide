import {node} from '../tracker/tracker-dom.mjs';

export function report({rounds,opening},ui){
  const block=node('div',null,'tk-psp-log');
  const end=rounds.at(-1),summary=node('div',null,'tk-totals');
  ui.names.forEach((name,i)=>{
    const line=node('div',name);
    line.append(node('strong',end.hp[i]+' HP'));
    summary.append(line);
  });
  const log=node('details');
  log.append(node('summary','Orders and HP by round'),node('p','Orders show what the guide chose before each round. A character can lose their turn before acting. HP is shown at the end of the round.','tk-scope'));
  log.append(node('strong','After the opening attack'),node('p',ui.names.map((name,i)=>name+' '+opening[i]+' HP').join(' · ')));
  for(const [index,row] of rounds.entries()){
    const section=node('details');
    section.append(node('summary','Round '+(index+1)+' · Takeda '+row.boss+' HP · '+row.agents+(row.agents===1?' Agent':' Agents')));
    const list=node('dl');
    for(const [i,name] of ui.names.entries()){
      const order=row.moves[i],value=node('dd');
      if(!order)value.append('No order');
      else{
        const [cmd,id,item,target,mask]=order;
        const move=cmd===1?ui.skill(id):cmd===2?ui.item(item):({0:'Weapon',3:'Gun',5:'Guard'})[cmd];
        value.append(move||'Automatic');
        if(cmd!==5&&mask&&!(mask&(mask-1))){
          const label=target<5?ui.names[target]:target===7?'Takeda':'Agent';
          if(label)value.append(' → '+label);
        }
      }
      value.append(node('span',row.hp[i]+' HP'));
      list.append(node('dt',name),value);
    }
    section.append(list);
    log.append(section);
  }
  block.append(summary,log);
  return block;
}
