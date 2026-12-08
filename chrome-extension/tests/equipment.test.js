import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';import {parseHTML} from 'linkedom';
import '../src/terms.js';import '../src/tooltip.js';import '../src/template-match.js';
const terms=globalThis.D4LexiconTerms;
const affix={group:104,id:1184010,internalName:'legendary_rogue_104',category:'Affix',name:'쇠약의 독소의',englishName:'of Debilitating Toxins',stringList:{id:1184011},strings:{},
  descriptionEn:'You gain {c_random}[Affix_Value_1|1%|]{/c} Damage Reduction, and Poisoned enemies deal {c_number}[Affix."Static Value 0"|%|]{/c} less damage to you.',
  descriptionRaw:'피해 감소를 {c_random}[Affix_Value_1|1%|]{/c} 획득하고, 중독된 적이 플레이어에게 주는 피해가 {c_number}[Affix."Static Value 0"|%|]{/c} 감소합니다.'};
const item={group:73,id:123,internalName:'Test_Item',category:'Item',name:'테스트 신화 단검',englishName:'Example Mythic Dagger',descriptionRaw:'',strings:{}};
const gloves={...item,id:60369,internalName:'Gloves_Normal_Generic_001',name:'장갑',englishName:'Gloves'};
const payload=()=>({schema:1,build:{version:'3.3.0.74415'},terms:[affix,item,gloves],textPairs:[{source:affix.descriptionEn,target:affix.descriptionRaw,group:104,id:affix.id,tableId:1184011,label:'Desc'},{source:item.englishName,target:item.name,group:73,id:item.id,label:'Name'}]});
const files=['terms','tooltip','template-match','website-values','native-localizer','content'];const sources=await Promise.all(files.map(n=>readFile(new URL(`../src/${n}.js`,import.meta.url),'utf8')));
const equipment=`<section class="d4tools-wrapper"><div class="d4t-item"><div class="d4t-image-frame"><img id="image" src="gloves.png"></div><div class="d4t-body"><div class="d4t-slot">Gloves</div><div class="d4t-header"><span class="d4-color-legendary" id="aspect">Debilitating Toxins</span></div><ul><li class="d4t-number">Damage Reduction</li></ul></div></div><div class="d4t-item"><div class="d4t-body"><div class="d4t-header"><span class="d4-color-mythic" id="mythic">Example Mythic Dagger</span></div></div></div></section>`;
const effect=`You gain <span class="d4-color-number" id="value">20%</span><span class="d4-color-inactive"> [10.0 - 20.0]%</span> Damage Reduction, and Poisoned enemies deal <span class="d4-color-number">15%</span> less damage to you.`;
const popup=`<div class="d4t-GameTooltip d4t-tip-skill d4t-tip-legendary"><div class="d4t-top-icon-frame"><img id="tip-icon" src="aspect.png"></div><div class="d4t-title">Aspect of Debilitating Toxins</div><ul><li id="effect" class="d4t-list-star d4-color-legendary">${effect}</li></ul></div>`;
function setup(t,body=equipment+popup){const {document,window}=parseHTML(`<html><head></head><body>${body}</body></html>`);window.HTMLElement.prototype.getBoundingClientRect=()=>({width:200,height:100,left:0,top:0,right:200,bottom:100});const ctx=vm.createContext({document,window,location:{href:'https://maxroll.gg/d4/build-guides/test'},URL,setTimeout,clearTimeout,MutationObserver:window.MutationObserver,innerWidth:1000,innerHeight:800});sources.forEach(s=>vm.runInContext(s,ctx));t.after(()=>ctx.D4LexiconPage.restore());return{document,window,api:ctx.D4LexiconPage};}
test('Equipment headers localize before hover and preserve original graphics, stats and handlers',t=>{
  const {document,window,api}=setup(t,equipment),before=document.body.innerHTML,image=document.getElementById('image'),aspect=document.getElementById('aspect');let clicks=0;aspect.onclick=()=>clicks++;
  const result=api.apply(payload());assert.equal(result.localizedEquipmentNames,2);assert.equal(aspect.textContent,'쇠약의 독소의 위상');assert.equal(document.getElementById('mythic').textContent,item.name);assert.equal(document.querySelector('.d4t-number').textContent,'Damage Reduction');assert.equal(document.getElementById('image'),image);aspect.dispatchEvent(new window.Event('click'));assert.equal(clicks,1);
  assert.equal(api.report().equipmentNames[0].method,'equipment-short-affix-name');assert.equal(api.report().candidates.length,0,'No page IDs are invented');api.restore();assert.equal(document.body.innerHTML,before);
});
test('Debilitating Toxins tooltip retains the displayed roll and range while localizing title and effect',t=>{
  const {document,api}=setup(t),before=document.body.innerHTML,icon=document.getElementById('tip-icon'),range=document.querySelector('.d4-color-inactive');api.apply(payload());
  assert.equal(document.querySelector('.d4t-title').textContent,'쇠약의 독소의 위상');assert.equal(document.getElementById('effect').textContent,'피해 감소를 20% [10.0 - 20.0]% 획득하고, 중독된 적이 플레이어에게 주는 피해가 15% 감소합니다.');assert.equal(document.querySelector('.d4-color-inactive'),range);assert.equal(document.getElementById('tip-icon'),icon);api.restore();assert.equal(document.body.innerHTML,before);
});
test('full legendary item names require both a known item base and a uniquely translated affix',()=>{
  const match=terms.createItemNameMatcher(payload().terms);assert.equal(match('Gloves of Debilitating Toxins').text,'쇠약의 독소의 장갑');assert.equal(match('Unknown Thing of Debilitating Toxins'),null);
  assert.equal(match('Debilitating Toxins'),null,'Short names are only accepted inside Equipment affix headers');assert.equal(match('Debilitating Toxins','equipment-affix').text,'쇠약의 독소의 위상');
  const ambiguous=terms.createItemNameMatcher([...payload().terms,{...affix,id:999,name:'다른 위상의'}]);assert.equal(ambiguous('Debilitating Toxins','equipment-affix'),null);assert.equal(ambiguous('Gloves of Debilitating Toxins'),null);
});
test('prefix and possessive affix names compose without changing unrelated text',()=>{
  const match=terms.createItemNameMatcher([gloves,{...affix,id:22,internalName:'legendary_test',englishName:"Duelist's",name:'결투사'}]);assert.equal(match("Duelist's Gloves").text,'결투사의 장갑');assert.equal(match("Duelist's Aspect").text,'결투사의 위상');assert.equal(match('A discussion about Debilitating Toxins'),null);
});
test('Equipment rerenders and late tooltips are translated and reversible',async t=>{
  const {document,api}=setup(t,equipment);api.apply(payload());document.getElementById('aspect').innerHTML='<font>Debilitating Toxins</font>';
  const holder=document.createElement('div');holder.innerHTML=popup;document.body.append(holder);await new Promise(r=>setTimeout(r,150));assert.equal(document.getElementById('aspect').textContent,'쇠약의 독소의 위상');assert.match(document.getElementById('effect').textContent,/피해 감소를 20%/);
  document.getElementById('value').textContent='18%';await new Promise(r=>setTimeout(r,150));assert.match(document.getElementById('effect').textContent,/18% \[10.0 - 20.0\]%/);assert.doesNotMatch(document.getElementById('effect').textContent,/20% \[/);
  holder.remove();await new Promise(r=>setTimeout(r,150));assert.ok(api.report().recentTranslations.some(r=>r.source.includes('You gain')),'Evidence survives closing the hover');api.restore();assert.equal(document.getElementById('aspect').textContent,'Debilitating Toxins');
});
test('unrecognized conditions remain English and are included in a bounded diagnostic report',t=>{
  const {document,api}=setup(t,popup.replace('You gain','While Injured, you gain'));api.apply(payload());assert.match(document.getElementById('effect').textContent,/While Injured/);assert.ok(api.report().untranslatedTooltipParts.some(r=>r.source.includes('While Injured')));
});
test('ranges cannot replace arbitrary additional values or words in client formula slots',()=>{
  const match=globalThis.D4LexiconTemplates.matchPair;
  assert.equal(match(affix.descriptionEn,affix.descriptionRaw,'You gain 20% 30% Damage Reduction, and Poisoned enemies deal 15% less damage to you.'),null);
  assert.equal(match(affix.descriptionEn,affix.descriptionRaw,'You gain 20% [while injured] Damage Reduction, and Poisoned enemies deal 15% less damage to you.'),null);
});
