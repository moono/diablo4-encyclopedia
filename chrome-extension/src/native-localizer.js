// Translate names and tooltips while preserving Maxroll's elements and events.
// Name-only matches and Rotation labels linked to typed skill IDs have distinct evidence.
(() => {
  const selector = '.d4t-title,.d4t-aspect-name,.d4t-sub-title,.d4t-description,.d4t-tag,.d4t-line,.d4t-extra-line,.d4t-ModLine,li,p';
  const excluded = 'script,style,svg,canvas,img,video,iframe,input,select,textarea,button,a,[data-d4-id],[data-d4-lexicon-native]';
  const inlineSelector = '.d4-item,.d4-mythic,.d4-affix';
  const mercenarySelector = '[class*="mercenary_MercenaryButton__name__"]';
  function create(document, pairs, terms = [], mercenaries = []) {
    const match = globalThis.D4LexiconTemplates.createMatcher(pairs), itemName = globalThis.D4LexiconTerms.createItemNameMatcher(terms);
    const detailName=globalThis.D4LexiconTerms.createEquipmentDetailMatcher(terms);
    const mercenaryName=globalThis.D4LexiconTerms.createMercenaryNameMatcher(mercenaries);
    let buildTitle;
    const bound = new Map(), recent = new Map(), unmatched = new Map();
    const normalized = globalThis.D4LexiconTemplates.normal;
    const text = node => globalThis.D4LexiconWebsiteValues.descriptionText(node);
    function remember(map,key,value,limit) { map.delete(key);map.set(key,value);if(map.size>limit)map.delete(map.keys().next().value); }
    function translate(element,source,result,area='tooltip',valid,extraAttributes=[]) {
      if (!result || normalized(result.text)===normalized(source)) return false;
      const walker = document.createTreeWalker(element,4), nodes=[]; let node;
      while ((node=walker.nextNode())) {
        if (node.parentElement.closest('[hidden],[aria-hidden="true"],.d4t-icon,.d4t-sprite-icon')) continue;
        nodes.push(node);
      }
      if (!nodes.length) return false;
      const changes = nodes.map((n,i)=>[n,n.data,i===0?result.text:'']);
      const attrs = [[element,'translate',element.getAttribute('translate'),'no'],
        ...extraAttributes.map(([n,key,value])=>[n,key,n.getAttribute(key),value])];
      changes.forEach(([n,,after])=>{n.data=after;});attrs.forEach(([n,k,,v])=>n.setAttribute(k,v));
      const record={area,source,target:result.text,method:result.provenance?.method ?? 'exact-bilingual-client-template',...result.provenance,values:result.values};
      bound.set(element,{nodes:changes,attrs,source,after:result.text,area,record,valid});
      remember(recent,`${area}:${source}`,record,200);unmatched.delete(source);return true;
    }
    function equipmentNames() {
      const labels=new Set();
      for(const header of document.querySelectorAll('.d4t-item .d4t-body > .d4t-header')) {
        const label=header.querySelector('.d4-color-legendary,.d4-color-transfigured,.d4-color-mythic,.d4-color-unique,.d4-color-set');if(label)labels.add(label);
      }
      // The current guide's Equipment cards use CSS modules, unlike legacy embeds.
      // Match the component/role prefix, not the build-dependent hash suffix.
      for(const label of document.querySelectorAll('[class*="equipment_Slot__title__"],[class*="equipment_Equipment__runeName__"],[class*="equipment_TalismanListItem__title__"]'))labels.add(label);
      for(const element of labels) {
        if(bound.has(element)||[...bound.keys()].some(n=>n.contains(element)||element.contains(n)))continue;
        const context=equipmentContext(element);if(!context)continue;
        const source=text(element);if(!source)continue;
        const result=context.kind==='rune'||context.kind==='talisman'?detailName(source,context.kind):itemName(source,context.kind);
        if(result)translate(element,source,{...result,provenance:{...result.provenance,pageIdentity:'name-only',structure:context.structure}},'equipment',()=>{
          const current=equipmentContext(element);
          return current?.structure===context.structure&&current?.kind===context.kind;
        });
      }
    }
    function equipmentContext(element) {
      if(element.closest('.d4t-GameTooltip,.d4t-SkillTagTooltip,[hidden],[aria-hidden="true"],[data-d4-lexicon-ui]')||element.querySelector(excluded))return null;
      const prefix=(node,value)=>node&&[...node.classList].some(c=>c.startsWith(value));
      const card=prefix(element,'equipment_Slot__title__')&&prefix(element.parentElement,'equipment_Slot__info__');
      const legacy=element.closest('.d4t-item .d4t-body > .d4t-header');
      // The same runeName component also renders unrelated seasonal powers.
      // Restrict rune lookup to the observed runeword container and rune family.
      const rune=prefix(element,'equipment_Equipment__runeName__')&&prefix(element.parentElement,'equipment_Equipment__rune__')
        &&prefix(element.parentElement?.parentElement,'equipment_Equipment__runeword__');
      const talisman=prefix(element,'equipment_TalismanListItem__title__')
        &&prefix(element.parentElement?.parentElement,'equipment_TalismanListItem__item__');
      if(!card&&!legacy&&!rune&&!talisman)return null;
      const kind=rune?'rune':talisman?'talisman':element.matches('.d4-color-legendary,.d4-color-transfigured')?'equipment-affix'
        :element.matches('.d4-color-mythic,.d4-color-unique,.d4-color-set')?'equipment-item':null;
      if(!kind||element.hasAttribute('data-d4-id'))return null;
      // Embed/profile IDs on a surrounding widget are not item identities.
      // Keep real, typed term IDs under the existing ID resolver's ownership.
      for(let owner=element.parentElement?.closest('[data-d4-id]');owner;owner=owner.parentElement?.closest('[data-d4-id]'))
        if(globalThis.D4LexiconTerms.category(owner)!==undefined)return null;
      return {kind,structure:rune?'equipment-runeword-name':talisman?'talisman-list-name':card?'equipment-slot-card':'legacy-equipment-header'};
    }
    function inlineContext(owner) {
      if(!owner.matches(inlineSelector)||owner.closest('.d4t-GameTooltip,.d4t-SkillTagTooltip,[hidden],[aria-hidden="true"],[data-d4-lexicon-ui]'))return null;
      if(owner.parentElement?.closest('[data-d4-id]'))return null;
      const isItem=owner.matches('.d4-item,.d4-mythic');
      // An explicit unknown game ID must not be silently replaced by a name guess.
      if(owner.getAttribute('data-d4-id')&&!(isItem&&owner.hasAttribute('data-d4-profile')))return null;
      return JSON.stringify([isItem?'inline-item':'inline-affix',owner.getAttribute('data-d4-id'),owner.getAttribute('data-d4-profile')]);
    }
    function inlineNames() {
      for(const owner of document.querySelectorAll(inlineSelector)) {
        const context=inlineContext(owner);if(!context)continue;
        // React-rendered article terms can retain their type class but omit data-d4-id.
        // Select only the name span; icons, links and hover targets remain untouched.
        const labels=[...owner.querySelectorAll('[class*="d4-color-"]')].filter(node=>
          node.closest(inlineSelector)===owner && [...node.classList].some(c=>c.startsWith('d4-color-'))
          && !node.closest('.d4t-GameTooltip,.d4t-SkillTagTooltip,[hidden],[aria-hidden="true"],.d4t-icon,.d4t-sprite-icon'));
        const element=labels.length===1?labels[0]:labels.length===0?owner:null;
        if(!element||bound.has(element)||[...bound.keys()].some(n=>n.contains(element)||element.contains(n))||element.querySelector(excluded))continue;
        const source=text(element);if(!source)continue;
        const kind=owner.matches('.d4-item,.d4-mythic')?'inline-item':'inline-affix';
        const result=itemName(source,kind);
        if(result)translate(element,source,{...result,provenance:{...result.provenance,pageIdentity:'name-only'}},'inline',
          ()=>owner.isConnected&&owner.contains(element)&&inlineContext(owner)===context);
      }
    }
    function mercenaryContext(element) {
      const prefix=(node,value)=>node&&[...node.classList].some(c=>c.startsWith(value));
      if(!prefix(element,'mercenary_MercenaryButton__name__')||element.hasAttribute('data-d4-id')||element.querySelector(excluded)
        ||element.closest('.d4t-GameTooltip,.d4t-SkillTagTooltip,[hidden],[aria-hidden="true"],[data-d4-lexicon-ui]'))return null;
      const owner=element.parentElement;
      if(!owner||![...owner.classList].some(c=>c.startsWith('mercenary_MercenaryButton__')&&!c.startsWith('mercenary_MercenaryButton__name__')&&!c.startsWith('mercenary_MercenaryButton__icon__'))
        ||![...owner.children].some(n=>prefix(n,'mercenary_MercenaryButton__icon__')))return null;
      for(let parent=owner.closest('[data-d4-id]');parent;parent=parent.parentElement?.closest('[data-d4-id]'))
        if(globalThis.D4LexiconTerms.category(parent)!==undefined)return null;
      return owner;
    }
    function mercenaryNames() {
      for(const element of document.querySelectorAll(mercenarySelector)) {
        const owner=mercenaryContext(element);if(!owner||bound.has(element)||[...bound.keys()].some(n=>n.contains(element)||element.contains(n)))continue;
        const source=text(element),result=mercenaryName(source);if(!result)continue;
        translate(element,source,{...result,provenance:{...result.provenance,pageIdentity:'name-only',structure:'mercenary-button-name'}},'mercenary',
          ()=>mercenaryContext(element)===owner);
      }
    }
    function rotationContext(button) {
      const prefix=(node,value)=>node&&[...node.classList].some(c=>c.startsWith(value));
      // Rotation's icon lives in a step button, but its name is the next sibling.
      // Never infer a game ID from the step number, image URL or layout position.
      if(!button.matches('button[data-rotation-step]')||!prefix(button,'_Node_')||!prefix(button.parentElement,'_Canvas__inner_')
        ||button.closest('.d4t-GameTooltip,[hidden],[aria-hidden="true"],[data-d4-lexicon-ui]'))return null;
      const label=button.nextElementSibling;
      if(!prefix(label,'_Label_')||label.closest('[hidden],[aria-hidden="true"]')||label.hasAttribute('data-d4-id')||label.querySelector(excluded))return null;
      const markers=[...button.querySelectorAll('.d4-skill[data-d4-id][data-d4-icon="1"]')];
      if(markers.length!==1||!prefix(markers[0].parentElement,'_PageIcon_'))return null;
      const marker=markers[0],resolved=globalThis.D4LexiconTerms.resolve(marker,terms),term=resolved.term;
      if(!term||term.group!==29||term.kind==='modifier'||!term.englishName)return null;
      return {label,marker,term,id:marker.getAttribute('data-d4-id'),step:button.getAttribute('data-rotation-step'),evidence:resolved.evidence};
    }
    function rotationNames() {
      const key=globalThis.D4LexiconTerms.nameKey;
      for(const button of document.querySelectorAll('button[data-rotation-step]')) {
        const context=rotationContext(button);if(!context)continue;
        const {label,marker,term,id,step,evidence}=context;
        if(bound.has(label)||[...bound.keys()].some(n=>n.contains(label)||label.contains(n)))continue;
        const source=text(label);if(key(source)!==key(term.englishName))continue;
        const attrs=[];
        if(key(label.getAttribute('title'))===key(term.englishName))attrs.push([label,'title',term.name]);
        const aria=button.getAttribute('aria-label')?.match(/^(\d+\.\s+)(.+)$/);
        if(aria&&key(aria[2])===key(term.englishName))attrs.push([button,'aria-label',aria[1]+term.name]);
        const result={text:term.name,count:0,values:{},provenance:{method:'rotation-typed-skill-id-and-label',pageIdentity:'typed-id',
          structure:'rotation-sibling-label',id,step,evidence,records:[{group:term.group,id:term.id,tableId:term.stringList?.id}]}};
        translate(label,source,result,'rotation',()=>{
          const current=rotationContext(button);
          return current?.label===label&&current.marker===marker&&current.term===term&&current.id===id&&current.step===step;
        },attrs);
      }
    }
    function buildTitleContext(element) {
      const prefix=(node,value)=>node&&[...node.classList].some(c=>c.startsWith(value));
      const page=new URL(globalThis.location.href);
      if(!globalThis.D4LexiconTerms.isSupportedPage(page.href)||!/^\/d4\/build-guides\/?$/.test(page.pathname))return null;
      if(!prefix(element,'_BuildTableRow__title_')||element.hasAttribute('data-d4-id')||element.querySelector(excluded)
        ||element.closest('[hidden],[aria-hidden="true"],[data-d4-lexicon-ui]'))return null;
      const row=element.closest('[role="row"]');
      if(!prefix(row,'_BuildTableRow_')||!prefix(element.parentElement,'_BuildTableRow__identity_')
        ||!prefix(element.parentElement?.parentElement,'_BuildTableRow__build_')||element.parentElement.parentElement.parentElement!==row)return null;
      const links=[...row.children].filter(n=>n.tagName==='A'&&prefix(n,'_BuildTableRow__link_'));
      if(links.length!==1)return null;
      const link=links[0],href=link.getAttribute('href');if(!href)return null;
      let target;try{target=new URL(href,page.href);}catch{return null;}
      if(!globalThis.D4LexiconTerms.isSupportedPage(target.href)||!/^\/d4\/build-guides\/[a-z0-9-]+\/?$/i.test(target.pathname))return null;
      return {row,link,href};
    }
    function buildTitles() {
      if(!globalThis.D4LexiconBuildTitles||!/^\/d4\/build-guides\/?$/.test(new URL(globalThis.location.href).pathname))return;
      buildTitle??=globalThis.D4LexiconBuildTitles.createMatcher(terms,pairs);
      for(const element of document.querySelectorAll('[class*="_BuildTableRow__title_"]')) {
        const context=buildTitleContext(element);if(!context||bound.has(element)||[...bound.keys()].some(n=>n.contains(element)||element.contains(n)))continue;
        const source=text(element),result=buildTitle(source);if(!result)continue;
        const attrs=[];
        if(context.link.getAttribute('aria-label')===source)attrs.push([context.link,'aria-label',result.text]);
        if(element.getAttribute('title')===source)attrs.push([element,'title',result.text]);
        for(const button of context.row.querySelectorAll('button[aria-label]'))
          if(button.getAttribute('aria-label')===`Follow ${source}`)attrs.push([button,'aria-label',`Follow ${result.text}`]);
        translate(element,source,result,'build-title',()=>{
          const current=buildTitleContext(element);
          return current?.row===context.row&&current.link===context.link&&current.href===context.href;
        },attrs);
      }
    }
    function restoreOne(element, state) {
      for (const [node,before,after] of state.nodes) if (node.data === after) node.data = before;
      for (const [node,name,before,after] of state.attrs) if (node.getAttribute(name)===after) {
        if (before===null) node.removeAttribute(name); else node.setAttribute(name,before);
      }
      bound.delete(element);
    }
    function prune(skip) {
      for (const [node,state] of bound) {
        if (!node.isConnected || !(state.valid?state.valid():state.area==='equipment'?node.closest('.d4t-item .d4t-header'):node.closest('.d4t-GameTooltip,.d4t-SkillTagTooltip')) || node.closest('[hidden]')
          || skip?.contains(node) || state.attrs.some(([n,key,,after])=>n.getAttribute(key)!==after)
          || normalized(text(node)) !== normalized(state.after)) restoreOne(node,state);
      }
    }
    function scan(skip) {
      prune(skip);
      inlineNames();
      equipmentNames();
      rotationNames();
      mercenaryNames();
      buildTitles();
      for (const tip of document.querySelectorAll('.d4t-GameTooltip,.d4t-SkillTagTooltip')) {
        if (tip===skip || skip?.contains(tip) || tip.closest('[hidden]') || tip.style.display==='none') continue;
        const style = document.defaultView?.getComputedStyle?.(tip);
        if (style?.display==='none' || style?.visibility==='hidden') continue;
        for (const element of [tip,...tip.querySelectorAll(selector)]) {
          if (bound.has(element) || [...bound.keys()].some(n=>n.contains(element))) continue;
          if (element.closest('[hidden],[data-d4-lexicon-native]') || element.querySelector(excluded)) continue;
          const source = text(element); if (!source || !/[A-Za-z]/.test(source)) continue;
          const named = element.matches('.d4t-title,.d4t-aspect-name') ? itemName(source) : null;
          const result = named ?? match(source);
          if(!translate(element,source,result) && element.matches('.d4t-title,.d4t-description,li'))
            remember(unmatched,source,{source:source.slice(0,3000),reason:'no-unique-current-client-text-match'},100);
        }
      }
    }
    return { scan, prune, restore() { for (const [node,s] of bound) restoreOne(node,s); },
      report() { return [...bound.values()].map(s=>s.record); },
      needsMercenaryDictionary() { return !mercenaries.length&&[...document.querySelectorAll(mercenarySelector)].some(mercenaryContext); },
      diagnostics() { return {recent:[...recent.values()],unmatched:[...unmatched.values()]}; } };
  }
  globalThis.D4LexiconNative = Object.freeze({create});
})();
