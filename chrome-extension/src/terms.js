// Typed current-build identity matching. Never turn a Maxroll modifier index into ModN.
(() => {
  const categories = { 'd4-skill-mod': 29, 'd4-skill': 29, 'd4-item': 73, 'd4-mythic': 73,
    'd4-affix': 104, 'd4-glyph': 111, 'd4-paragon-node': 106, 'd4-paragon': 106, 'd4-board': 108, 'd4-tag': 42 };
  const indexed = new WeakMap();
  const mercenaryTable = /^Actor_Mercenary_(ShieldBearer|BerserkerCrone|CursedChild|BountyHunter)$/;
  const clean = s => String(s ?? '').replace(/\{\/?c(?:_[a-z0-9_]+)?\}|\{\/?[biu]\}/gi, '').trim();
  const nameKey = s => clean(s).normalize('NFKC').replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').toLowerCase();
  function isSupportedPage(value) {
    try { const u = new URL(value); return u.protocol === 'https:' && ['maxroll.gg', 'www.maxroll.gg'].includes(u.hostname) && !u.port && u.pathname.startsWith('/d4/'); }
    catch { return false; }
  }
  function compareVersions(a, b) {
    const aa = a.split('.').map(Number), bb = b.split('.').map(Number);
    for (let i = 0; i < Math.max(aa.length, bb.length); i++) { const diff = (aa[i] ?? 0) - (bb[i] ?? 0); if (diff) return diff; }
    return 0;
  }
  function makePayload(envelopes) {
    const records = envelopes.map(e => e.record).filter(r => [1, 2].includes(r?.schemaVersion) && r.locale === 'koKR'
      && /^\d+(?:\.\d+){3}$/.test(r.build?.version) && /^[a-f0-9]{32}$/.test(r.build?.buildKey));
    records.sort((a,b) => compareVersions(b.build.version,a.build.version) || (b.extractedAt ?? '').localeCompare(a.extractedAt ?? ''));
    if (!records.length) return { schema: 1, build: null, terms: [], textPairs: [], mercenaryNames: [] };
    const build = records[0].build, seen = new Set(), terms = [], textPairs = [], tables = [];
    const coherent = records.filter(r => r.build.buildKey === build.buildKey).sort((a,b) => b.schemaVersion - a.schemaVersion);
    for (const record of coherent) {
      const entries = record.schemaVersion === 2 ? record.entries : [{ ...record.power, name: record.name,
        descriptionRaw: record.descriptionRaw, strings: record.strings, category: 'Power' }];
      for (const r of entries ?? []) {
        if (!Number.isSafeInteger(r.id) || r.id <= 0 || typeof r.internalName !== 'string' || !r.name || typeof r.descriptionRaw !== 'string') continue;
        const identity = `${r.group}:${r.id}`; if (seen.has(identity)) continue; seen.add(identity);
        terms.push({ ...r, name: clean(r.name), kind: 'base' });
      }
      if (record.schemaVersion === 2 && !tables.length) { tables.push(...record.tables); textPairs.push(...(record.textPairs ?? [])); }
    }
    for (const table of tables.filter(t => t.internalName === 'SkillTags' || t.internalName === 'TooltipTags')) {
      for (const [label, value] of Object.entries(table.strings)) {
        if (!label.endsWith('_TagName')) continue;
        const id = label.slice(0, -8), descriptionLabel = `${id}_Description`;
        terms.push({ group: 42, id, internalName: id, category: 'Keyword', kind: 'keyword', name: clean(value),
          englishName: clean(table.englishStrings[label]), descriptionRaw: table.strings[descriptionLabel] ?? '',
          descriptionEn: table.englishStrings[descriptionLabel] ?? '', strings: {}, stringList: { id: table.id }, nameKey: label });
      }
    }
    // These are StringList name records, not Actor SNOs or page-provided game IDs.
    const mercenaryNames=tables.filter(t=>t.group===42&&Number.isSafeInteger(t.id)&&t.id>0&&mercenaryTable.test(t.internalName)
      &&typeof t.strings?.Name==='string'&&/[가-힣]/u.test(t.strings.Name)&&typeof t.englishStrings?.Name==='string'&&t.englishStrings.Name.trim())
      .map(t=>({group:42,id:t.id,internalName:t.internalName,name:clean(t.strings.Name),englishName:clean(t.englishStrings.Name),stringList:{id:t.id},nameKey:'Name'}));
    return { schema: 1, build: { version: build.version, buildKey: build.buildKey }, terms, textPairs, mercenaryNames };
  }
  function getIndex(terms) {
    if (indexed.has(terms)) return indexed.get(terms);
    const map = new Map(), variants = new Map();
    for (const term of terms) for (const id of new Set([String(term.id), term.internalName])) {
      const key = `${term.group ?? 29}:${id}`;
      map.set(key, map.has(key) ? null : term);
    }
    const result = { map, variants }; indexed.set(terms,result); return result;
  }
  function category(element) { return Object.entries(categories).find(([cls]) => element.classList.contains(cls))?.[1]; }
  function resolve(element, terms) {
    const group = category(element), raw = element.getAttribute('data-d4-id');
    if (group === undefined) return { reason: 'unsupported-category' };
    if (!raw) return { reason: 'missing-id' };
    // Profile items use a planner-local slot, not an Item SNO.
    if (group === 73 && element.hasAttribute('data-d4-profile')) return { reason: 'profile-local-item-id', group, id: raw };
    const suffix = raw.match(/^(.+):(\d+)$/), base = suffix?.[1] ?? raw;
    const index = getIndex(terms), term = index.map.get(`${group}:${base}`);
    if (!term) return { reason: 'id-not-in-current-cache', group, id: base };
    const modifier = element.classList.contains('d4-skill-mod') || element.hasAttribute('data-d4-index') || !!suffix;
    if (!modifier) {
      if (group === 104) {
        const source = element.getAttribute('data-d4-text') ?? '';
        const expected = /^of /i.test(term.englishName ?? '') ? `Aspect ${term.englishName}` : `${term.englishName} Aspect`;
        if (nameKey(source) === nameKey(expected) && term.englishName) {
          const key = `aspect:${term.id}`;
          if (!index.variants.has(key)) index.variants.set(key, { ...term, name: `${term.name}${/'s$/i.test(term.englishName) && !term.name.endsWith('의') ? '의' : ''} 위상`, englishName: expected });
          return { term: index.variants.get(key), evidence: 'typed-id-aspect-name' };
        }
      }
      return { term, evidence: group === 42 ? 'client-table-label' : 'typed-id' };
    }
    if (group !== 29) return { reason: 'unsupported-variant' };
    const source = element.getAttribute('data-d4-text');
    if (!source) return { reason: 'modifier-source-name-missing' };
    const pieces = source.split(': ');
    if (pieces.length > 2 || (pieces.length === 2 && nameKey(pieces[0]) !== nameKey(term.englishName))) return { reason: 'modifier-parent-name-mismatch' };
    const keys = Object.keys(term.englishStrings ?? {}).filter(k => /^Mod\d+_Name$/.test(k)
      && nameKey(term.englishStrings[k]) === nameKey(pieces.at(-1)) && term.strings?.[k]);
    if (keys.length !== 1) return { reason: 'modifier-name-not-unique' };
    const label = keys[0], desc = label.replace('_Name', '_Description'), key = `${term.id}:${label}:${pieces.length}`;
    if (!index.variants.has(key)) index.variants.set(key, { ...term, kind: 'modifier', variantKey: label,
      name: `${pieces.length === 2 ? term.name + ': ' : ''}${clean(term.strings[label])}`,
      shortName: clean(term.strings[label]), englishName: source, shortEnglishName: term.englishStrings[label],
      descriptionRaw: term.strings[desc] ?? '', descriptionEn: term.englishStrings[desc] ?? '', strings: {} });
    return { term: index.variants.get(key), evidence: 'typed-parent-id-and-bilingual-modifier-name' };
  }
  function matchTerm(element, terms) { return resolve(element, terms).term ?? null; }
  function uniqueName(rows, method) {
    if (!rows?.length || new Set(rows.map(r=>r.target)).size !== 1) return null;
    return { text: rows[0].target, count: 0, values: {}, provenance: { method,
      // Dictionary evidence only; the page has not exposed these game IDs.
      records: rows.flatMap(r=>r.evidence ?? [r.term]).map(t=>({group:t.group,id:t.id,tableId:t.stringList?.id})) } };
  }
  function createEquipmentDetailMatcher(terms) {
    const index=getIndex(terms);if(index.equipmentDetails)return index.equipmentDetails;
    const names=new Map();
    for(const term of terms) {
      if(term.group!==73||!term.englishName||!term.name)continue;
      const kind=/^(?:S\d+_)?Rune_(?:Condition|Effect)_/i.test(term.internalName)?'rune'
        :/^(?:Talisman_(?:Seal|Charm)|S\d+_Charm)_/i.test(term.internalName)?'talisman':null;
      if(!kind)continue;
      const key=`${kind}:${nameKey(term.englishName)}`;
      if(!names.has(key))names.set(key,[]);names.get(key).push({target:clean(term.name),term});
    }
    return index.equipmentDetails=(source,kind)=>uniqueName(names.get(`${kind}:${nameKey(source)}`),`exact-${kind}-name`);
  }
  function createMercenaryNameMatcher(records) {
    const names=new Map();
    for(const term of records) {
      if(term.group!==42||!mercenaryTable.test(term.internalName)||term.nameKey!=='Name'||!term.englishName||!term.name)continue;
      const key=nameKey(term.englishName);
      if(!names.has(key))names.set(key,[]);names.get(key).push({target:clean(term.name),term});
    }
    return source=>uniqueName(names.get(nameKey(source)),'exact-mercenary-client-name');
  }
  function createItemNameMatcher(terms) {
    const index = getIndex(terms); if (index.itemNames) return index.itemNames;
    const items = new Map(), aspects = new Map(), shortAspects = new Map(), affixes = [], memo = new Map();
    function add(map, source, target, term) {
      const key = nameKey(source); if (!key || !target) return;
      if (!map.has(key)) map.set(key, []); map.get(key).push({ target, term });
    }
    const unique=uniqueName;
    for (const term of terms) {
      if (!term.englishName || !term.name) continue;
      if (term.group === 73) add(items, term.englishName, clean(term.name), term);
      if (term.group !== 104 || !/^legendary_/i.test(term.internalName)) continue;
      const english = clean(term.englishName), korean = clean(term.name)
        + (/'s$/i.test(english) && !term.name.endsWith('의') ? '의' : '');
      const fullEnglish = /^of /i.test(english) ? `Aspect ${english}` : `${english} Aspect`;
      const fullKorean = `${korean} 위상`;
      add(aspects, fullEnglish, fullKorean, term);
      // Equipment's summary intentionally omits the leading "of (the)".
      add(shortAspects, english.replace(/\(ph\)/gi,'').replace(/^of (?:the )?/i,''), fullKorean, term);
      add(shortAspects, english, fullKorean, term);
      affixes.push({english:nameKey(english),korean,term,suffix:/^of /i.test(english)});
    }
    const matcher = (source, kind = 'tooltip') => {
      const key = nameKey(source), memoKey = `${kind}:${key}`; if (memo.has(memoKey)) return memo.get(memoKey);
      let result;
      if (kind === 'equipment-affix') result = unique(shortAspects.get(key),'equipment-short-affix-name')
        ?? unique(aspects.get(key),'exact-aspect-name');
      else if (kind === 'equipment-item') result = unique(items.get(key),'exact-item-name');
      else if (kind === 'inline-affix') result = unique(aspects.get(key),'exact-aspect-name');
      else {
        result = unique([...(items.get(key) ?? []),...(kind==='inline-item'?[]:aspects.get(key) ?? [])],
          kind==='inline-item'?'exact-item-name':'exact-item-or-aspect-name');
        if (!result) {
          const rows = [];
          for (const affix of affixes) {
            const edge = affix.suffix ? ` ${affix.english}` : `${affix.english} `;
            if (affix.suffix ? !key.endsWith(edge) : !key.startsWith(edge)) continue;
            const base = affix.suffix ? key.slice(0,-edge.length) : key.slice(edge.length);
            for (const item of items.get(base) ?? []) rows.push({ target:`${affix.korean} ${item.target}`,evidence:[affix.term,item.term] });
          }
          result = unique(rows,'composed-affix-and-item-name');
        }
      }
      if (memo.size>1000) memo.clear(); memo.set(memoKey,result ?? null); return result ?? null;
    };
    index.itemNames = matcher; return matcher;
  }
  function readable(raw) { return raw.replace(/\{\/?c(?:_[a-zA-Z0-9_]+)?\}/g, '').replace(/\{icon:bullet,\s*[^}]+\}/g, '•').replace(/\{icon:arrow,\s*[^}]+\}/g, '→'); }
  globalThis.D4LexiconTerms = Object.freeze({ isSupportedPage, compareVersions, makePayload, matchTerm, resolve, readable, category, nameKey, createItemNameMatcher, createEquipmentDetailMatcher, createMercenaryNameMatcher });
})();
