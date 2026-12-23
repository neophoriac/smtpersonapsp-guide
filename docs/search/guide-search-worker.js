var AtlasSearchHelpers = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // entries/search-helpers.js
  var search_helpers_exports = {};
  __export(search_helpers_exports, {
    atlasBrowseFold: () => atlasBrowseFold,
    compareSearchScores: () => compareSearchScores,
    createSearchDocument: () => createSearchDocument,
    createSearchQuery: () => createSearchQuery,
    foldSearchText: () => foldSearchText,
    rankSearchRecords: () => rankSearchRecords,
    scoreSearchDocument: () => scoreSearchDocument,
    searchMatchOffset: () => searchMatchOffset
  });

  // search-relevance.js
  function atlasBrowseFold(value) {
    return String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’']/g, "");
  }
  function foldSearchText(value) {
    return String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").replace(/[‘’]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();
  }
  var escapePattern = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  var boundary = "[^\\p{L}\\p{N}_]";
  var wordPattern = (term, end = true) => new RegExp(`(^|${boundary})${escapePattern(term)}${end ? `(?=$|${boundary})` : ""}`, "u");
  function createSearchQuery(value) {
    const text = foldSearchText(value);
    const terms = [...new Set(text.split(" ").filter((term) => term.length > 0))];
    return {
      text,
      terms,
      phrase: wordPattern(text),
      tokens: terms.map((term) => ({ term, whole: wordPattern(term), prefix: wordPattern(term, false) }))
    };
  }
  function createSearchDocument(title, text = "") {
    const name = foldSearchText(title), body = foldSearchText(text);
    return { title: name, body, text: name + (body ? " " + body : "") };
  }
  function scoreSearchDocument(document, value) {
    const query = typeof value === "string" ? createSearchQuery(value) : value;
    if (!query.text) return [0, 0, 0, 0, 0, 0];
    if (!query.terms.every((term) => document.text.includes(term))) return null;
    const titleWhole = query.tokens.filter((token) => token.whole.test(document.title)).length;
    const titlePrefix = query.tokens.filter((token) => token.prefix.test(document.title)).length;
    let tier;
    if (document.title === query.text) tier = 0;
    else if (query.terms.length === 1) {
      const token = query.tokens[0];
      tier = titleWhole ? 1 : titlePrefix ? 2 : token.whole.test(document.body) ? 3 : token.prefix.test(document.body) ? 4 : document.title.includes(query.text) ? 5 : 6;
    } else {
      tier = query.phrase.test(document.title) ? 1 : query.phrase.test(document.body) ? 2 : query.tokens.every((token) => token.whole.test(document.text)) ? 3 : query.tokens.every((token) => token.prefix.test(document.text)) ? 4 : 5;
    }
    return [
      tier,
      -titleWhole,
      -titlePrefix,
      query.terms.filter((term) => !document.title.includes(term)).length,
      titlePrefix ? document.title.length : document.body.length,
      document.body.length
    ];
  }
  function compareSearchScores(left, right) {
    for (let index = 0; index < Math.max(left.length, right.length); index++) {
      const difference = (left[index] ?? 0) - (right[index] ?? 0);
      if (difference) return difference;
    }
    return 0;
  }
  function rankSearchRecords(records, value, {
    getDocument = (record) => record.searchDocument ?? createSearchDocument(record.name ?? record.title ?? "", record.search ?? ""),
    compare = () => 0
  } = {}) {
    const query = typeof value === "string" ? createSearchQuery(value) : value;
    if (!query.text) return [...records];
    return records.map((record, index) => ({ record, index, score: scoreSearchDocument(getDocument(record), query) })).filter((entry) => entry.score !== null).sort((a, b) => compareSearchScores(a.score, b.score) || compare(a.record, b.record) || a.index - b.index).map((entry) => entry.record);
  }
  function searchMatchOffset(text, value) {
    const query = typeof value === "string" ? createSearchQuery(value) : value;
    const position = (match) => match ? match.index + match[1].length : void 0;
    const phrase = position(query.phrase.exec(text));
    if (phrase !== void 0) return phrase;
    for (const kind of ["whole", "prefix"]) {
      const offsets2 = query.tokens.map((token) => position(token[kind].exec(text))).filter((at) => at !== void 0);
      if (offsets2.length) return Math.min(...offsets2);
    }
    const offsets = query.terms.map((term) => text.indexOf(term)).filter((at) => at >= 0);
    return offsets.length ? Math.min(...offsets) : 0;
  }
  return __toCommonJS(search_helpers_exports);
})();

const createGuideSearchIndex = (function(){
// Static reference search: the index owns normalized copies and posting lists,
// never guide visibility, progress, DOM nodes or the caller's authored records.
function createGuideSearchIndex(source, relevance) {
  const { createSearchDocument, createSearchQuery, scoreSearchDocument, compareSearchScores, searchMatchOffset } =
    relevance ?? require('../../atlas/search-relevance.js');
  const records = source.map(record => {
    const searchDocument = createSearchDocument(record.title, record.text);
    return { ...record, name: searchDocument.title, search: searchDocument.text, searchDocument };
  });
  const grams = new Map();
  const questIds = new Map();
  const all = records.map((_, index) => index);
  for (const [index, record] of records.entries()) {
    const quest = /^quest-(\d+)$/.exec(record.id);
    if (quest) questIds.set(quest[1], index);
    const unique = new Set();
    for (let at = 0; at <= record.search.length - 3; at++) unique.add(record.search.slice(at, at + 3));
    for (const gram of unique) {
      if (!grams.has(gram)) grams.set(gram, new Set());
      grams.get(gram).add(index);
    }
  }

  function snippet(record, query) {
    const text = String(record.text);
    const normalized = record.searchDocument.body;
    const at = searchMatchOffset(normalized, query);
    // Locate the folded match in the original text without keeping a second
    // per-character index for every record. Whitespace and accents can change
    // normalized length, so its offset cannot directly slice native text.
    let length = 0, originalAt = 0, pendingSpace = false;
    for (const segment of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
      const part = segment[0].normalize('NFKD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase();
      if (/^\s+$/.test(part)) { if (length) pendingSpace = true; continue; }
      if (!part) continue;
      if (pendingSpace) { length++; pendingSpace = false; }
      if (length + part.length > at) { originalAt = segment.index; break; }
      length += part.length;
    }
    const start = Math.max(0, originalAt - 32), end = Math.min(text.length, start + 150);
    return (start ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
  }

  function query(value, limit = 30, offset = 0) {
    const relevanceQuery = createSearchQuery(value);
    const query = relevanceQuery.text;
    if (!query) return { total: 0, items: [] };
    const terms = relevanceQuery.terms;
    const exactQuest = /^#(\d+)$/.exec(query);
    let candidates;
    if (exactQuest) {
      const index = questIds.get(exactQuest[1]);
      candidates = index === undefined ? [] : [index];
    } else {
      const sets = [];
      for (const term of terms) for (let at = 0; at <= term.length - 3; at++) {
        const posting = grams.get(term.slice(at, at + 3));
        if (!posting) return { total: 0, items: [] };
        sets.push(posting);
      }
      sets.sort((a, b) => a.size - b.size);
      candidates = sets.length ? [...sets[0]].filter(index => sets.every(set => set.has(index))) : all;
      candidates = candidates.filter(index => terms.every(term => records[index].search.includes(term)));
    }
    const scores = new Map(candidates.map(index => [index, scoreSearchDocument(records[index].searchDocument, relevanceQuery)]));
    const kindRank = record => ['Guide', 'Weapon checklist', 'Blacksmith recipe'].includes(record.kind) ? 1 : 0;
    candidates.sort((left, right) => compareSearchScores(scores.get(left), scores.get(right))
      || kindRank(records[left]) - kindRank(records[right])
      || records[left].title.localeCompare(records[right].title, 'en', { numeric: true }));
    const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
    return { total: candidates.length, items: candidates.slice(start, start + Math.max(1, Math.min(records.length, limit))).map(index => {
      const record = records[index];
      return { id: record.id, title: record.title, kind: record.kind, href: record.href,
        weaponId: record.weaponId, snippet: snippet(record, relevanceQuery) };
    }) };
  }
  return { query, size: records.length };
}

if (typeof module === 'object' && module.exports) module.exports = { createGuideSearchIndex };

return (function personaIndex(base,contactSearch,fusionTools,recipeText){
  return function createIndex(source,relevance){
    const index=base(source.records,relevance);
    const demons=Object.entries(source.slugs).map(([id,slug])=>({
      slug,name:source.book.demons[id].name,search:contactSearch(source.book,id)
    }));
    const labels={opening:'Speaks first',contact:'During Contact',requests:'Requests',leads:'Requests'};
    const lower=text=>text.toLowerCase().replace(/[‘’]/g,"'");
    const sheets=new Map(source.records.filter(row=>row.demons)
      .map(row=>[row.id,lower(row.demons).split(/\W+/)]));
    const tools=fusionTools(source.recipes);
    const recipes=source.recipes.personas.map(p=>({
      name:p.name,slug:p.slug,totem:p.totem?.name,
      rows:tools.recipes(p).map(row=>{
        const text=recipeText(row,source.recipes);
        return {match:lower(text),snippet:recipeText(row,source.recipes,' · ')};
      })
    }));
    const size=index.size+demons.length+recipes.length;
    function recipeMatches(term){
      const results=[];
      const words=term.split(/\s+/).filter(w=>w!=='+'&&w!=='·');
      if(!words.length)return results;
      for(const {name,slug,totem,rows} of recipes){
        const title=lower(name+' '+(totem||'')).split(' ');
        const terms=words.filter(w=>!title.includes(w));
        if(!terms.length)continue;
        const row=rows.find(r=>terms.every(t=>r.match.includes(t)));
        if(!row)continue;
        results.push({id:'recipe:'+slug,title:name+' › Fusion',kind:'Recipe',
          href:'#personas/'+slug+'/fusion?recipe='+encodeURIComponent(terms.join(' ')),
          snippet:row.snippet+(totem?' · '+totem:'')});
      }
      return results;
    }
    function query(value,limit=30,offset=0){
      const input=value.trim().replace(/^[“"]|[”"]$/g,'').trim();
      if(!input)return {total:0,items:[]};
      const term=lower(input);
      const titles=[],related=[],pages=[],maps=[],exchanges=[],mentions=[],pins=[],phrases=[];
      const phrase=term.replace(/\s*·\s*/g,' ');
      let results=index.query(input,index.size).items;
      if(!results.length){
        const words=input.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.join(' ');
        if(words&&words!==input)results=index.query(words,index.size).items;
      }
      // When looking up a demon, its personality sheet is more useful than
      // dozens of skills and items that happen to list it among their sources.
      const words=term.split(/\s+/);
      for(const item of results){
        const title=lower(item.title);
        const map=item.id.startsWith('pin:');
        if(item.id.startsWith('spoiler:'))item.snippet='Open this entry to see the matching character and description.';
        if(map)(title===term?pins:maps).push(item);
        else if(title===term||title.endsWith(' › '+term)||title.startsWith(term)||
          (item.kind==='Demon'&&title.endsWith(' '+term)))titles.push(item);
        else if(sheets.has(item.id)&&words.every(w=>title.includes(w)||sheets.get(item.id).some(name=>name.startsWith(w)))&&
          words.some(w=>sheets.get(item.id).some(name=>name.startsWith(w))))related.push(item);
        // A table row can read "Angel · Michael" even when someone types
        // "Angel Michael". Keep that hit above a page with the words apart.
        else if(phrase.includes(' ')&&lower(item.snippet).replace(/\s*·\s*/g,' ').includes(phrase))phrases.push(item);
        else pages.push(item);
      }
      const suffix='?find='+encodeURIComponent(input);
      for(const {slug,name,search} of demons){
        const {hits,qualified,exact,phrase}=search.find(input);
        if(!hits.length)continue;
        const {group,snippet}=hits[0];
        const at=snippet.length<=180?0:Math.max(0,lower(snippet).indexOf(term.replace(lower(name)+' ',''))-48);
        const end=at+180;
        const prominent=qualified||exact||(phrase&&term.includes(' '));
        (prominent?exchanges:mentions).push({
          id:'contact:'+slug,title:name+' › '+labels[group],
          kind:hits.length===1?'Contact':'Contact · '+hits.length+' matches',
          href:'#demons/'+slug+'/negotiation'+suffix,
          snippet:(at?'…':'')+snippet.slice(at,end)+(snippet.length>end?'…':'')
        });
      }
      // Prioritize names, quotes and qualified searches. Keep the first few
      // walkthrough hits ahead of map pins with the same room name.
      const all=titles.concat(related,exchanges,phrases,pages.slice(0,7),pins,mentions,pages.slice(7),recipeMatches(term),maps);
      return {total:all.length,items:all.slice(offset,offset+limit)};
    }
    return {size,query};
  };
})(createGuideSearchIndex,function contactSearch(book,id){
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
},function fusionTools(data){
  const F=data.fusion,byId=new Map(data.personas.map(p=>[p.id,p]));
  const gated=new Set(F.roster);
  const arcanaOf=(a,b)=>F.chart[a.raceId-1][b.raceId-1];
  function result(a,b){
    const A=arcanaOf(a,b);
    if(!A)return 0;
    const [first,count]=F.blocks[A-1],target=Math.floor((a.level+b.level)/2)+3;
    let found=0;
    for(let id=first+count-1;id>=first;id--){
      if(gated.has(id))continue;
      found=id;
      if(byId.get(id).level>target)return id;
    }
    return found;
  }
  // The skill a card passes on (0xE4A78): the card demon's type orders the
  // inheritable groups; the first listed skill the demon knows, the Persona
  // lacks and accepts is the one.
  function inherited(p,card){
    const type=F.raceType[card.raceId-1];
    for(const g of F.inherit.byType[type-1]){
      const [start,count]=F.inherit.groups[g];
      for(let k=start;k<start+count;k++){
        const id=F.inherit.list[k];
        if(!card.skills.includes(id)||p.skills.some(s=>s.id===id)||!p.accepts[F.skills[id].category])continue;
        return id;
      }
    }
    return 0;
  }
  const typePair=(a,b)=>F.typePair[4*(F.raceType[a.raceId-1]-1)+F.raceType[b.raceId-1]-1];
  const orderPair=(a,b)=>F.orderPair[8*F.orderClass[a.raceId-1]+F.orderClass[b.raceId-1]];
  // A Persona's recipes, then its gem routes: pairs that make another Persona of its arcana, which a gem moves
  // onto this one. The card's skill is checked against this Persona, the final result (0xE4A78 after the shift).
  function recipes(p){
    const cards=F.cards,out=[];
    const pair=p.totem?.pair,via=new Map(p.gems.map(r=>[r.from,r.names]));
    for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++){
      const a=cards[i],b=cards[j];
      let gems=null;
      if(pair){if(!(pair.includes(a.id)&&pair.includes(b.id)))continue;}
      else if(p.totem){if(arcanaOf(a,b)!==p.arcanaId)continue;}
      else{const id=result(a,b);if(id!==p.id){if(!via.has(id))continue;gems=via.get(id);}}
      out.push({a,b,gems,type:typePair(a,b),order:orderPair(a,b),skills:[inherited(p,a),inherited(p,b)]});
    }
    return out.sort((x,y)=>x.a.level+x.b.level-(y.a.level+y.b.level)||x.a.level-y.a.level||x.a.id-y.a.id||x.b.id-y.b.id);
  }
  // Every plain fusion of one card with each other card, weakest result first.
  function fusions(own){
    const out=[];
    for(const b of F.cards){
      if(b.id===own.id)continue;
      const id=result(own,b);
      if(!id)continue;
      const p=byId.get(id);
      out.push({a:own,b,p,type:typePair(own,b),order:orderPair(own,b),skills:[inherited(p,own),inherited(p,b)]});
    }
    return out.sort((x,y)=>x.p.level-y.p.level||x.b.level-y.b.level||x.b.id-y.b.id);
  }
  return {recipes,fusions,byId};
},function recipeText(row,data,separator=' '){
  const {a,b,type,order,skills,gems}=row;
  const labels=data.copy.page;
  return [a.name,b.name,a.race,b.race,...(gems||[]),labels.typeLabels[type],
    labels.orderLabels[order],...(order?skills.filter(Boolean).map(id=>data.fusion.skills[id].name):[])].join(separator);
});
})();
// The worker owns the index and query CPU work. It has no DOM or save access.
let guideSearchIndex;
self.addEventListener('message', ({ data }) => {
  try {
    if (data.type === 'initialize') {
      guideSearchIndex = createGuideSearchIndex(data.records, AtlasSearchHelpers);
      self.postMessage({ type: 'ready', size: guideSearchIndex.size });
    } else if (data.type === 'query' && guideSearchIndex) {
      self.postMessage({ type: 'result', request: data.request,
        result: guideSearchIndex.query(data.value, data.limit, data.offset) });
    }
  } catch {
    self.postMessage({ type: 'failure', request: data.request });
  }
});
