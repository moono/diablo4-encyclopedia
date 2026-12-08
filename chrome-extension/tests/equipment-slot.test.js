import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {parseHTML} from 'linkedom';

// This fragment was copied by the user from the live Equipment card on 2026-12-08.
const fixture=await readFile(new URL('./fixtures/equipment-slot.html',import.meta.url),'utf8');
const cowl={group:73,id:494989,internalName:'Helm_Unique_Rogue_001',category:'Item',name:'이름 없는 자의 머리쓰개',englishName:'Cowl of the Nameless',stringList:{id:942666},descriptionRaw:'',strings:{}};
const affix={group:104,id:1184010,internalName:'legendary_rogue_104',name:'쇠약의 독소의',englishName:'of Debilitating Toxins',stringList:{id:1184011},descriptionRaw:'',strings:{}};
const payload=()=>({schema:1,build:{version:'3.3.0.74415'},terms:[cowl,affix],textPairs:[]});
const sources=await Promise.all(['terms','tooltip','template-match','website-values','native-localizer','content'].map(n=>readFile(new URL(`../src/${n}.js`,import.meta.url),'utf8')));
function setup(t,body=fixture){
  const {document,window}=parseHTML(`<html><head></head><body>${body}</body></html>`);
  window.HTMLElement.prototype.getBoundingClientRect=()=>({width:200,height:100,left:0,top:0,right:200,bottom:100});
  const ctx=vm.createContext({document,window,location:{href:'https://maxroll.gg/d4/build-guides/test'},URL,setTimeout,clearTimeout,MutationObserver:window.MutationObserver,innerWidth:1000,innerHeight:800});
  sources.forEach(s=>vm.runInContext(s,ctx));t.after(()=>ctx.D4LexiconPage.restore());return {document,window,api:ctx.D4LexiconPage};
}
const title=document=>document.querySelector('[class*="equipment_Slot__title__"]');
const settle=()=>new Promise(r=>setTimeout(r,140));

test('user-provided Equipment card changes its name before hover and exactly restores the original HTML',t=>{
  const {document,window,api}=setup(t),before=document.body.innerHTML,name=title(document),classes=name.className;let hovers=0;
  name.addEventListener('mouseover',()=>hovers++);
  const result=api.apply(payload());assert.equal(name.textContent,cowl.name);assert.equal(result.localizedEquipmentNames,1);assert.equal(result.localizedTooltipParts,0);assert.equal(result.matched,0);assert.equal(hovers,0);
  assert.equal(name.className,classes);assert.equal(document.querySelector('[class*="equipment_Slot__subtitle__"]').textContent,'Mythic Unique Helm');
  assert.equal(api.report().equipmentNames[0].pageIdentity,'name-only');assert.equal(api.report().equipmentNames[0].structure,'equipment-slot-card');
  name.dispatchEvent(new window.Event('mouseover',{bubbles:true}));assert.equal(hovers,1);api.restore();assert.equal(document.body.innerHTML,before);
});

test('slot cards accept changed CSS hashes and a surrounding embed ID without losing icons, links or tooltip behavior',async t=>{
  const markup=fixture.replaceAll('R7gRA','newInfo').replaceAll('LbpTG','newTitle').replaceAll('z725L','newSubtitle').replace('equipment_Slot__title__newTitle d4-color-mythic','d4-color-mythic equipment_Slot__title__newTitle');
  const {document,window,api}=setup(t,`<section data-d4-id="planner-profile" data-d4-type="equipment"><a href="/d4/planner" id="card"><img id="icon" src="existing-cowl.png">${markup}</a></section>`);
  const before=document.body.innerHTML,card=document.getElementById('card'),icon=document.getElementById('icon');let clicks=0;
  card.addEventListener('click',()=>clicks++);card.addEventListener('mouseover',()=>{const tip=document.createElement('div');tip.className='d4t-GameTooltip';tip.innerHTML=`<img id="tip-icon" src="existing-tooltip.png"><div class="d4t-title">${cowl.englishName}</div><p>Unmatched effect 25%</p>`;document.body.append(tip);});
  api.apply(payload());assert.equal(title(document).textContent,cowl.name);assert.equal(document.getElementById('icon'),icon);assert.equal(card.getAttribute('href'),'/d4/planner');
  card.dispatchEvent(new window.Event('click'));assert.equal(clicks,1);card.dispatchEvent(new window.Event('mouseover'));await settle();
  assert.equal(document.querySelector('.d4t-title').textContent,cowl.name);assert.equal(document.querySelector('.d4t-GameTooltip p').textContent,'Unmatched effect 25%');assert.equal(document.getElementById('tip-icon').getAttribute('src'),'existing-tooltip.png');
  document.querySelector('.d4t-GameTooltip').remove();api.restore();assert.equal(document.body.innerHTML,before);
});

test('legendary slot-card short names use the same verified affix matcher as legacy equipment headers',t=>{
  const modern=fixture.replace('d4-color-mythic','d4-color-legendary').replace(cowl.englishName,'Debilitating Toxins').replace('Mythic Unique Helm','Legendary Chest Armor');
  const legacy='<div class="d4t-item"><div class="d4t-body"><div class="d4t-header"><span class="d4-color-legendary">Debilitating Toxins</span></div></div></div>';
  const {document,api}=setup(t,modern+legacy),before=document.body.innerHTML;api.apply(payload());assert.equal(api.status().localizedEquipmentNames,2);
  for(const node of document.querySelectorAll('.d4-color-legendary'))assert.equal(node.textContent,'쇠약의 독소의 위상');
  assert.equal(document.querySelector('[class*="equipment_Slot__subtitle__"]').textContent,'Legendary Chest Armor');api.restore();assert.equal(document.body.innerHTML,before);
});

test('set items and transfigured affix cards retain their distinct colors and verified names',t=>{
  const set={...cowl,id:2428643,internalName:'Talisman_Charm_Set_Rogue_05_05',name:'보이지 않는 자들의 베루',englishName:'Berú of the Sightless'};
  const transfigured={...affix,id:1199204,internalName:'legendary_barb_104',name:'대지격퇴자의',englishName:"Earthstriker's"};
  const markup=fixture.replace('d4-color-mythic','d4-color-set').replace(cowl.englishName,set.englishName)
    +fixture.replace('d4-color-mythic','d4-color-transfigured').replace(cowl.englishName,transfigured.englishName);
  const {document,api}=setup(t,markup),before=document.body.innerHTML,data=payload();data.terms.push(set,transfigured);api.apply(data);
  assert.equal(document.querySelector('.d4-color-set').textContent,set.name);assert.equal(document.querySelector('.d4-color-transfigured').textContent,'대지격퇴자의 위상');api.restore();assert.equal(document.body.innerHTML,before);
});

test('late cards, variant replacement and rarity changes update and restore the latest site text',async t=>{
  const {document,api}=setup(t,'<div id="cards"></div>');api.apply(payload());const cards=document.getElementById('cards');cards.innerHTML=fixture;await settle();assert.equal(title(document).textContent,cowl.name);
  cards.innerHTML=fixture.replace('LbpTG','differentHash').replace(cowl.englishName,'Debilitating Toxins').replace('d4-color-mythic','d4-color-legendary');await settle();assert.equal(title(document).textContent,'쇠약의 독소의 위상');assert.equal(api.status().localizedEquipmentNames,1);
  title(document).classList.replace('d4-color-legendary','d4-color-mythic');title(document).innerHTML='<span>Cowl of the </span><span>Nameless</span>';await settle();assert.equal(title(document).textContent,cowl.name);
  api.apply(payload());assert.equal(api.status().localizedEquipmentNames,1);api.restore();assert.equal(title(document).innerHTML,'<span>Cowl of the </span><span>Nameless</span>');
});

test('card matching leaves subtitles, lookalike class names, rich labels, explicit unknown IDs and ambiguous names untouched',t=>{
  const variants=[fixture.replaceAll('equipment_Slot__','not_equipment_Slot__'),fixture.replace('equipment_Slot__info__R7gRA','ordinary'),fixture.replace(cowl.englishName,`<img src="inside.png">${cowl.englishName}`),`<div class="d4-item" data-d4-id="999">${fixture}</div>`,fixture.replace('Cowl of the Nameless','Unknown Helm'),fixture.replace('equipment_Slot__title__LbpTG','equipment_Slot__subtitle__second')];
  const {document,api}=setup(t,variants.join('')),before=document.body.innerHTML;api.apply(payload());assert.equal(api.status().localizedEquipmentNames,0);assert.equal(document.body.innerHTML,before);api.restore();
  document.body.innerHTML=fixture;const ambiguous=payload();ambiguous.terms.push({...cowl,id:321,name:'다른 이름'});api.apply(ambiguous);assert.equal(title(document).textContent,cowl.englishName);assert.equal(api.status().localizedEquipmentNames,0);
});

test('card ownership is released when its role disappears and later page edits survive restore',async t=>{
  const {document,api}=setup(t);api.apply(payload());const name=title(document),info=name.parentElement;info.className='ordinary';await settle();assert.equal(name.textContent,cowl.englishName);assert.equal(api.status().localizedEquipmentNames,0);
  info.className='equipment_Slot__info__changed';await settle();assert.equal(name.textContent,cowl.name);name.textContent='New site label';api.restore();assert.equal(name.textContent,'New site label');
});
