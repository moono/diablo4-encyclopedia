import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {parseHTML} from 'linkedom';

// Article embed structure read from the saved Maxroll bundle, never executed.
const cowl={group:73,id:494989,internalName:'Helm_Unique_Rogue_001',category:'Item',name:'이름 없는 자의 머리쓰개',englishName:'Cowl of the Nameless',stringList:{id:942666},descriptionRaw:'',strings:{}};
const dagger={...cowl,id:123,internalName:'Test_Dagger',name:'테스트 단검',englishName:'Example Dagger'};
const affix={group:104,id:1184010,internalName:'legendary_rogue_104',name:'쇠약의 독소의',englishName:'of Debilitating Toxins',descriptionRaw:'',strings:{}};
const payload=()=>({schema:1,build:{version:'3.3.0.74415'},terms:[cowl,{...cowl,id:2589688,internalName:'Talisman_Charm_Unique_Helm_Unique_Rogue_001'},dagger,affix],textPairs:[]});
const sources=await Promise.all(['terms','tooltip','template-match','website-values','native-localizer','content'].map(n=>readFile(new URL(`../src/${n}.js`,import.meta.url),'utf8')));
const rich=(attrs='',name=cowl.englishName)=>`<span class="d4-item" id="term" ${attrs}><span class="d4-gametip"><span class="d4t-sprite-icon"><img id="icon" src="existing.png"></span>‍<span id="label" class="d4-color-unique">${name}</span></span></span>`;
function setup(t,body){
  const {document,window}=parseHTML(`<html><head></head><body>${body}</body></html>`);
  window.HTMLElement.prototype.getBoundingClientRect=()=>({width:200,height:100,left:0,top:0,right:200,bottom:100});
  const ctx=vm.createContext({document,window,location:{href:'https://maxroll.gg/d4/build-guides/test'},URL,setTimeout,clearTimeout,MutationObserver:window.MutationObserver,innerWidth:1000,innerHeight:800});
  sources.forEach(s=>vm.runInContext(s,ctx));t.after(()=>ctx.D4LexiconPage.restore());return {document,window,api:ctx.D4LexiconPage,terms:ctx.D4LexiconTerms};
}
const settle=()=>new Promise(r=>setTimeout(r,140));

test('ID-less Cowl article embed localizes on apply without hovering, changing prose or replacing media',t=>{
  const {document,window,api}=setup(t,`<p>Use <a id="link" href="/d4/planner">${rich()}</a> while above 35% Life.</p>`);
  const original=document.body.innerHTML,icon=document.getElementById('icon'),link=document.getElementById('link'),term=document.getElementById('term');let hovers=0,clicks=0;
  term.addEventListener('mouseover',()=>hovers++);link.addEventListener('click',()=>clicks++);
  const result=api.apply(payload());assert.equal(hovers,0);assert.equal(result.localizedInlineNames,1);assert.equal(result.localizedTooltipParts,0);assert.equal(result.matched,0);
  assert.equal(document.getElementById('label').textContent,cowl.name);assert.equal(document.querySelector('p').textContent,`Use ‍${cowl.name} while above 35% Life.`);
  assert.equal(document.getElementById('icon'),icon);assert.equal(link.getAttribute('href'),'/d4/planner');term.dispatchEvent(new window.Event('mouseover',{bubbles:true}));link.dispatchEvent(new window.Event('click'));assert.equal(hovers,1);assert.equal(clicks,1);
  const report=api.report();assert.equal(report.inlineNames[0].pageIdentity,'name-only');assert.equal(report.inlineNames[0].method,'exact-item-name');assert.equal(report.inlineNames[0].records.length,2);assert.equal(report.candidates.length,0);
  api.restore();assert.equal(document.body.innerHTML,original);
});

test('plain typed item and affix labels change before hydration; arbitrary body text and other namespaces do not',t=>{
  const {document,api}=setup(t,`<span class="d4-item" id="plain">${cowl.englishName}</span><span class="d4-mythic" id="mythic">${cowl.englishName}</span><span class="d4-affix" id="affix">Aspect of Debilitating Toxins</span><p id="prose">${cowl.englishName}</p><span class="d4-skill" id="skill">${cowl.englishName}</span><span class="d4-affix" id="wrong">${cowl.englishName}</span><span class="d4-item" id="wrong-item">Aspect of Debilitating Toxins</span>`);
  const original=document.body.innerHTML;api.apply(payload());for(const id of ['plain','mythic'])assert.equal(document.getElementById(id).textContent,cowl.name);assert.equal(document.getElementById('affix').textContent,'쇠약의 독소의 위상');
  for(const id of ['prose','skill','wrong'])assert.equal(document.getElementById(id).textContent,cowl.englishName);assert.equal(document.getElementById('wrong-item').textContent,'Aspect of Debilitating Toxins');api.restore();assert.equal(document.body.innerHTML,original);
});

test('unknown game IDs, ambiguous names and icon-only labels stay untouched',t=>{
  const {document,api}=setup(t,rich('data-d4-id="999"')+`<span class="d4-item" id="ambiguous">Example Dagger</span><span class="d4-item" id="icon-only"><span class="d4-gametip d4t-icon-only"><img src="only.png"></span></span><span class="d4-item" id="unknown">Unlisted Helm</span>`);
  const original=document.body.innerHTML,data=payload();data.terms.push({...dagger,id:456,name:'다른 이름'});api.apply(data);assert.equal(api.status().localizedInlineNames,0);assert.equal(document.body.innerHTML,original);api.restore();
});

test('planner profile-local IDs never become game IDs, even on a numeric collision',t=>{
  const {document,api,terms}=setup(t,rich(`data-d4-id="${dagger.id}" data-d4-profile="example"`));const original=document.body.innerHTML;
  assert.equal(terms.resolve(document.getElementById('term'),payload().terms).reason,'profile-local-item-id');
  const result=api.apply(payload());assert.equal(result.matched,0);assert.equal(result.localizedInlineNames,1);assert.equal(document.getElementById('label').textContent,cowl.name);assert.equal(api.report().candidates[0].target,null);api.restore();assert.equal(document.body.innerHTML,original);
});

test('late article embeds and repeated name updates localize without a hover and restore latest site text',async t=>{
  const {document,api}=setup(t,'<div id="article"></div>');api.apply(payload());document.getElementById('article').innerHTML=rich();await settle();assert.equal(document.getElementById('label').textContent,cowl.name);
  document.getElementById('label').innerHTML='<font>Example </font><font>Dagger</font>';await settle();assert.equal(document.getElementById('label').textContent,dagger.name);
  api.apply(payload());assert.equal(document.getElementById('label').textContent,dagger.name);api.restore();assert.equal(document.getElementById('label').innerHTML,'<font>Example </font><font>Dagger</font>');
});

test('name-only ownership releases before a real ID binding and when the site changes to an unknown ID',async t=>{
  const {document,api}=setup(t,rich());api.apply(payload());const term=document.getElementById('term');term.setAttribute('data-d4-id',String(cowl.id));await settle();
  assert.equal(api.status().matched,1);assert.equal(api.status().localizedInlineNames,0);assert.equal(document.getElementById('label').textContent,cowl.name);
  api.restore();assert.equal(document.getElementById('label').textContent,cowl.englishName);term.removeAttribute('data-d4-id');api.apply(payload());term.setAttribute('data-d4-id','999');await settle();assert.equal(document.getElementById('label').textContent,cowl.englishName);assert.equal(api.status().localizedInlineNames,0);
});

test('name-only binding is removed when the item marker disappears and never overwrites a later site edit',async t=>{
  const {document,api}=setup(t,rich());api.apply(payload());document.getElementById('term').className='ordinary';await settle();assert.equal(document.getElementById('label').textContent,cowl.englishName);
  document.getElementById('term').className='d4-item';await settle();assert.equal(document.getElementById('label').textContent,cowl.name);document.getElementById('label').textContent='New site name';api.restore();assert.equal(document.getElementById('label').textContent,'New site name');
});

test('original hover can still create an item tooltip after its article name is localized',async t=>{
  const {document,window,api}=setup(t,rich());const term=document.getElementById('term');term.addEventListener('mouseover',()=>{const tip=document.createElement('div');tip.className='d4t-GameTooltip';tip.innerHTML=`<img id="tip-icon" src="cowl.png"><div class="d4t-title">${cowl.englishName}</div><p>Unmatched effect 25%</p>`;document.body.append(tip);});
  api.apply(payload());term.dispatchEvent(new window.Event('mouseover',{bubbles:true}));await settle();assert.equal(document.querySelector('.d4t-title').textContent,cowl.name);assert.equal(document.querySelector('.d4t-GameTooltip p').textContent,'Unmatched effect 25%');assert.equal(document.getElementById('tip-icon').getAttribute('src'),'cowl.png');api.restore();assert.equal(document.querySelector('.d4t-title').textContent,cowl.englishName);
});
