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
