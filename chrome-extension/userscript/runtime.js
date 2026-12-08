// Names only; runs in Userscripts' content context without Chrome or GM APIs.
(() => {
  const marker = 'data-d4-private-names';
  function start(data) {
    const termsApi = globalThis.D4LexiconTerms, key = text => termsApi.nameKey(globalThis.D4LexiconTemplates.normal(text ?? ''));
    if (!termsApi.isSupportedPage(location.href) || document.documentElement.hasAttribute(marker)) return null;
    if (data?.format !== 'd4-private-names' || data.schema !== 1 || !data.terms?.length) throw new Error('이름 사전이 없습니다.');
    const terms = data.terms.map(([group, id, internalName, englishName, name, mods = []]) => ({group, id, internalName, englishName, name,
      strings: Object.fromEntries(mods.map(([label,, ko]) => [label, ko])),
      englishStrings: Object.fromEntries(mods.map(([label, en]) => [label, en]))}));
    const pairs = data.classes.map(([label, source, target, tableId]) => ({group: 42, label, source, target, tableId}));
    const mercenaries = data.mercenaries.map(([id, internalName, englishName, name]) => ({group: 42, id, internalName, englishName, name, nameKey: 'Name'}));
    const names = new Map(), bound = new Map();
    const add = term => {
      if (!term.englishName || !term.name) return;
      for (const group of [term.group, '*']) {
        const k = `${group}:${key(term.englishName)}`;
        if (!names.has(k)) names.set(k, term);
        else if (names.get(k)?.name !== term.name) names.set(k, null);
      }
    };
    for (const term of terms) {
      add(term);
      for (const [label, englishName] of Object.entries(term.englishStrings)) add({...term, englishName, name: term.strings[label]});
    }
    const native = globalThis.D4LexiconNative.create(document, pairs, terms, mercenaries);
    const ignored = 'script,style,svg,canvas,video,iframe,input,textarea,select,[hidden],[aria-hidden="true"],.d4t-sprite-icon,.d4t-icon,[data-d4-lexicon-ui]';
    let enabled = true, pending = 0, host, summary, info, toggle, problem = '', destroyed = false;
    const inScope = () => termsApi.isSupportedPage(location.href);
    function textNodes(element, owner = element) {
      if (element.closest(ignored)) return [];
      const walker = document.createTreeWalker(element, 4), nodes = []; let node;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (parent.closest(ignored)) continue;
        const nested = parent.closest('[data-d4-id]');
        if (nested && owner !== nested && owner.contains(nested)) continue;
        if (key(node.data)) nodes.push(node);
      }
      return nodes;
    }
    function release(element, state) {
      for (const [node, before, after] of state.nodes) if (node.data === after) node.data = before;
      bound.delete(element);
    }
    function restoreNames() {
      native.restore();
      for (const [element, state] of bound) release(element, state);
    }
    function bind(element, term, area, valid, owner = element) {
      if (!term || bound.has(element) || [...bound.keys()].some(n => n.contains(element) || element.contains(n))) return;
      const nodes = textNodes(element, owner), source = nodes.map(n => n.data).join('');
      // Never replace extra prose, rank numbers, icon-only content or aliases.
      if (!nodes.length || key(source) !== key(term.englishName) || key(source) === key(term.name)) return;
      const changes = nodes.map((node, i) => [node, node.data, i === 0 ? `${node.data.match(/^\s*/)[0]}${term.name}${node.data.match(/\s*$/)[0]}` : '']);
      for (const [node,, after] of changes) node.data = after;
      bound.set(element, {nodes: changes, valid, area});
    }
    function markedNames() {
      for (const owner of document.querySelectorAll('[data-d4-id],.d4-skill,.d4-skill-mod,.d4-glyph,.d4-board,.d4-tag')) {
        if (owner.closest(ignored) || owner.getAttribute('data-d4-icon') === '1') continue;
        const group = termsApi.category(owner); if (group === undefined) continue;
        const labels = [...owner.querySelectorAll('.d4t-skill-name,.d4t-glyph-name,[class*="d4-color-"]')]
          .filter(n => !n.closest(ignored) && !n.querySelector('[data-d4-id]'));
        const label = labels.length === 1 ? labels[0] : owner;
        if (owner.getAttribute('data-d4-id')) {
          const term = termsApi.matchTerm(owner, terms);
          bind(label, term, 'typed', () => !owner.closest(ignored) && owner.contains(label) && termsApi.matchTerm(owner, terms) === term, owner);
        } else if ([29, 42, 108, 111].includes(group) && !owner.closest('.d4t-GameTooltip')) {
          const source = textNodes(label, owner).map(n => n.data).join(''), term = names.get(`${group}:${key(source)}`);
          bind(label, term, 'marked-name', () => !owner.closest(ignored) && !owner.getAttribute('data-d4-id') && owner.contains(label) && termsApi.category(owner) === group, owner);
        }
      }
    }
    function tooltipNames() {
      for (const label of document.querySelectorAll('.d4t-GameTooltip .d4t-title,.d4t-SkillTagTooltip .d4t-title')) {
        const tip = label.closest('.d4t-GameTooltip,.d4t-SkillTagTooltip');
        if (label.closest(ignored)) continue;
        const group = tip.classList.contains('d4t-tip-skill') ? 29 : '*';
        const source = textNodes(label).map(n => n.data).join(''), term = names.get(`${group}:${key(source)}`);
        bind(label, term, 'tooltip-name', () => label.closest('.d4t-GameTooltip,.d4t-SkillTagTooltip') === tip && !label.closest(ignored));
      }
    }
    function status() {
      const areas = {};
      for (const state of bound.values()) areas[state.area] = (areas[state.area] ?? 0) + 1;
      for (const row of native.report()) areas[row.area] = (areas[row.area] ?? 0) + 1;
      return {enabled, inScope: inScope(), build: data.build, dictionaryNames: terms.length, mercenaries: mercenaries.length,
        renamed: Object.values(areas).reduce((a, b) => a + b, 0), areas, error: problem, descriptionsReplaced: 0};
    }
    function updatePanel() {
      if (!host) return;
      const report = status(); host.hidden = !report.inScope;
      summary.textContent = problem ? '한국어 · 확인 필요' : enabled ? `한국어 · ${report.renamed}곳` : '한국어 · 일시 중지';
      info.textContent = problem || `사전 ${data.build} · 이름 ${terms.length.toLocaleString()}개 + 용병 ${mercenaries.length}명. 이름만 적용하며 설명·수치는 원문을 유지합니다.`;
      toggle.textContent = enabled ? '원문 보기' : '한국어 적용';
    }
    function observe() {
      observer.observe(document.documentElement, {subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'title', 'aria-label', 'href', 'data-d4-id', 'data-d4-text', 'data-d4-index', 'data-d4-profile', 'data-d4-icon', 'data-rotation-step']});
    }
    function scan() {
      if (destroyed || !enabled) return;
      clearTimeout(pending); pending = 0; observer.disconnect();
      try {
        if (!inScope()) restoreNames();
        else {
          native.prune();
          for (const [element, state] of bound) {
            if (!element.isConnected || !state.valid() || state.nodes.some(([node,, after]) => !element.contains(node) || node.data !== after)) release(element, state);
          }
          markedNames(); native.scan(); tooltipNames();
        }
        if (host && !host.isConnected && document.body) document.body.append(host);
      } catch {
        restoreNames(); enabled = false; problem = '이름 적용 중 오류가 발생했습니다. 페이지를 새로고침해 주세요.';
      } finally {updatePanel(); if (enabled) observe();}
    }
    const observer = new MutationObserver(() => {if (!pending && enabled) pending = setTimeout(scan, 100);});
    function pause() {
      enabled = false; observer.disconnect(); clearTimeout(pending); pending = 0; restoreNames(); updatePanel();
    }
    function resume() {if (!destroyed) {enabled = true; problem = ''; scan();}}
    function panel() {
      if (window.top && window.top !== window.self) return;
      host = document.createElement('div'); host.setAttribute('data-d4-lexicon-ui', '');
      host.id = 'd4-private-names-control';
      const shadow = host.attachShadow({mode: 'open'}), style = document.createElement('style');
      style.textContent = ':host{position:fixed;left:12px;bottom:max(12px,env(safe-area-inset-bottom));z-index:2147483646;color:#eee;font:14px/1.5 system-ui,sans-serif;max-width:calc(100vw - 24px)}:host([hidden]){display:none}details{background:#17202a;border:1px solid #5d7389;border-radius:10px;box-shadow:0 2px 10px #0008}summary{cursor:pointer;padding:10px 14px;min-height:24px}section{padding:0 12px 12px;width:260px;max-width:calc(100vw - 52px)}p{margin:0 0 10px}button{font:inherit;min-height:44px;margin:2px 6px 2px 0;padding:8px 12px;color:#fff;background:#31475d;border:1px solid #6a8299;border-radius:6px}';
      const details = document.createElement('details'), section = document.createElement('section');
      summary = document.createElement('summary'); info = document.createElement('p'); toggle = document.createElement('button');
      toggle.type = 'button'; toggle.addEventListener('click', () => enabled ? pause() : resume());
      const rescan = document.createElement('button'); rescan.type = 'button'; rescan.textContent = '다시 확인'; rescan.addEventListener('click', scan);
      section.append(info, toggle, rescan); details.append(summary, section); shadow.append(style, details); document.body.append(host);
    }
    function destroy() {
      pause(); destroyed = true; host?.remove();
      window.removeEventListener('popstate', scan); window.removeEventListener('pageshow', scan);
      document.documentElement.removeAttribute(marker);
    }
    document.documentElement.setAttribute(marker, '0.1.0');
    panel(); window.addEventListener('popstate', scan); window.addEventListener('pageshow', scan); scan();
    return {status, scan, pause, resume, destroy};
  }
  globalThis.D4PrivateNames = Object.freeze({start});
})();
