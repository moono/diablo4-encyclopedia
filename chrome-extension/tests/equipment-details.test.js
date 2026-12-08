import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import {readFile} from 'node:fs/promises';import {parseHTML} from 'linkedom';
import '../src/terms.js';
const fixture=await readFile(new URL('./fixtures/equipment-details.html',import.meta.url),'utf8');
const terms=[
  [1968550,'Rune_Condition_OnCastUltimateSkill','Zan','잔'],[2039679,'Rune_Effect_Spiritborn_Vortex','Kry','크라이'],
  [1999352,'Rune_Condition_OnMove','Bac','바크'],[2004805,'Rune_Effect_Druid_EarthenBulwark','Que','쿠에'],
  [2622269,'Talisman_Seal_MythicUnique_03','Seal of the Diamond Mind','다이아몬드 정신의 문장'],
  [2428643,'Talisman_Charm_Set_Rogue_05_05','Berú of the Sightless','보이지 않는 자들의 베루'],
  [2428637,'Talisman_Charm_Set_Rogue_05_02','Fer of the Sightless','보이지 않는 자들의 페르']
].map(([id,internalName,englishName,name])=>({group:73,id,internalName,englishName,name,descriptionRaw:'',strings:{}}));
const payload=()=>({schema:1,build:{version:'3.3.0.74415'},terms:structuredClone(terms),textPairs:[]});
const sources=await Promise.all(['terms','tooltip','template-match','website-values','native-localizer','content'].map(n=>readFile(new URL(`../src/${n}.js`,import.meta.url),'utf8')));
const runeSelector='[class*="equipment_Equipment__runeName__"]',talismanSelector='[class*="equipment_TalismanListItem__title__"]';
const examples=fixture.replace('>Zan<','>Bac<').replace('>Berú of the Sightless<','>Fer of the Sightless<');
function setup(t,body=examples){
  const {document,window}=parseHTML(`<html><head></head><body>${body}</body></html>`);
  window.HTMLElement.prototype.getBoundingClientRect=()=>({width:200,height:100,left:0,top:0,right:200,bottom:100});
  const ctx=vm.createContext({document,window,location:{href:'https://maxroll.gg/d4/build-guides/test'},URL,setTimeout,clearTimeout,MutationObserver:window.MutationObserver,innerWidth:1000,innerHeight:800});
  sources.forEach(s=>vm.runInContext(s,ctx));t.after(()=>ctx.D4LexiconPage.restore());return {document,window,api:ctx.D4LexiconPage};
}
const settle=()=>new Promise(r=>setTimeout(r,140));

test('Bac, Seal and Fer use observed footer structures and localize on apply without hover',t=>{
  const {document,window,api}=setup(t,`<a id="link" href="/d4/planner">${examples}</a>`),before=document.body.innerHTML;
  const media=[...document.body.querySelectorAll('[style]')],styles=media.map(n=>n.getAttribute('style')),names=[...document.querySelectorAll(`${runeSelector},${talismanSelector}`)],classes=names.map(n=>n.className);let hovered=0,clicked=0;
  document.addEventListener('mouseover',()=>hovered++);document.getElementById('link').onclick=()=>clicked++;
  const status=api.apply(payload());assert.equal(status.localizedEquipmentNames,4);assert.equal(status.localizedTooltipParts,0);assert.equal(status.matched,0);assert.equal(hovered,0);
  assert.deepEqual(names.map(n=>n.textContent),['바크','크라이','다이아몬드 정신의 문장','보이지 않는 자들의 페르']);
  assert.deepEqual([...document.body.querySelectorAll('[style]')],media);assert.deepEqual(media.map(n=>n.getAttribute('style')),styles);assert.deepEqual(names.map(n=>n.className),classes);
  document.getElementById('link').dispatchEvent(new window.Event('click'));assert.equal(clicked,1);assert.equal(document.getElementById('link').getAttribute('href'),'/d4/planner');
  const report=api.report();assert.equal(report.equipmentNames.filter(r=>r.structure==='equipment-runeword-name').length,2);assert.ok(report.equipmentNames.every(r=>r.pageIdentity==='name-only'));api.restore();assert.equal(document.body.innerHTML,before);
});

test('original saved footer names and changed CSS suffixes match without changing unrelated text',t=>{
  const changed=fixture.replaceAll('YSccc','newRune').replaceAll('2_6ew','newName').replaceAll('37CAu','newTitle').replaceAll('3TpYE','newItem');
  const {document,api}=setup(t,`<p>Bac costs 100 Offering; Seal of the Diamond Mind.</p>${changed}`),before=document.body.innerHTML;api.apply(payload());
  assert.deepEqual([...document.querySelectorAll(runeSelector)].map(n=>n.textContent),['잔','크라이']);assert.equal(document.querySelector('p').textContent,'Bac costs 100 Offering; Seal of the Diamond Mind.');api.restore();assert.equal(document.body.innerHTML,before);
});

test('rune and talisman name matching excludes other item families and conflicting current-client names',()=>{
  const factory=globalThis.D4LexiconTerms.createEquipmentDetailMatcher;
  const data=payload().terms;data.push({...data[2],id:900,internalName:'Weapon_Cosmetic_Example',name:'동명이인 장비'});
  let match=factory(data);assert.equal(match('Bac','rune').text,'바크');assert.equal(match('Bac','talisman'),null);assert.equal(match('Seal of the Diamond Mind','rune'),null);
  match=factory([...data,{group:73,id:2684195,internalName:'S15_Charm_Unique_HellfireTorch',englishName:'Hellfire Torch',name:'지옥불 횃불'}]);assert.equal(match('Hellfire Torch','talisman').text,'지옥불 횃불');
  match=factory([...data,{...data[2],id:901,name:'충돌하는 룬'}]);assert.equal(match('Bac','rune'),null);
});

test('seasonal reuse of rune-name markup, misleading classes and typed unknown IDs remain unchanged',t=>{
  const seasonal=examples.replace('equipment_Equipment__runeword__','equipment_Equipment__seasonal__');
  const {document,api}=setup(t,`<div class="d4-item" data-d4-id="999">${examples}</div>${seasonal}`),before=document.body.innerHTML;api.apply(payload());
  assert.equal(document.querySelectorAll(runeSelector)[0].textContent,'Bac');assert.equal([...document.querySelectorAll(runeSelector)].at(-2).textContent,'Bac');
  assert.equal(api.status().localizedEquipmentNames,2,'Only independent talisman list titles may change');api.restore();assert.equal(document.body.innerHTML,before);
  document.body.innerHTML=examples.replaceAll('equipment_','not_equipment_');const lookalike=document.body.innerHTML;api.apply(payload());assert.equal(api.status().localizedEquipmentNames,0);assert.equal(document.body.innerHTML,lookalike);
});

test('late footer renders, rune changes and role changes remain reversible without hover',async t=>{
  const {document,api}=setup(t,'<div id="footer"></div>');api.apply(payload());document.getElementById('footer').innerHTML=examples;await settle();assert.equal(document.querySelector(runeSelector).textContent,'바크');
  document.querySelector(runeSelector).textContent='Que';await settle();assert.equal(document.querySelector(runeSelector).textContent,'쿠에');
  const group=document.querySelector('[class*="equipment_Equipment__runeword__"]');group.className='equipment_Equipment__seasonal__changed';await settle();assert.equal(document.querySelector(runeSelector).textContent,'Que');
  group.className='equipment_Equipment__runeword__changed';await settle();assert.equal(document.querySelector(runeSelector).textContent,'쿠에');api.apply(payload());api.restore();assert.equal(document.querySelector(runeSelector).textContent,'Que');
});

test('existing native rune hover still localizes its title and preserves the displayed effect',async t=>{
  const {document,window,api}=setup(t);document.querySelector(runeSelector).parentElement.addEventListener('mouseover',()=>{
    const tip=document.createElement('div');tip.className='d4t-GameTooltip';tip.innerHTML='<img id="tip-icon" src="rune.png"><div class="d4t-title">Bac</div><p>Travel 50 meters.</p>';document.body.append(tip);
  });
  const data=payload();data.textPairs.push({source:'Travel [distance] meters.',target:'[distance]미터 이동합니다.',group:73,id:1999352,tableId:1999351,label:'Description'});
  api.apply(data);document.querySelector(runeSelector).parentElement.dispatchEvent(new window.Event('mouseover'));await settle();assert.equal(document.querySelector('.d4t-title').textContent,'바크');assert.equal(document.querySelector('.d4t-GameTooltip p').textContent,'50미터 이동합니다.');assert.equal(document.getElementById('tip-icon').getAttribute('src'),'rune.png');
  api.restore();assert.equal(document.querySelector('.d4t-title').textContent,'Bac');assert.equal(document.querySelector('.d4t-GameTooltip p').textContent,'Travel 50 meters.');
});
