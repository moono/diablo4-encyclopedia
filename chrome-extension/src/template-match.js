// Matches a complete rendered client sentence, never just a sequence of numbers.
// Templates and Korean strings come from one locally verified game build.
(() => {
  const display = globalThis.D4LexiconTooltip;
  const key = s => s.replace(/[{}\s]/g, '');
  const normal = s => s.normalize('NFKC').replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"')
    .replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  const markup = s => s.replace(/\{\/?c(?:_[a-z0-9_]+)?\}|\{\/?[biu]\}/gi, '')
    .replace(/\{icon:bullet[^}]*\}/gi, '• ').replace(/\{icon:arrow[^}]*\}/gi, ' → ');
  const tokenPattern = /\[[^\[\]]+\]|\{[^{}]+\}|\|1[^;]*;[^;]*;/g;
  const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
  const atom = '[+\\-−]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?';
  const range = `${atom}(?:\\s*(?:[-–—~]|to)\\s*${atom})?`;
  const numerical = `(?:${range}|\\[${range}\\])(?:\\s*[kKmMbB만억])?(?:\\s*%)?(?:\\s*\\[(?:[+x×]|${atom}\\s*%)\\])?`
    // Equipped items append their possible roll range after the current value.
    + `(?:\\s+\\[${range}\\]\\s*%?)?`;
  function paths(raw) {
    function expand(blocks, initial = [{ text: '', branches: {} }]) {
      let states = initial;
      for (const b of blocks) {
        if (b.kind === 'text') { states = states.map(s => ({ ...s, text: s.text + b.text })); continue; }
        const next = [];
        for (const s of states) for (const yes of [true, false]) {
          if (Object.hasOwn(s.branches, b.condition) && s.branches[b.condition] !== yes) continue;
          next.push(...expand(yes ? b.yes : b.no, [{ text: s.text, branches: { ...s.branches, [b.condition]: yes } }]));
        }
        if (next.length > 32) throw new Error('Too many display variants');
        states = next;
      }
      return states;
    }
    return expand(display.parseDescription(raw));
  }
  function choose(raw, branches) {
    function walk(blocks) {
      return blocks.map(b => {
        if (b.kind === 'text') return b.text;
        if (!Object.hasOwn(branches,b.condition)) throw new Error('Unmapped condition');
        return walk(branches[b.condition] ? b.yes : b.no);
      }).join('');
    }
    return walk(display.parseDescription(raw));
  }
  function compile(path) {
    const source = normal(markup(path.text));
    const slots = [], literals = []; let cursor = 0, pattern = '';
    for (const m of source.matchAll(tokenPattern)) {
      if (m[0].startsWith('|1')) return null;
      const literal = source.slice(cursor,m.index); literals.push(literal); pattern += escaped(literal);
      const [expression, format = ''] = m[0].startsWith('[') ? m[0].slice(1,-1).split('|') : [m[0].slice(1,-1),''];
      // Adjacent dynamic fields have no reliable boundary.
      if (slots.length && !literal.trim()) return null;
      if (slots.length >= 20) return null;
      slots.push({ key: key(expression), format }); pattern += `(${numerical})`; cursor = m.index + m[0].length;
    }
    const tail = source.slice(cursor); literals.push(tail); pattern += escaped(tail);
    const words = literals.join(' ').toLowerCase().match(/[a-z]{3,}/g) ?? [];
    if (slots.length && words.join('').length < 8) return null;
    if (!source || source.length > 6000) return null;
    return { regex: new RegExp(`^${pattern}$`, 'i'), slots, source, branches: path.branches,
      anchor: words.sort((a,b) => b.length-a.length)[0] ?? '', static: !slots.length };
  }
  function attempt(compiled, target, text) {
    const match = compiled.regex.exec(normal(text)); if (!match) return null;
    const values = Object.create(null);
    for (let i=0;i<compiled.slots.length;i++) {
      const slot = compiled.slots[i], value = match[i+1];
      if (slot.format.includes('%') !== value.includes('%') && !slot.key.startsWith('payload:')) return null;
      const prior = values[slot.key]; if (prior && prior.text !== value) return null;
      values[slot.key] = { text: value, unit: slot.format.includes('%') ? 'percent' : slot.key.startsWith('payload:') ? 'damage' : 'number',
        format: slot.format, label: slot.key, evidence: 'current-build-bilingual-template', source: 'maxroll-tooltip' };
    }
    let raw; try { raw = choose(target,compiled.branches); } catch { return null; }
    // Literal numerical disagreements between locales are review cases, not translations.
    const constants = s => (markup(s).replace(tokenPattern,'').match(/\d+(?:\.\d+)?/g) ?? []).sort().join('|');
    if (constants(compiled.source) !== constants(raw)) return null;
    const tokens = display.formatInline(raw,{values});
    if (tokens.some(t => t.missing)) return null;
    const conditions = Object.fromEntries(Object.entries(compiled.branches).map(([condition, yes]) => [condition,
      { visibility: yes ? 'shown' : 'not-shown', label: '웹사이트에 표시된 조건부 효과' }]));
    return { text: tokens.map(t=>t.text).join(''), raw, values, conditions, count: Object.keys(values).length };
  }
  function compilePair(pair) {
    try { return paths(pair.source).map(compile).filter(Boolean).map(compiled => ({ ...compiled, pair })); }
    catch { return []; }
  }
  function matchPair(source, target, text) {
    const matches = compilePair({source,target}).map(c=>attempt(c,target,text)).filter(Boolean);
    return matches.length && new Set(matches.map(m=>m.text)).size===1 ? matches[0] : null;
  }
  function createMatcher(pairs) {
    const exact = new Map(), anchors = new Map(), memo = new Map();
    for (const pair of pairs) {
      if (typeof pair.source !== 'string' || typeof pair.target !== 'string' || pair.source === pair.target) continue;
      for (const c of compilePair(pair)) {
        const map = c.static ? exact : anchors, id = c.static ? normal(c.source).toLowerCase() : c.anchor;
        if (!id) continue;
        if (!map.has(id)) map.set(id,[]); map.get(id).push(c);
      }
    }
    return function translate(text, scope) {
      if (!text || text.length > 6000) return null;
      const memoKey = `${scope?.group ?? ''}:${scope?.id ?? ''}:${text}`;
      if (memo.has(memoKey)) return memo.get(memoKey);
      const normalized = normal(text).toLowerCase(), candidates = [...(exact.get(normalized) ?? [])];
      for (const word of new Set(normalized.match(/[a-z]{3,}/g) ?? [])) candidates.push(...(anchors.get(word) ?? []));
      const matches=[];
      for (const c of candidates) {
        if (scope && c.pair.group !== 42 && (c.pair.group !== scope.group || c.pair.id !== scope.id)) continue;
        const result = attempt(c,c.pair.target,text); if (result) matches.push({ ...result, provenance: { tableId:c.pair.tableId,label:c.pair.label,group:c.pair.group,id:c.pair.id } });
      }
      const result = matches.length && new Set(matches.map(m=>normal(m.text))).size===1 ? matches[0] : null;
      if (memo.size > 1000) memo.clear(); memo.set(memoKey,result); return result;
    };
  }
  globalThis.D4LexiconTemplates = Object.freeze({ matchPair, createMatcher, normal, paths });
})();
