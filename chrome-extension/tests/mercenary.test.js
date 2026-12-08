import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import {readFile} from 'node:fs/promises';import {parseHTML} from 'linkedom';import {IDBFactory} from 'fake-indexeddb';
import {saveRecord,loadRecords} from '../src/cache.js';import '../src/terms.js';
// User-provided Mercenary markup, 2026-12-08. Only the Raheir card was supplied.
const fixture=await readFile(new URL('./fixtures/mercenary.html',import.meta.url),'utf8');
const tableRows=[
  [1290665,'ShieldBearer','Raheir','라헤어'],[1408199,'BerserkerCrone','Varyana','바랴나'],
  [1422976,'CursedChild','Aldkin','앨드킨'],[1422982,'BountyHunter','Subo','수보']
];
function record(){const build={version:'3.3.0.74415',buildKey:'a'.repeat(32)};return {
  schemaVersion:2,locale:'koKR',build,cacheKey:`${build.buildKey}:koKR:catalog`,extractedAt:'2026-12-08T00:00:00Z',
  entries:[{group:29,id:1690398,internalName:'Rogue_DanceOfKnives',name:'칼날의 춤',englishName:'Dance of Knives',descriptionRaw:'',strings:{}}],
  tables:tableRows.map(([id,role,source,target])=>({group:42,id,internalName:`Actor_Mercenary_${role}`,strings:{Name:target},englishStrings:{Name:source}})),
  textPairs:tableRows.map(([tableId,,source,target])=>({group:42,id:tableId,tableId,label:'Name',source,target}))
};}
const payload=(r=record())=>globalThis.D4LexiconTerms.makePayload([{record:r}]);
const sources=await Promise.all(['terms','tooltip','template-match','website-values','native-localizer','content'].map(n=>readFile(new URL(`../src/${n}.js`,import.meta.url),'utf8')));
const selector='[class*="mercenary_MercenaryButton__name__"]',iconSelector='[class*="mercenary_MercenaryButton__icon__"]';
function setup(t,body=fixture){const {document,window}=parseHTML(`<html><head></head><body>${body}</body></html>`);
  window.HTMLElement.prototype.getBoundingClientRect=()=>({width:200,height:100,left:0,top:0,right:200,bottom:100});
  const ctx=vm.createContext({document,window,location:{href:'https://maxroll.gg/d4/build-guides/test'},URL,setTimeout,clearTimeout,MutationObserver:window.MutationObserver,innerWidth:1000,innerHeight:800});
  sources.forEach(s=>vm.runInContext(s,ctx));t.after(()=>ctx.D4LexiconPage.restore());return {document,window,api:ctx.D4LexiconPage};}
const settle=()=>new Promise(r=>setTimeout(r,140));

test('user Mercenary card localizes on apply without hovering or replacing its portrait and original action',t=>{
  const {document,window,api}=setup(t),before=document.body.innerHTML,icon=document.querySelector(iconSelector),owner=icon.parentElement;let clicks=0,hovers=0;
  owner.addEventListener('click',()=>clicks++);owner.addEventListener('mouseover',()=>hovers++);const markup=icon.outerHTML;
  const status=api.apply(payload());assert.equal(status.localizedMercenaryNames,1);assert.equal(status.mercenaryDictionaryMissing,false);assert.equal(hovers,0);assert.equal(document.querySelector(selector).textContent,'라헤어');
  assert.equal(document.querySelector(iconSelector),icon);assert.equal(icon.outerHTML,markup);owner.dispatchEvent(new window.Event('click'));assert.equal(clicks,1);
  const result=api.report().mercenaryNames[0];assert.equal(result.method,'exact-mercenary-client-name');assert.equal(result.pageIdentity,'name-only');assert.equal(result.records[0].tableId,1290665);assert.equal(api.report().candidates.length,0);
  api.restore();assert.equal(document.body.innerHTML,before);
});

test('all four current-client names work with changed CSS hashes and keep ordinary prose and subtitles',t=>{
  const html=tableRows.map(([,role,name])=>fixture.replaceAll('Raheir',name).replaceAll('JnXwx',role).replaceAll('1D0Df','newHash')).join('');
  const {document,api}=setup(t,`<div data-d4-id="planner-profile">${html}<p>Raheir and Aldkin</p><span>Hired</span><div class="mercenary_MercenaryButton__name__orphan">Raheir</div></div>`),before=document.body.innerHTML;
  api.apply(payload());assert.deepEqual([...document.querySelectorAll(selector)].map(n=>n.textContent),['라헤어','바랴나','앨드킨','수보','Raheir']);assert.equal(document.querySelector('p').textContent,'Raheir and Aldkin');assert.equal(document.querySelector('span').textContent,'Hired');api.restore();assert.equal(document.body.innerHTML,before);
});

test('wrong component roles, hidden names, rich content and explicit unknown game IDs remain unchanged',t=>{
  const {document,api}=setup(t);const cases=[fixture.replaceAll('mercenary_','not_mercenary_'),fixture.replace('mercenary_MercenaryButton__JnXwx','ordinary'),fixture.replace('mercenary_MercenaryButton__icon__','other_icon__'),fixture.replace('>Raheir<','><img src="keep.png">Raheir<'),fixture.replace('>Raheir<',' data-d4-id="999">Raheir<'),`<div hidden>${fixture}</div>`,`<div class="d4-skill" data-d4-id="999">${fixture}</div>`];
  for(const html of cases){api.restore();document.body.innerHTML=html;const before=document.body.innerHTML;api.apply(payload());assert.equal(api.status().localizedMercenaryNames,0);assert.equal(document.body.innerHTML,before);}
});

test('late Mercenary cards, name changes and removed component roles update and restore the latest site text',async t=>{
  const {document,api}=setup(t,'<div id="list"></div>');api.apply(payload());document.getElementById('list').innerHTML=fixture;await settle();const name=document.querySelector(selector);assert.equal(name.textContent,'라헤어');
  name.textContent='Aldkin';await settle();assert.equal(name.textContent,'앨드킨');const owner=name.parentElement,oldClass=owner.className;owner.className='ordinary';await settle();assert.equal(name.textContent,'Aldkin');
  owner.className=oldClass;await settle();assert.equal(name.textContent,'앨드킨');api.apply(payload());api.restore();assert.equal(name.textContent,'Aldkin');
});

test('an old catalog signals missing Mercenary names without changing its other mappings or guessing from Power names',t=>{
  const {document,api}=setup(t,`${fixture}<span class="d4-skill" data-d4-id="Rogue_DanceOfKnives">Dance of Knives</span>`);const old=record();old.tables=[];old.textPairs=[];old.entries.push({...old.entries[0],id:999,internalName:'Fake',englishName:'Raheir',name:'다른 기술'});
  let status=api.apply(payload(old));assert.equal(status.mercenaryDictionaryMissing,true);assert.equal(status.localizedMercenaryNames,0);assert.equal(document.querySelector(selector).textContent,'Raheir');assert.equal(document.querySelector('.d4-skill').textContent,'칼날의 춤');
  status=api.apply(payload());assert.equal(status.mercenaryDictionaryMissing,false);assert.equal(status.localizedMercenaryNames,1);
});

test('Mercenary payload uses only current-build actor name tables and refuses conflicting or missing English names',()=>{
  const current=record();const older=record();older.build={version:'3.2.0.70000',buildKey:'b'.repeat(32)};older.tables[0].strings.Name='이전 이름';
  assert.equal(globalThis.D4LexiconTerms.makePayload([{record:older},{record:current}]).mercenaryNames[0].name,'라헤어');
  const removed=record();removed.tables=[];assert.equal(globalThis.D4LexiconTerms.makePayload([{record:older},{record:removed}]).mercenaryNames.length,0);
  current.tables.push({...current.tables[0],id:88,internalName:'Actor_Unrelated',strings:{Name:'잘못된 이름'}});assert.equal(payload(current).mercenaryNames.length,4);
  const factory=globalThis.D4LexiconTerms.createMercenaryNameMatcher;assert.equal(factory(payload(current).mercenaryNames)('Raheir').text,'라헤어');
  current.tables.push({...current.tables[0],id:99,strings:{Name:'충돌'}});assert.equal(factory(payload(current).mercenaryNames)('Raheir'),null);
  const koreanOnly=record();for(const table of koreanOnly.tables)table.englishStrings={};assert.equal(payload(koreanOnly).mercenaryNames.length,0);
});

test('adding Mercenary tables survives verified IndexedDB save and reopen without changing the database schema',async()=>{
  globalThis.indexedDB=new IDBFactory();const before=record();before.tables=[];before.textPairs=[];await saveRecord(before);assert.equal(globalThis.D4LexiconTerms.makePayload(await loadRecords()).mercenaryNames.length,0);
  const updated=record();await saveRecord(updated);const loaded=await loadRecords();assert.equal(loaded.length,1);assert.deepEqual(loaded[0].record.entries,before.entries);assert.equal(globalThis.D4LexiconTerms.makePayload(loaded).mercenaryNames.length,4);assert.deepEqual(await loadRecords(),loaded);
});

test('the original Mercenary hover can still create a native tooltip and its graphics and values remain intact',async t=>{
  const {document,window,api}=setup(t),owner=document.querySelector(selector).parentElement;
  owner.addEventListener('mouseover',()=>{const tip=document.createElement('div');tip.className='d4t-GameTooltip';tip.innerHTML='<img src="portrait.png"><div class="d4t-title">Raheir</div><p>Website condition 25%</p>';document.body.append(tip);});
  api.apply(payload());owner.dispatchEvent(new window.Event('mouseover'));await settle();assert.equal(document.querySelector('.d4t-title').textContent,'라헤어');assert.equal(document.querySelector('.d4t-GameTooltip p').textContent,'Website condition 25%');assert.equal(document.querySelector('img').getAttribute('src'),'portrait.png');
  api.restore();assert.equal(document.querySelector('.d4t-title').textContent,'Raheir');
});
