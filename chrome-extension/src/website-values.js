// Read only the already-rendered, ID-associated native description.
// These values are scoped to one hover; they never enter the local game cache.
(() => {
  const key = expression => expression.replace(/[{}\s]/g, '');
  const atom = '[+\\-−]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?';
  function descriptionText(root) {
    const parts = [];
    function visit(node) {
      if (node.nodeType === 3) { parts.push(node.data); return; }
      if (node.nodeType !== 1) return;
      // The root is hidden by this extension after the first read, but its original
      // children remain the authoritative site output. Ignore other hidden content.
      if (node !== root && (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true'
        || node.style.display === 'none' || node.classList.contains('d4t-alt-info'))) return;
      const css = node !== root ? root.ownerDocument.defaultView?.getComputedStyle?.(node) : null;
      if (css?.display === 'none' || css?.visibility === 'hidden') return;
      if (['SCRIPT', 'STYLE', 'TEMPLATE'].includes(node.tagName)) return;
      if (node.tagName === 'BR') { parts.push('\n'); return; }
      const block = ['P', 'DIV', 'LI', 'UL', 'OL', 'SECTION'].includes(node.tagName);
      if (block) parts.push('\n');
      for (const child of node.childNodes) visit(child);
      if (block) parts.push('\n');
    }
    visit(root);
    return parts.join('').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '')
      .replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n').trim().slice(0, 16000);
  }
  function validValue(value, unit) {
    if (!value || value.length > 90) return false;
    if (unit === 'number') return new RegExp(`^${atom}$`).test(value);
    if (unit === 'percent') return new RegExp(`^${atom}\\s*%(?:\\s*\\[\\+\\])?$`).test(value);
    // Preserve displayed damage ranges, compact magnitudes and coefficient suffixes.
    // Do not parse them as a coefficient and then multiply or round them again.
    return /\d/.test(value) && /^[\d.,+\-−–—~%()[\]×xkKmMbB만억\s]+$/.test(value.replace(/\bto\b/g, ''));
  }
  function uniqueCapture(text, expressions, unit) {
    const results = [];
    for (const expression of expressions) for (const match of text.matchAll(expression)) {
      const value = match[1].trim(); if (validValue(value, unit)) results.push(value);
    }
    const unique = [...new Set(results)]; return unique.length === 1 ? unique[0] : null;
  }
  function collect(root, term) {
    const text = descriptionText(root), values = Object.create(null), conditions = Object.create(null);
    const result = { text, values, conditions, count: 0 };
    const exact = term.descriptionEn && globalThis.D4LexiconTemplates?.matchPair(term.descriptionEn, term.descriptionRaw, text);
    if (exact) return { ...exact, text, translatedText: exact.text };
    if (term.id !== 1690398 || term.internalName !== 'Rogue_DanceOfKnives' || term.kind === 'modifier') return result;
    const comboIndex = text.search(/\bCombo\s+Points\b|연계\s*점수|콤보\s*(?:포인트|점수)/i);
    const base = comboIndex < 0 ? text : text.slice(0, comboIndex);
    function add(expression, value, unit, label, evidence) {
      if (!value) return;
      values[key(expression)] = { text: value, unit, label, evidence, source: 'maxroll-tooltip' };
    }
    add('Resource Cost', uniqueCapture(base, [
      new RegExp(`\\bEnergy\\s+Cost\\s*:\\s*(${atom})\\s*(?:Energy\\s*)?(?:per\\s+second|/s\\b)`, 'gi'),
      new RegExp(`\\b(?:Cost|Chann?ell?ing\\s+Cost)\\s*:\\s*(${atom})\\s+Energy\\s*(?:per\\s+second|/s\\b)`, 'gi'),
      new RegExp(`(?:기력|에너지)\\s*(?:소모(?:량)?|비용)\\s*:\\s*초당\\s*(${atom})(?![\\d.,%+−–—~\\-])`, 'g'),
      new RegExp(`(?:기력|에너지)\\s*(?:소모(?:량)?|비용)\\s*:\\s*(${atom})\\s*(?:초당|/\\s*초)`, 'g'),
      new RegExp(`소모\\s*:\\s*초당\\s*(?:기력|에너지)\\s*(${atom})(?![\\d.,%+−–—~\\-])`, 'g')
    ], 'number'), 'number', '초당 기력 소모', 'Energy Cost / 초당 기력 소모');
    add('Combat Effect Chance', uniqueCapture(base, [
      new RegExp(`\\bLucky\\s+Hit\\s+Chance\\s*:\\s*(${atom}\\s*%)(?!\\s*(?:[-–—~\\d.,%\\[]|to\\b))`, 'gi'),
      new RegExp(`행운의?\\s*(?:적중|명중)\\s*확률\\s*:\\s*(${atom}\\s*%)(?!\\s*[-–—~\\d.,%\\[])`, 'g')
    ], 'percent'), 'percent', '행운의 적중 확률', 'Lucky Hit Chance / 행운의 적중 확률');
    add('payload:DAMAGE', uniqueCapture(base, [
      /\beach\s+knife\s+dealing\s+([^\n]{1,90}?)\s+damage\b/gi,
      /칼날\s*하나(?:당|마다)\s*(?:각각\s*)?([^\n]{1,90}?)\s*(?:의\s*)?피해/g
    ], 'damage'), 'damage', '칼날 하나당 피해', 'each knife dealing … damage / 칼날 하나당 피해');

    if (comboIndex >= 0) {
      const combo = text.slice(comboIndex);
      const rows = [...combo.matchAll(/(?:^|\n|•)\s*([123])\s*(?:Points?|점|포인트)\s*:\s*([^\n]+)/gi)];
      const header = rows.length ? combo.slice(0, rows[0].index) : combo;
      // A heading alone is insufficient to map the condition or any row values.
      const completeRows = [1, 2, 3].every(point => rows.filter(row => Number(row[1]) === point).length === 1);
      if (completeRows) {
        conditions.SF_58 = { visibility: 'shown', label: '웹사이트에 표시된 연계 점수 효과' };
        add('SF_63', uniqueCapture(header, [
          new RegExp(`\\bfor\\s+(${atom})\\s+seconds?\\b`, 'gi'),
          new RegExp(`(${atom})\\s*초\\s*동안`, 'g')
        ], 'number'), 'number', '연계 점수 효과 지속 시간', 'Combo Points / 연계 점수 효과 지속 시간');
        for (const row of rows) {
          const point = Number(row[1]), line = row[2];
          const damage = uniqueCapture(line, [
            /^\s*(.{1,90}?)\s+damage\s*[,，]/gi,
            /^\s*피해\s+(.{1,90}?)\s*[,，]/g,
            /^\s*(.{1,90}?)\s*(?:의\s*)?피해\s*[,，]/g
          ], 'damage');
          const movement = uniqueCapture(line, [
            new RegExp(`[,，]\\s*(${atom}\\s*%(?:\\s*\\[\\+\\])?)\\s+movement(?:\\s+speed)?(?:[.。]|$)`, 'gi'),
            new RegExp(`[,，]\\s*이동\\s*(?:속도)?\\s*(${atom}\\s*%(?:\\s*\\[\\+\\])?)(?:[.。]|$)`, 'g'),
            new RegExp(`[,，]\\s*(${atom}\\s*%(?:\\s*\\[\\+\\])?)\\s*이동\\s*(?:속도)?(?:[.。]|$)`, 'g')
          ], 'percent');
          add(`payload:DAMAGE_TOOLTIP_${point}CP`, damage, 'damage', `연계 ${point}점 피해`, `${point} Point / ${point}점: 피해`);
          const expression = point === 1 ? 'SF_57*100*SF_61' : `SF_57*100*${point}*SF_61`;
          add(expression, movement, 'percent', `연계 ${point}점 이동 속도`, `${point} Point / ${point}점: 이동 속도`);
        }
      }
    } else {
      // This describes absence in the displayed tooltip, not the player's actual
      // game condition. Only omit the branch after identifying the complete base text.
      const completeBase = values[key('payload:DAMAGE')] && (
        /Attack Speed increases damage done rather than (?:the )?number of knives thrown/i.test(base)
        || /공격\s*속도가\s*던지는\s*칼날의\s*개수가\s*아닌\s*피해를\s*증가/.test(base));
      if (completeBase && !/(?:^|\n|•)\s*[123]\s*(?:Points?|점|포인트)\s*:/i.test(text)) conditions.SF_58 = { visibility: 'not-shown' };
    }
    result.count = Object.keys(values).length;
    return result;
  }
  globalThis.D4LexiconWebsiteValues = Object.freeze({ key, descriptionText, collect });
})();
