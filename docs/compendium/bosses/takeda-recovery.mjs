// The two ordinary ailments in formation 5. Represent severity and timer
// together as remaining countdowns (two per stage). The PSP gate at
// 0x860CC can reject a replacement even after the resistance roll passes.
export function inflict(p,key){
  if(p.form&&p.form!==65||p.condition||p[key]>4||key==='blind'&&p.terror||key==='terror'&&p.blind>2)return false;
  if(p.form===65)p.form=p.duration=0;
  p[key]=2+2*Math.ceil(p[key]/2);
  p[key==='blind'?'terror':'blind']=0;
  return true;
}

// Only these supplies can be spent in a trial. Skip Muscle Drink, which can
// poison its user, and leave rare full-party recovery items in reserve.
const effects={1:95,2:96,3:97,4:107,5:108,10:101,11:102,16:95,27:237,34:246};
export const supplies=Object.keys(effects).map(Number);
export const partyWide=id=>id>=98&&id<=100||id===102;

// Reserve a cure for a severely blinded attacker or several affected allies.
// Prefer a spare support turn to spending the victim's own attack.
export function supportOrders(casters,orders,reserves,items,db){
  const assign=(actor,order)=>{
    if(order.item)reserves[order.item]--;
    orders.set(actor,order);
  };
  if(db)for(const target of casters){
    const id=target.condition===13||target.condition===16?target.condition+90:0;
    if(!id)continue;
    const healer=casters.find(p=>!orders.has(p)&&p.sp>=p.cost&&p.skills.includes(id));
    if(healer)assign(healer,{id,target});
  }
  const blind=casters.filter(p=>p.blind).sort((a,b)=>b.blind-a.blind);
  if(blind.length>1||blind[0]?.blind>2){
    for(const a of casters){
      if(orders.has(a))continue;
      const options=blind.length>1?[102,101]:[101,102];
      const id=a.sp>=a.cost&&options.find(s=>a.skills.includes(s));
      const item=!id&&items&&options.map(s=>s-91).find(i=>reserves[i]);
      if(!id&&!item)continue;
      assign(a,{id,item,target:blind[0]});
      break;
    }
  }
  if(!items)return;
  for(const p of casters.slice().reverse()){
    if(p.sp>=p.cost||p.maxSP<p.cost||(!p.group&&!p.finish&&!p.skills.some(id=>id>=95&&id<=100||db?.strikes[id]||db?.breaths[id])))continue;
    if([...orders.values()].some(o=>o.item===27&&o.target===p))continue;
    const item=reserves[34]&&(p.maxSP>>4)>0&&p.sp+(p.maxSP>>4)>=p.cost?34:reserves[27]?27:0;
    if(!item)continue;
    const a=casters.find(x=>!orders.has(x));
    if(a)assign(a,{item,target:p});
  }
}

// A regular revival asks for a square when orders are entered, before
// initiative. A party of at most five always has a free row in this column.
export function revivalCells(team,orders){
  const occupied=new Set(team.filter(x=>x.hp||x.form===66).map(x=>x.cell));
  for(const p of team){
    const order=orders.get(p);
    if(!order?.revive)continue;
    let cell=order.target.cell;
    for(let i=0;i<4&&occupied.has(cell);i++)cell=(cell+5)%25;
    order.cell=cell;
    occupied.add(cell);
  }
}

export function recover(a,order,team,rand,events){
  const {item,id,target}=order;
  const action=item?effects[item]:id;
  const revive=action===107||action===108;
  // The chosen target receives the first roll, followed by party order.
  const targets=partyWide(action)?[target,...team.filter(p=>p!==target)]:[target];
  for(const x of targets){
    const result={target:x.slot};
    const hp=x.hp,sp=x.sp;
    if(revive===!!hp||revive&&rand(32)===0){
      events?.push({...result,miss:true});
      continue;
    }
    if(revive){
      if(order.cell===undefined)revivalCells(team,new Map([[a,order]]));
      result.cell=x.cell=order.cell;
      x.condition=0;
      x.hp=action===107?Math.max(1,x.max>>2):x.max;
    }else if(action>=103&&action<=106){
      if(x.condition!==action-90)continue;
      x.condition=0;
      result.relief='cleared '+['Poison','Paralyze','Stone','Sick'][action-103];
    }else if(action===101||action===102){
      const key=x.blind?'blind':'terror';
      if(!x[key])continue;
      x[key]=action===101?0:Math.max(0,x[key]-2);
      result.relief=(x[key]?'eased ':'cleared ')+(key==='blind'?'Blind':'Terror');
    }else if(action===246){
      x.sp=Math.min(x.maxSP,sp+(x.maxSP>>4));
    }else if(action===237){
      x.hp=Math.min(x.max,hp+(x.max>>3)+rand(8));
      x.sp=Math.min(x.maxSP,sp+(x.level>>2)+2*rand(8));
    }else{
      x.hp=action===97||action===100?x.max:Math.min(x.max,hp+(a.ma+rand(16))*(action===96||action===99?2:1));
    }
    if(action===237||action===246)result.sp=x.sp-sp;
    if(!result.relief)result.heal=x.hp-hp;
    events?.push(result);
  }
}
