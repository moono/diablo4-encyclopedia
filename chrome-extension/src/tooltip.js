// Display game templates without exposing their control syntax or inventing values.
// The original template stays in the cache and in the separate source disclosure.
(() => {
  function literalValue(expression) {
    // Deliberately accepts only literal arithmetic; never executes game expressions.
    if (expression.length > 512 || !/^[\d.\s()+*/%\-]+$/.test(expression)) return null;
    const tokens = expression.match(/(?:\d+(?:\.\d*)?|\.\d+)|[()+*/%\-]/g) ?? [];
    let index = 0;
    function atom() {
      const token = tokens[index++];
      if (token === '+') return atom();
      if (token === '-') return -atom();
      if (token === '(') { const value = sum(); if (tokens[index++] !== ')') throw new Error('Parenthesis'); return value; }
      if (!token || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) throw new Error('Literal');
      return Number(token);
    }
    function product() {
      let value = atom();
      while (['*', '/', '%'].includes(tokens[index])) {
        const op = tokens[index++], right = atom();
        value = op === '*' ? value * right : op === '/' ? value / right : value % right;
      }
      return value;
    }
    function sum() {
      let value = product();
      while (['+', '-'].includes(tokens[index])) { const op = tokens[index++], right = product(); value = op === '+' ? value + right : value - right; }
      return value;
    }
    try { const value = sum(); return index === tokens.length && Number.isFinite(value) ? value : null; }
    catch { return null; }
  }
  function parseDescription(raw) {
    const parts = String(raw).replace(/\r\n?/g, '\n').split(/(\{if:[^}]+\}|\{else\}|\{\/if\})/);
    let index = 0;
    function walk(nested = false, depth = 0) {
      if (depth > 48) throw new Error('Condition nesting limit');
      const blocks = [];
      while (index < parts.length) {
        const part = parts[index++];
        if (part === '{else}' || part === '{/if}') {
          if (nested) return { blocks, end: part };
          // The installed client includes an unmatched leading /if in this skill.
          continue;
        }
        if (part.startsWith('{if:')) {
          const condition = part.slice(4, -1), yes = walk(true, depth + 1);
          const no = yes.end === '{else}' ? walk(true, depth + 1) : { blocks: [] };
          if (condition === 'ADVANCED_TOOLTIP') blocks.push(...yes.blocks);
          else blocks.push({ kind: 'condition', condition, yes: yes.blocks, no: no.blocks });
        } else if (part) blocks.push({ kind: 'text', text: part });
      }
      return { blocks };
    }
    return walk().blocks;
  }
  function formatInline(raw, options = {}) {
    const tokens = [], tones = [];
    let visible = '';
    function add(text, kind = 'text', metadata = {}) {
      if (!text) return;
      tokens.push({ kind, text, tone: tones.at(-1) ?? '', ...metadata }); visible += text;
    }
    function value(expression, format = '') {
      const source = options.values?.[expression.replace(/[{}\s]/g, '')];
      const expectsPercent = format.includes('%');
      if (source?.source === 'maxroll-tooltip' && typeof source.text === 'string'
        && (expectsPercent ? source.unit === 'percent' : ['number', 'damage'].includes(source.unit))
        && (!format.includes('x') || (typeof source.format === 'string' && [...source.format].sort().join('') === [...format].sort().join('')))) {
        add(source.text, 'value', { missing: false, website: true, explanation: `Maxroll 표시 수치 · ${source.label}` });
        return;
      }
      const number = literalValue(expression), missing = number === null;
      // % is a formatting suffix: the client expression already includes *100.
      const digits = Number(format.match(/\d/)?.[0] ?? 2);
      const formatted = missing ? '미계산' : number.toLocaleString('ko-KR', { maximumFractionDigits: digits });
      const prefix = !missing && number >= 0 && format.includes('+') ? '+' : '';
      const suffix = (format.includes('%') ? '%' : '') + (format.includes('x') ? ' (곱연산)' : '');
      add(prefix + formatted + suffix, 'value', { missing,
        explanation: missing ? '추가 게임 데이터나 캐릭터 정보가 필요한 수치입니다.' : '',
        // Keep a requested sign format explicit even though the sign is not known yet.
        positiveSign: missing && format.includes('+') });
    }
    const pattern = /\[[^\[\]]+\]|\{[^{}]+\}|\|1[^;]*;[^;]*;/g;
    let offset = 0;
    for (const match of raw.matchAll(pattern)) {
      add(raw.slice(offset, match.index)); offset = match.index + match[0].length;
      const token = match[0];
      if (token.startsWith('[')) {
        const [expression, format = ''] = token.slice(1, -1).split('|'); value(expression, format); continue;
      }
      if (token.startsWith('|1')) {
        const [withFinal, withoutFinal] = token.slice(2).split(';');
        const last = visible.trimEnd().at(-1) ?? '', code = last.codePointAt(0);
        let final = code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 : null;
        if (/\d/.test(last)) final = { 0: 21, 1: 8, 2: 0, 3: 16, 4: 0, 5: 0, 6: 1, 7: 8, 8: 8, 9: 0 }[last];
        const rieulException = withFinal === '으로' && withoutFinal === '로' && final === 8;
        add(final && !rieulException ? withFinal : withoutFinal); continue;
      }
      const key = token.slice(1, -1);
      if (/^c(?:_[a-zA-Z0-9_]+)?$/.test(key)) { tones.push(key === 'c_important' ? 'important' : key === 'c_label' ? 'label' : key === 'c_number' || key === 'c_resource' ? 'number' : ''); continue; }
      if (/^\/c(?:_[a-zA-Z0-9_]+)?$/.test(key)) { tones.pop(); continue; }
      if (/^\/?(?:b|i|u)$/.test(key)) continue;
      if (/^icon:bullet\s*,/i.test(key)) { add('• '); continue; }
      if (/^icon:arrow\s*,/i.test(key)) { add(' → '); continue; }
      if (/^icon:/i.test(key)) continue;
      value(key);
    }
    add(raw.slice(offset));
    return tokens;
  }
  function renderDescription(document, raw, options = {}) {
    const root = document.createElement('div'); root.className = 'd4-description';
    let missingCount = 0, unknownConditions = 0, websiteCount = 0;
    const make = (tag, text, className) => {
      const node = document.createElement(tag); if (text !== undefined) node.textContent = text;
      if (className) node.className = className; return node;
    };
    function renderBlocks(blocks, target) {
      for (const block of blocks) {
        if (block.kind === 'condition') {
          const shown = options.conditions?.[block.condition];
          if (shown?.visibility === 'not-shown') continue;
          if (shown?.visibility !== 'shown') unknownConditions++;
          const group = make('section', undefined, 'd4-condition');
          group.append(make('h4', shown?.label ?? '조건 충족 시', 'd4-condition-label'));
          renderBlocks(block.yes, group);
          if (block.no.length) {
            const alternative = make('section', undefined, 'd4-alternative');
            alternative.append(make('h4', '조건을 충족하지 않을 때', 'd4-condition-label'));
            renderBlocks(block.no, alternative); group.append(alternative);
          }
          target.append(group); continue;
        }
        for (const paragraph of block.text.split(/\n\s*\n/)) {
          const tokens = formatInline(paragraph.trim(), options);
          if (!tokens.some(token => token.text.trim())) continue;
          const p = make('p', undefined, 'd4-text');
          for (const token of tokens) {
            const node = make('span', token.text, token.kind === 'value' ? `d4-value${token.missing ? ' d4-missing' : ''}` : token.tone ? `d4-${token.tone}` : '');
            if (token.missing) {
              missingCount++;
              node.title = token.explanation + (token.positiveSign ? ' 양수는 + 부호로 표시됩니다.' : '');
            }
            if (token.website) { websiteCount++; node.title = token.explanation; node.classList.add('d4-website-value'); }
            p.append(node);
          }
          target.append(p);
        }
      }
    }
    try { renderBlocks(parseDescription(raw), root); }
    catch {
      root.replaceChildren(make('p', '설명을 정리하지 못했습니다. 아래 원문에서 확인할 수 있습니다.', 'd4-display-note'));
      return { element: root, missingCount: 0, unknownConditions: 0, failed: true };
    }
    if (missingCount || unknownConditions || websiteCount) {
      const notes = [];
      if (websiteCount) notes.push('수치는 현재 Maxroll 툴팁의 표시값을 사용합니다.');
      if (missingCount) notes.push('‘미계산’은 아직 확인하지 못한 수치입니다.');
      if (unknownConditions) notes.push('조건부 효과의 발동 조건은 아직 확인되지 않았습니다.');
      root.append(make('p', notes.join(' '), 'd4-display-note'));
    }
    return { element: root, missingCount, unknownConditions, websiteCount, failed: false };
  }
  const styles = `.d4-description{font:inherit;color:inherit}.d4-description .d4-text{white-space:pre-line;line-height:1.8;margin:12px 0;overflow-wrap:anywhere}.d4-description .d4-important{color:#e9c890;font-weight:600}.d4-description .d4-label{color:#bcc9d8}.d4-description .d4-number,.d4-description .d4-value{color:#e2c18a}.d4-description .d4-missing{display:inline;padding:1px 5px;border-radius:4px;background:#ffffff0b;color:#aab7c8;font-size:.9em;white-space:nowrap}.d4-description .d4-condition{border-left:2px solid #8d754e;padding:2px 0 2px 13px;margin:16px 0}.d4-description .d4-condition-label{font:600 12px/1.5 system-ui,"Malgun Gothic",sans-serif;color:#d5ba8d;margin:4px 0 8px}.d4-description .d4-alternative{margin-top:14px;padding-top:10px;border-top:1px solid #354150}.d4-description .d4-display-note{font-size:11px;line-height:1.6;color:#91a0b3;margin:14px 0 4px}`;
  globalThis.D4LexiconTooltip = Object.freeze({ literalValue, parseDescription, formatInline, renderDescription, styles });
})();
