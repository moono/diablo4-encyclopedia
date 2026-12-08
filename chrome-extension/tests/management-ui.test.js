import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {parseHTML} from 'linkedom';import {IDBFactory} from 'fake-indexeddb';import {saveRecord,loadRecords} from '../src/cache.js';import {putReview} from '../src/review-store.js';
const record={schemaVersion:1,locale:'koKR',build:{version:'3.3.0.74415',buildKey:'a'.repeat(32)},extractedAt:'2026-12-04T08:00:00Z',power:{group:29,id:1690398,internalName:'Rogue_DanceOfKnives'},cacheKey:`${'a'.repeat(32)}:koKR:29:1690398`,name:'칼날의 춤',descriptionRaw:'피해 {D}',strings:{name:'칼날의 춤',desc:'피해 {D}'},stats:{},source:{}};
test('management page loads legacy cache, searches and cancels extraction without touching saved data',async()=>{
  globalThis.indexedDB=new IDBFactory();await saveRecord(record);
  const {document,window}=parseHTML(await readFile(new URL('../index.html',import.meta.url),'utf8'));globalThis.document=document;
  class Worker{constructor(){Worker.current=this;}postMessage(data){this.request=data;}terminate(){this.terminated=true;}}globalThis.Worker=Worker;
  await import('../src/app.js?management-test');
  assert.match(document.getElementById('status').textContent,/SHA-256 일치/);assert.equal(document.querySelectorAll('.record').length,1);
  assert.deepEqual([...document.querySelectorAll('#mode option')].map(n=>n.value),['catalog','single']);
  document.getElementById('query').value='not-present';document.getElementById('query').dispatchEvent(new window.Event('input'));assert.equal(document.querySelectorAll('.record').length,0);
  document.getElementById('query').value='1690398';document.getElementById('query').dispatchEvent(new window.Event('input'));assert.equal(document.querySelectorAll('.record').length,1);
  const folder=document.getElementById('folder');Object.defineProperty(folder,'files',{value:[{webkitRelativePath:'Diablo IV/Data/test'}]});folder.onchange();assert.equal(Worker.current.request.files[0].path,'Data/test');assert.equal(document.getElementById('choose').disabled,true);
  document.getElementById('cancel').onclick();assert.equal(Worker.current.terminated,true);assert.equal(document.getElementById('choose').disabled,false);assert.match(document.getElementById('status').textContent,/취소/);assert.equal((await loadRecords()).length,1);
});
test('review screen presents stored paragraphs without invoking an AI or sending a network request',async()=>{
  globalThis.indexedDB=new IDBFactory();const {document}=parseHTML(await readFile(new URL('../review.html',import.meta.url),'utf8'));globalThis.document=document;globalThis.location={href:'chrome-extension://test/review.html?id=test'};
  await putReview({id:'test',title:'검토 테스트',comparedAt:'2026-12-04T09:00:00Z',rows:[{id:'1',source:'Gain 25% damage.',current:'피해가 25% 증가합니다.',lockedTerms:[],segments:[{index:0,text:'피해가 25% 증가합니다.'}],audit:{passed:true,issues:[],requiresMeaningReview:false,meaningNote:'의미를 확인하세요.'}}]});
  await import('../src/review.js?review-ui-test');assert.equal(document.querySelectorAll('.comparison').length,1);assert.equal(document.querySelectorAll('textarea').length,1);assert.match(document.querySelector('.review-pass').textContent,/통과/);assert.match(document.querySelector('.note').textContent,/아직 연결되지/);
});

test('management lists and searches cached Mercenaries separately from keywords, without re-extraction or cache writes',async()=>{
  globalThis.indexedDB=new IDBFactory();
  const rows=[[1290665,'ShieldBearer','Raheir','라헤어'],[1408199,'BerserkerCrone','Varyana','바랴나'],[1422976,'CursedChild','Aldkin','앨드킨'],[1422982,'BountyHunter','Subo','수보']];
  const catalog={schemaVersion:2,locale:record.locale,build:record.build,extractedAt:record.extractedAt,cacheKey:`${record.build.buildKey}:koKR:catalog`,
    entries:[{...record.power,name:record.name,englishName:'Dance of Knives',descriptionRaw:record.descriptionRaw,strings:record.strings}],
    tables:[...rows.map(([id,role,english,korean])=>({group:42,id,internalName:`Actor_Mercenary_${role}`,strings:{Name:korean},englishStrings:{Name:english}})),
      {group:42,id:100,internalName:'SkillTags',strings:{Vulnerable_TagName:'취약'},englishStrings:{Vulnerable_TagName:'Vulnerable'}}],textPairs:[]};
  const saved=await saveRecord(catalog);
  const {document,window}=parseHTML(await readFile(new URL('../index.html',import.meta.url),'utf8'));globalThis.document=document;
  await import('../src/app.js?mercenary-search-test');
  const query=document.getElementById('query'),group=document.getElementById('group');
  const search=value=>{query.value=value;query.dispatchEvent(new window.Event('input'));};
  const select=value=>{for(const option of group.querySelectorAll('option'))option.selected=false;group.querySelector(`option[value="${value}"]`).selected=true;group.dispatchEvent(new window.Event('change'));};
  const displayed=()=>[...document.querySelectorAll('.record h3')].map(n=>n.textContent);
  assert.equal(group.querySelector('option[value="mercenary"]').textContent,'용병');
  assert.match(document.getElementById('count').textContent,/적용 가능 6개 · 용병 이름 4개 · 검색 6개/);
  for(const [input,expected] of [['Raheir','라헤어'],['바랴나','바랴나'],['ALDKIN','앨드킨'],['1422982','수보']]){search(input);assert.deepEqual(displayed(),[expected]);assert.equal(document.querySelector('.record .badge').textContent,'용병');}
  search('');select('mercenary');assert.deepEqual(displayed(),rows.map(r=>r[3]));assert.equal(document.getElementById('page').textContent,'1 / 1');
  assert.match(document.querySelector('.record .hint').textContent,/이름표 ID 1290665/);
  const detail=document.querySelector('.record details');detail.open=true;detail.dispatchEvent(new window.Event('toggle'));
  assert.match(detail.textContent,/Raheir → 라헤어/);assert.match(detail.textContent,/"stringListId": 1290665/);assert.doesNotMatch(detail.textContent,/게임 템플릿/);
  select('42');assert.deepEqual(displayed(),['취약']);select('29');assert.deepEqual(displayed(),['칼날의 춤']);
  select('mercenary');search('not-present');assert.equal(document.getElementById('empty').textContent,'검색 결과가 없습니다.');
  search('Aldkin');await document.getElementById('reload').onclick();assert.deepEqual(displayed(),['앨드킨']);assert.deepEqual(await loadRecords(),[saved]);
});

test('Mercenary filter distinguishes an old cache without names from an ordinary empty search',async()=>{
  globalThis.indexedDB=new IDBFactory();const saved=await saveRecord(record);
  const {document,window}=parseHTML(await readFile(new URL('../index.html',import.meta.url),'utf8'));globalThis.document=document;
  await import('../src/app.js?mercenary-old-cache-test');
  const group=document.getElementById('group');for(const option of group.querySelectorAll('option'))option.selected=false;group.querySelector('option[value="mercenary"]').selected=true;group.dispatchEvent(new window.Event('change'));
  assert.equal(document.querySelectorAll('.record').length,0);assert.equal(document.getElementById('empty').hidden,false);assert.match(document.getElementById('empty').textContent,/현재 캐시에 용병 이름이 없습니다/);assert.match(document.getElementById('count').textContent,/용병 이름 0개/);
  assert.deepEqual(await loadRecords(),[saved]);
});
