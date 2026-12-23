// The worker and the demon page use the same search unit. All words have to
// occur in one exchange, including the choices and what each choice does.
// Keep this factory self-contained for the bundled search worker.
export function contactSearch(book,id){
  const demon=book.demons[id];
  const fill=text=>text.replaceAll('[demon]',demon.name).replaceAll('[order]',demon.order);
  const fold=text=>text.normalize('NFKD').toLowerCase().replace(/\p{M}|['‘’]/gu,'')
    .replace(/[^a-z0-9]+/g,' ').trim();
  const name=fold(demon.name);
  const moods=['Eager','Angry','Scared','Happy'];
  const requests=['Yen','Life Stone','Gem','HP'];
  const outcome=([g,n],gem=false)=>g===null?'No mood change':moods[g]+(gem&&n?' +75 / +50':' +'+n);
  const rows=[];
  function add(group,key,text,context='',choices='',answers=[]){
    const prompt=fill(text);
    const parts=group==='opening'?[prompt,context,fill(choices)]:[prompt,fill(choices),context];
    const snippet=parts.filter(Boolean).join(' · ');
    const spoken=[prompt,...answers].map(line=>fold(line)||line.normalize('NFKD'));
    // Kokkuri spells out individual letters. Accept ordinary words too.
    let match=fold(snippet);
    if(group==='opening'&&/\b[A-Z]-[A-Z]-[A-Z]/.test(prompt))match+=' '+fold(prompt.replaceAll('-',''));
    rows.push({group,key,prompt,snippet,match,spoken});
  }
  for(const group of ['opening','contact']){
    for(const key of demon[group]){
      const q=book.lines[key],start=book.starts[q.start];
      const context=start
        ?start.moon+' · Boosts '+start.moods.map(g=>moods[g]).join(' and ')
        :book.actions[q.source[0]]+' · '+moods[q.source[1]]+(q.conditional?' · Repeated reaction only':'');
      const answers=q.answers||[];
      const choices=q.request?'Then a request':answers.map(([label,g,n,request])=>
        label+' '+outcome([g,n])+(request?' · Then a request':'')).join(' · ');
      add(group,key,q.text,context,choices,answers.map(a=>fill(a[0])));
    }
  }
  demon.requests.forEach((key,i)=>{
    const r=book.requests[key];
    const values=list=>[...new Set(list.map(o=>outcome(o,i===2)))].join(' or ');
    add('requests',key,r.text,requests[i]+(i===2?' '+book.gems.join(' '):''),
      'Give '+values([r.give])+' · Refuse '+values(r.refuse)+(r.short?' · Can’t pay '+values(r.short):''));
  });
  for(const key of demon.leads)add('leads',key,book.leads[key]);

  function find(value){
    const original=fold(value);
    // A few of the actual replies consist entirely of dots.
    if(!original){
      const dots=value.trim().normalize('NFKD');
      return {hits:/^\.{3,}$/.test(dots)?rows.filter(row=>row.spoken.includes(dots)):[],exact:true};
    }
    if(value.includes('%'))return {hits:[]};
    let query=original;
    // A name can qualify a quote even when the demon doesn't say its name.
    if(query.startsWith(name+' '))query=query.slice(name.length+1);
    else if(query.endsWith(' '+name))query=query.slice(0,-name.length-1);
    const qualified=query!==original;
    const scope=[['during contact','contact'],['when '+name+' speaks first','opening'],['requests','requests']]
      .find(([prefix])=>query.startsWith(prefix+' '));
    if(scope)query=query.slice(scope[0].length+1);
    const terms=query.split(' ');
    // With an explicit boost or moon filter, reply effects must not
    // substitute for a starting mood. A verbatim line still finds itself.
    const boosts=terms.includes('boosts')||terms.includes('moon')
      ?moods.flatMap((m,g)=>terms.includes(m.toLowerCase())?[g]:[]):[];
    const exact=[],phrase=[],partial=[];
    for(const row of rows){
      if(scope&&scope[1]!==row.group&&!(scope[1]==='requests'&&row.group==='leads'))continue;
      if(!terms.every(term=>row.match.includes(term)))continue;
      if(row.spoken.includes(query))exact.push(row);
      else if(row.spoken.some(line=>line.includes(query)))phrase.push(row);
      else if(row.group==='opening'&&boosts.length&&
        !boosts.every(g=>book.starts[book.lines[row.key].start].moods.includes(g)))continue;
      else partial.push(row);
    }
    const hits=exact.concat(phrase,partial);
    return {hits,qualified:qualified||!!scope,exact:!!exact.length,phrase:!!phrase.length};
  }
  return {find,fill,rows};
}
