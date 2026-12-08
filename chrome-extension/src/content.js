// Runs only in Chrome's isolated world, after an explicit popup action.
(() => {
  'use strict';
  if (globalThis.D4LexiconPage?.version === '0.3.8') return;
  globalThis.D4LexiconPage?.restore();
  const terms = globalThis.D4LexiconTerms;
  const tooltip = globalThis.D4LexiconTooltip;
  const websiteValues = globalThis.D4LexiconWebsiteValues;
  const bound = new Map(), listeners = [];
  let payload, enabled = false, observer, pending = 0, host, shadow, card, anchor, hideTimer = 0, fallbackTimer = 0, nativeState, localizer;
  const selector = '[data-d4-id]';
  const create = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  function ownAttribute(entry, element, name, value) {
    let attributes = entry.attributes.get(element);
    if (!attributes) entry.attributes.set(element, attributes = new Map());
    let saved = attributes.get(name);
    const current = element.getAttribute(name);
    if (!saved) attributes.set(name, saved = { before: current, after: value });
    else if (current !== saved.after) saved.before = current;
    saved.after = value;
    if (current !== value) element.setAttribute(name, value);
  }
  function labelTextNodes(element) {
    let label = [...element.querySelectorAll('.d4t-skill-name,.d4t-glyph-name')].find(node => node.closest(selector) === element);
    // Before Maxroll initializes its tooltip, the skill can be a plain text span.
    // Accept simple Chrome-translation wrappers too, but leave unknown rich markup alone.
    if (!label) {
      const content = element.querySelector('.d4-gametip');
      if (content) label = content;
      else if ([...element.querySelectorAll('*')].some(node => !['FONT', 'SPAN'].includes(node.tagName) || node.className)) return [];
      else label = element;
    }
    const walker = document.createTreeWalker(label, 4), nodes = [];
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement.closest(selector) !== element) continue;
      if (node.parentElement.closest('script,style,svg,[aria-hidden="true"],.d4t-sprite-icon,.d4t-icon')) continue;
      const control = node.parentElement.closest('button,input,select,textarea');
      if (control && control !== element && element.contains(control)) continue;
      if (node.data.replace(/[\s\u200b-\u200d\ufeff]/g, '')) nodes.push(node);
    }
    return nodes;
  }
  function restoreEntry(element, entry) {
    for (const [node, saved] of entry.text) if (node.data === saved.after) node.data = saved.before;
    for (const [node, attributes] of entry.attributes) for (const [name, saved] of attributes) {
      if (node.getAttribute(name) !== saved.after) continue;
      if (saved.before === null) node.removeAttribute(name); else node.setAttribute(name, saved.before);
    }
    bound.delete(element);
  }
  function bind(element, term) {
    let entry = bound.get(element);
    if (!entry) bound.set(element, entry = { term, text: new Map(), attributes: new Map(), renamed: false,
      sourceName: element.getAttribute('data-d4-text') || element.querySelector('.d4t-skill-name')?.textContent || element.textContent,
      displayedName: element.querySelector('.d4t-skill-name')?.textContent || element.textContent });
    const nodes = labelTextNodes(element);
    // Include our blanked continuation nodes on repeat scans, without overwriting originals.
    for (const node of entry.text.keys()) if (element.contains(node) && !nodes.includes(node)) nodes.push(node);
    entry.renamed = nodes.length > 0;
    nodes.forEach((node, index) => {
      let saved = entry.text.get(node);
      if (!saved) entry.text.set(node, saved = { before: node.data, after: null });
      else if (node.data !== saved.after) saved.before = node.data;
      const next = index === 0 ? `${saved.before.match(/^\s*/)[0]}${term.name}${saved.before.match(/\s*$/)[0]}` : '';
      saved.after = next;
      if (node.data !== next) node.data = next;
    });
    // Release detached text nodes so framework re-renders do not retain old subtrees.
    for (const node of entry.text.keys()) if (!element.contains(node)) entry.text.delete(node);
    ownAttribute(entry, element, 'translate', 'no');
    if (!element.hasAttribute('tabindex') && !element.closest('a[href],button,input,select,textarea')) ownAttribute(entry, element, 'tabindex', '0');
  }
  function snapshot() {
    const candidates = document.querySelectorAll(selector).length;
    const entries = [...bound.entries()].filter(([node]) => node.isConnected);
    return { enabled, build: payload?.build?.version ?? null, candidates,
      matched: entries.length, renamed: entries.filter(([, entry]) => entry.renamed).length,
      unmatched: candidates - entries.length, cachedTerms: payload?.terms.length ?? 0,
      localizedTooltipParts: localizer?.report().filter(r=>r.area==='tooltip').length ?? 0,
      localizedInlineNames: localizer?.report().filter(r=>r.area==='inline').length ?? 0,
      localizedEquipmentNames: localizer?.report().filter(r=>r.area==='equipment').length ?? 0,
      localizedRotationNames: localizer?.report().filter(r=>r.area==='rotation').length ?? 0,
      localizedMercenaryNames: localizer?.report().filter(r=>r.area==='mercenary').length ?? 0,
      localizedBuildTitles: localizer?.report().filter(r=>r.area==='build-title').length ?? 0,
      mercenaryDictionaryMissing: localizer?.needsMercenaryDictionary() ?? false };
  }
  function observe() {
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'title', 'aria-label', 'href',
        'data-d4-id', 'data-d4-index', 'data-d4-text', 'data-d4-profile', 'data-d4-icon', 'data-rotation-step'] });
  }
  function scan() {
    if (!enabled) return;
    if (!terms.isSupportedPage(location.href)) { restore(); return; }
    observer.disconnect();
    try {
      // Release name-only bindings before a site rerender introduces a real ID.
      localizer?.prune(nativeState?.tip);
      for (const [element, entry] of bound) {
        const current = terms.matchTerm(element, payload.terms);
        if (!element.isConnected || current !== entry.term) restoreEntry(element, entry);
      }
      for (const element of document.querySelectorAll(selector)) {
        const term = terms.matchTerm(element, payload.terms);
        if (term) bind(element, term);
      }
      if (anchor && (!anchor.isConnected || !bound.has(anchor))) dismiss();
      if (anchor) syncNative();
      localizer?.scan(nativeState?.tip);
    } finally { if (enabled) observe(); }
  }
  function dismiss() {
    clearTimeout(hideTimer); hideTimer = 0;
    clearTimeout(fallbackTimer); fallbackTimer = 0;
    restoreNative();
    if (card) card.hidden = true;
    anchor = undefined;
  }
  function restoreNative() {
    if (!nativeState) return;
    const { description, previousHidden, addition, titleText } = nativeState;
    addition.remove();
    if (description.getAttribute('hidden') === '') {
      if (previousHidden === null) description.removeAttribute('hidden'); else description.setAttribute('hidden', previousHidden);
    }
    for (const [node, before, after] of titleText) if (node.data === after) node.data = before;
    nativeState = undefined;
  }
  function visibleNativeTooltips() {
    return [...document.querySelectorAll('.d4t-GameTooltip')].filter(tip => {
      if (tip.closest('[hidden]') || tip.style.display === 'none') return false;
      const rect = tip.getBoundingClientRect(), css = window.getComputedStyle?.(tip);
      return rect.width > 0 && rect.height > 0 && css?.display !== 'none' && css?.visibility !== 'hidden';
    });
  }
  function nativeCandidates(entry) {
    const normalize = text => text.replace(/[\s\u200b-\u200d\ufeff]/g, '').toLowerCase();
    const names = new Set([entry.sourceName,entry.displayedName,entry.term.name,entry.term.englishName,entry.term.shortName,entry.term.shortEnglishName].filter(Boolean).map(normalize));
    return visibleNativeTooltips().filter(tip => {
      if ((entry.term.group ?? 29) !== 29 || !tip.classList.contains('d4t-tip-skill')) return false;
      const title = [...tip.querySelectorAll('.d4t-title')].find(node => node.closest('.d4t-GameTooltip') === tip);
      return title && names.has(normalize(title.textContent));
    });
  }
  function syncNative() {
    const entry = bound.get(anchor); if (!entry) return false;
    const candidates = nativeCandidates(entry);
    if (candidates.length !== 1) {
      restoreNative(); if (visibleNativeTooltips().length) card.hidden = true;
      return false;
    }
    const tip = candidates[0];
    const mediaSelector = 'img,svg,canvas,video,iframe,button,a,.d4t-icon,[style*="background"]';
    if (nativeState?.tip === tip && nativeState.addition.isConnected
      && nativeState.description.isConnected && nativeState.description.hasAttribute('hidden')
      && !nativeState.description.querySelector(mediaSelector)) {
      const source = websiteValues.collect(nativeState.description, entry.term);
      if (source.text !== nativeState.sourceText) {
        nativeState.body.replaceChildren(); appendDescription(nativeState.body, entry, source);
        nativeState.sourceText = source.text;
      }
      card.hidden = true; return true;
    }
    restoreNative();
    const description = [...tip.querySelectorAll('.d4t-description')].find(node => node.closest('.d4t-GameTooltip') === tip);
    const title = [...tip.querySelectorAll('.d4t-title')].find(node => node.closest('.d4t-GameTooltip') === tip);
    // Never hide a description containing graphics or interactive controls.
    if (!description || description.hasAttribute('hidden') || description.querySelector(mediaSelector)) { card.hidden = true; return false; }
    const addition = create('div'); addition.setAttribute('data-d4-lexicon-native', ''); addition.setAttribute('translate', 'no');
    const root = addition.attachShadow({ mode: 'open' });
    root.append(create('style', `.native-body{color:#b8afa1;font:14px/1.7 system-ui,"Malgun Gothic",sans-serif}h3{font-size:15px;color:#dfc28f}details{border-top:1px solid #554a3b;padding-top:10px;margin-top:14px}summary{cursor:pointer;font-size:12px;color:#aab9cc}.meta{font-size:11px;color:#91a0b3}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;font:11px/1.6 monospace}` + tooltip.styles));
    const source = websiteValues.collect(description, entry.term);
    const body = create('div', undefined, 'native-body'); appendDescription(body, entry, source); root.append(body);
    const titleText = [], walker = document.createTreeWalker(title, 4); let node, first = true;
    while ((node = walker.nextNode())) {
      if (!node.data.trim()) continue;
      const after = first ? entry.term.name : ''; first = false;
      titleText.push([node, node.data, after]); node.data = after;
    }
    nativeState = { tip, description, previousHidden: description.getAttribute('hidden'), addition, titleText, body, sourceText: source.text };
    // Keep the actual native nodes, icon sprites, frame CSS, tags and rank graphics.
    // Only the plain-text description is hidden; it returns untouched on dismissal.
    description.setAttribute('hidden', ''); description.after(addition); card.hidden = true;
    return true;
  }
  function position() {
    if (!anchor || card.hidden) return;
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(430, Math.max(180, innerWidth - 24));
    card.style.width = `${width}px`;
    card.style.maxHeight = `${Math.max(120, Math.min(540, innerHeight - 24))}px`;
    const height = card.getBoundingClientRect().height;
    const below = innerHeight - rect.bottom - 12;
    const top = below >= height ? rect.bottom + 8 : Math.max(12, rect.top - height - 8);
    host.style.setProperty('left', `${Math.max(12, Math.min(rect.left, innerWidth - width - 12))}px`, 'important');
    host.style.setProperty('top', `${Math.min(Math.max(12, top), Math.max(12, innerHeight - height - 12))}px`, 'important');
  }
  function makeCard() {
    host = create('div'); host.setAttribute('data-d4-lexicon-ui', ''); host.setAttribute('translate', 'no');
    host.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483647!important;pointer-events:none!important;';
    shadow = host.attachShadow({ mode: 'open' });
    const css = create('style', `:host{color-scheme:dark}.card{box-sizing:border-box;pointer-events:auto;overflow:auto;padding:20px;background:#151c25;color:#e6edf5;border:1px solid #b99b66;border-radius:12px;box-shadow:0 10px 35px #0009;font:14px/1.7 system-ui,"Malgun Gothic",sans-serif;overflow-wrap:anywhere}.card[hidden]{display:none}h2{font-size:21px;margin:0 0 14px;color:#e0bd80}h3{font-size:15px;color:#dfc28f;margin:18px 0 6px}p{margin:10px 0}.meta{font-size:12px;color:#a5b5c8}pre{white-space:pre-wrap;font:12px/1.6 monospace;color:#b8c5d8;max-height:300px;overflow:auto}details{border-top:1px solid #354150;padding-top:12px;margin-top:16px}summary{cursor:pointer;font-size:12px;color:#aab9cc}button{float:right;background:transparent;border:1px solid #687887;color:#dae5f2;border-radius:5px;cursor:pointer;padding:3px 9px}button:focus-visible,summary:focus-visible{outline:2px solid #e0bd80;outline-offset:2px}` + tooltip.styles);
    card = create('section', undefined, 'card'); card.hidden = true;
    card.setAttribute('role', 'region'); card.setAttribute('aria-label', '한국어 기술 설명');
    shadow.append(css, card); document.documentElement.append(host);
    host.addEventListener('pointerenter', () => clearTimeout(hideTimer));
    host.addEventListener('pointerleave', scheduleHide);
    host.addEventListener('focusout', scheduleHide);
  }
  function appendDescription(target, entry, source = {}) {
    if (entry.term.descriptionRaw) target.append(tooltip.renderDescription(document, source.raw ?? entry.term.descriptionRaw, source).element);
    else target.append(create('p', '이 항목은 이름을 확인했습니다. 상세 효과와 수치는 원본 툴팁에서 확인하세요.', 'meta'));
    const variants = Object.entries(entry.term.strings ?? {}).filter(([key]) => /^Mod\d+_Name$/.test(key));
    if (variants.length) {
      const details = create('details'); details.append(create('summary', '강화 기술 설명'));
      for (const [key, name] of variants) {
        const description = entry.term.strings[key.replace('_Name', '_Description')];
        if (typeof description === 'string') details.append(create('h3', name), tooltip.renderDescription(document, description).element);
      }
      target.append(details);
    }
    const raw = create('details'); raw.className = 'd4-source';
    raw.append(create('summary', '원문 및 데이터 정보'),
      create('p', `한국어 클라이언트 ${payload.build.version} · ${entry.term.category ?? 'Power'} ID ${entry.term.id}${entry.term.variantKey ? ' · ' + entry.term.variantKey : ''}`, 'meta'),
      create('pre', entry.term.descriptionRaw), create('pre', JSON.stringify(entry.term.strings ?? {}, null, 2)));
    if (source.count) raw.append(create('p', '현재 웹사이트에서 연결한 수치', 'meta'), create('pre', JSON.stringify(source.values, null, 2)));
    target.append(raw);
  }
  function show(element) {
    clearTimeout(hideTimer);
    if (anchor === element) return;
    const entry = bound.get(element); if (!entry) return;
    restoreNative(); clearTimeout(fallbackTimer);
    anchor = element; card.replaceChildren(); card.hidden = true;
    const close = create('button', '닫기'); close.setAttribute('aria-label', '한국어 설명 닫기');
    close.addEventListener('click', dismiss);
    card.append(close, create('h2', entry.term.name)); appendDescription(card, entry);
    // Do not block Maxroll's hover events. Let its own illustrated tooltip render.
    observer.disconnect();
    try { syncNative(); } finally { if (enabled) observe(); }
    fallbackTimer = setTimeout(() => {
      fallbackTimer = 0;
      if (!anchor) return;
      observer.disconnect();
      try {
        if (!syncNative()) {
          // A visible native tooltip with unfamiliar structure is left alone.
          if (!visibleNativeTooltips().length) { card.hidden = false; card.scrollTop = 0; position(); }
        }
      } finally { if (enabled) observe(); }
    }, 350);
  }
  function termAt(node) {
    for (let element = node?.nodeType === 1 ? node : node?.parentElement; element; element = element.parentElement) {
      if (bound.has(element)) return element;
    }
    return null;
  }
  function scheduleHide() { clearTimeout(hideTimer); hideTimer = setTimeout(dismiss, 220); }
  function on(type, handler, capture = false, target = document) {
    target.addEventListener(type, handler, capture); listeners.push([target, type, handler, capture]);
  }
  function addListeners() {
    const over = event => {
      if (event.target === host || nativeState?.tip.contains(event.target)) { clearTimeout(hideTimer); return; }
      const element = termAt(event.target);
      if (element) {
        show(element);
      }
    };
    for (const type of ['pointerover', 'mouseover', 'mouseenter']) on(type, over, true);
    on('pointerout', event => {
      if (!termAt(event.target)) return;
      if (event.relatedTarget === host || nativeState?.tip.contains(event.relatedTarget) || (anchor && anchor.contains(event.relatedTarget))) return;
      scheduleHide();
    }, true);
    on('pointerout', event => {
      if (nativeState?.tip.contains(event.target) && !nativeState.tip.contains(event.relatedTarget) && !anchor?.contains(event.relatedTarget)) scheduleHide();
    }, true);
    on('focusin', event => { const element = termAt(event.target); if (element) show(element); });
    on('focusout', event => { if (termAt(event.target) && event.relatedTarget !== host) scheduleHide(); });
    on('keydown', event => { if (event.key === 'Escape') dismiss(); }, true);
    on('scroll', event => { if (event.target !== host) dismiss(); }, true);
    on('resize', position, false, window);
    on('popstate', () => { if (!terms.isSupportedPage(location.href)) restore(); }, false, window);
  }
  function restore() {
    enabled = false; observer?.disconnect(); clearTimeout(pending); pending = 0; dismiss();
    localizer?.restore(); localizer = undefined;
    for (const [element, entry] of bound) restoreEntry(element, entry);
    for (const [target, type, handler, capture] of listeners) target.removeEventListener(type, handler, capture);
    listeners.length = 0; host?.remove(); host = shadow = card = undefined; payload = undefined;
    return snapshot();
  }
  function apply(data) {
    if (!terms.isSupportedPage(location.href)) throw new Error('Maxroll 디아블로 IV 페이지에서만 적용할 수 있습니다.');
    if (data?.schema !== 1 || !data.build || !Array.isArray(data.terms) || !data.terms.length) throw new Error('사용할 용어 캐시가 없습니다.');
    restore(); payload = data; enabled = true;
    try {
      makeCard(); addListeners();
      if (globalThis.D4LexiconNative) localizer = globalThis.D4LexiconNative.create(document, payload.textPairs ?? [],payload.terms,payload.mercenaryNames ?? []);
      observer = new MutationObserver(() => {
        if (!pending) pending = setTimeout(() => { pending = 0; scan(); }, 80);
      });
      scan(); return snapshot();
    } catch (error) { restore(); throw error; }
  }
  function report() {
    return { version:'0.3.8',url:location.href.split('#')[0],...snapshot(),
      candidates:[...document.querySelectorAll(selector)].slice(0,5000).map(element=>{
        const result=terms.resolve(element,payload?.terms ?? []);
        return { id:element.getAttribute('data-d4-id'),category:terms.category(element),source:element.getAttribute('data-d4-text'),
          target:result.term?.name ?? null,method:result.evidence ?? null,reason:result.reason ?? null,
          variantKey:result.term?.variantKey ?? null };
      }), tooltipParts:localizer?.report().filter(r=>r.area==='tooltip') ?? [],
      inlineNames:localizer?.report().filter(r=>r.area==='inline') ?? [],
      equipmentNames:localizer?.report().filter(r=>r.area==='equipment') ?? [],
      rotationNames:localizer?.report().filter(r=>r.area==='rotation') ?? [],
      mercenaryNames:localizer?.report().filter(r=>r.area==='mercenary') ?? [],
      buildTitles:localizer?.report().filter(r=>r.area==='build-title') ?? [],
      recentTranslations:localizer?.diagnostics().recent ?? [],untranslatedTooltipParts:localizer?.diagnostics().unmatched ?? [] };
  }
  globalThis.D4LexiconPage = Object.freeze({ version: '0.3.8', apply, restore, status: snapshot, report });
})();
