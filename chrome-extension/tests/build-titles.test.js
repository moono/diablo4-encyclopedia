import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import {readFile} from 'node:fs/promises';import {parseHTML} from 'linkedom';import '../src/terms.js';import '../src/build-titles.js';
const fixture=await readFile(new URL('./fixtures/build-list-row.html',import.meta.url),'utf8');
const names=[
  [29,358761,'Rogue_Dash','Dash','질주'],[29,1690398,'Rogue_DanceOfKnives','Dance of Knives','칼날의 춤'],
  [29,357628,'Rogue_ShadowClone','Shadow Clone','복제된 그림자'],[29,292757,'Sorcerer_ChainLightning','Chain Lightning','연쇄 번개'],
  [73,494989,'Helm_Unique_Rogue_001','Cowl of the Nameless','이름 없는 자의 머리쓰개']
];
const payload=()=>({schema:1,build:{version:'3.3.0.74415'},terms:names.map(([group,id,internalName,englishName,name])=>({group,id,internalName,englishName,name,descriptionRaw:'',strings:{}})),
  textPairs:[['Rogue','도적'],['Sorcerer','원소술사']].flatMap(([source,target])=>['Male','Female'].map(gender=>({group:42,id:4118,tableId:4118,label:`PlayerClass${source}${gender}`,source,target})))});
const sources=await Promise.all(['terms','tooltip','template-match','website-values','build-titles','native-localizer','content'].map(n=>readFile(new URL(`../src/${n}.js`,import.meta.url),'utf8')));
const titleSelector='[class*="_BuildTableRow__title_"]',linkSelector='a[class*="_BuildTableRow__link_"]';
function setup(t,body=fixture,url='https://maxroll.gg/d4/build-guides'){
  const {document,window}=parseHTML(`<html><head></head><body>${body}</body></html>`);
  window.HTMLElement.prototype.getBoundingClientRect=()=>({width:200,height:100,left:0,top:0,right:200,bottom:100});
  const location={href:url},ctx=vm.createContext({document,window,location,URL,setTimeout,clearTimeout,MutationObserver:window.MutationObserver,innerWidth:1000,innerHeight:800});
  sources.forEach(s=>vm.runInContext(s,ctx));t.after(()=>ctx.D4LexiconPage.restore());return {document,window,location,api:ctx.D4LexiconPage};
}
const settle=()=>new Promise(r=>setTimeout(r,140));

test('user build-list row localizes its title and accessible names, preserving author, season, images, skills, link and follow action',t=>{
  const {document,window,api}=setup(t),before=document.body.innerHTML,title=document.querySelector(titleSelector),link=document.querySelector(linkSelector),button=document.querySelector('button');
  const media=[...document.body.querySelectorAll('img,svg,.d4-gametip')],markup=media.map(n=>n.outerHTML),cells=[...document.querySelectorAll('[class*="__subtitle_"],[class*="__middle_"],[class*="__tags_"],[class*="__date_"]')],text=cells.map(n=>n.innerHTML);
  let clicked=0,followed=0,hovered=0;link.onclick=()=>clicked++;button.onclick=()=>followed++;document.addEventListener('mouseover',()=>hovered++);
  const result=api.apply(payload());assert.equal(result.localizedBuildTitles,1);assert.equal(result.matched,0);assert.equal(hovered,0);
  assert.equal(title.textContent,'질주 도적 엔드게임 빌드 가이드');assert.equal(link.getAttribute('aria-label'),title.textContent);assert.equal(button.getAttribute('aria-label'),`Follow ${title.textContent}`);
  assert.equal(button.getAttribute('aria-pressed'),'false');assert.equal(button.title,'Follow and get notified on updates');
  assert.equal(link.getAttribute('href'),'/d4/build-guides/dash-rogue-guide');assert.ok(media.every(n=>n.isConnected));assert.deepEqual(media.map(n=>n.outerHTML),markup);assert.deepEqual(cells.map(n=>n.innerHTML),text);
  link.dispatchEvent(new window.Event('click'));button.dispatchEvent(new window.Event('click'));assert.equal(clicked,1);assert.equal(followed,1);
  const report=api.report().buildTitles[0];assert.equal(report.pageIdentity,'name-only');assert.equal(report.replacements[0].records[0].id,358761);
  assert.equal(report.replacements.at(-1).method,'extension-ui-label');api.restore();assert.equal(document.body.innerHTML,before);
});

test('build titles prefer whole longest names, preserve unknown wording and numbers, and translate cached classes and guide labels',()=>{
  const p=payload(),match=globalThis.D4LexiconBuildTitles.createMatcher(p.terms,p.textPairs);
  assert.equal(match('Dance of Knives Rogue Leveling Guide').text,'칼날의 춤 도적 레벨링 가이드');
  assert.equal(match('Chain Lightning Sorcerer Endgame Build Guide').text,'연쇄 번개 원소술사 엔드게임 빌드 가이드');
  assert.equal(match('Cowl of the Nameless & Shadow Clone Rogue Build Guide').text,'이름 없는 자의 머리쓰개 & 복제된 그림자 도적 빌드 가이드');
  assert.equal(match('NewAlias 2.0 Dashing / Dash Rogue Endgame Build Guide').text,'NewAlias 2.0 Dashing / 질주 도적 엔드게임 빌드 가이드');
  assert.equal(match('Rogue Leveling Build Guide').text,'도적 레벨링 빌드 가이드');assert.equal(match('Dash UnknownClass Build Guide'),null);assert.equal(match('Dash Rogue News'),null);
});

test('conflicting game names and class translations are not guessed, and a longer conflict blocks shorter subphrases',()=>{
  const p=payload();p.terms.push({...p.terms[2],id:9,name:'다른 복제'}, {...p.terms[0],id:10,englishName:'Clone',name:'단어 복제'});
  let match=globalThis.D4LexiconBuildTitles.createMatcher(p.terms,p.textPairs);assert.equal(match('Shadow Clone Rogue Build Guide').text,'Shadow Clone 도적 빌드 가이드');
  p.textPairs.push({...p.textPairs[0],target:'다른 직업'});match=globalThis.D4LexiconBuildTitles.createMatcher(p.terms,p.textPairs);assert.equal(match('Dash Rogue Build Guide'),null);
  assert.equal(globalThis.D4LexiconBuildTitles.createMatcher(payload().terms,[])('Dash Rogue Build Guide'),null);
});

test('title matching is restricted to the build-list table and valid guide links, not ordinary prose or guide detail pages',t=>{
  const {document,api,location}=setup(t);const cases=[fixture.replaceAll('_BuildTableRow_','not_BuildTableRow_'),fixture.replace('_BuildTableRow__identity_','_Other__identity_'),fixture.replace('href="/d4/build-guides/dash-rogue-guide"','href="https://other.example/d4/build-guides/dash-rogue-guide"'),fixture.replace('href="/d4/build-guides/dash-rogue-guide"','href="/d4/resources/example"'),`<div hidden>${fixture}</div>`];
  for(const body of cases){api.restore();document.body.innerHTML=body;const before=document.body.innerHTML;api.apply(payload());assert.equal(api.status().localizedBuildTitles,0);assert.equal(document.body.innerHTML,before);}
  api.restore();document.body.innerHTML=fixture;location.href='https://maxroll.gg/d4/build-guides/dash-rogue-guide';api.apply(payload());assert.equal(api.status().localizedBuildTitles,0);
  api.restore();location.href='https://maxroll.gg/d4/build-guides/?class=rogue';document.body.innerHTML=`<p>Dash Rogue Endgame Build Guide</p>${fixture}`;api.apply(payload());assert.equal(api.status().localizedBuildTitles,1);assert.equal(document.querySelector('p').textContent,'Dash Rogue Endgame Build Guide');
});

test('late filtering results and reused rows update without hover and restore the latest site title',async t=>{
  const {document,api}=setup(t,'<div id="rows"></div>');api.apply(payload());document.getElementById('rows').innerHTML=fixture.replaceAll('1o1f9','newhash');await settle();assert.equal(api.status().localizedBuildTitles,1);
  const title=document.querySelector(titleSelector),link=document.querySelector(linkSelector),button=document.querySelector('button');
  title.textContent='Dance of Knives Rogue Leveling Guide';link.href='/d4/build-guides/dance-of-knives-rogue-leveling-guide';link.setAttribute('aria-label',title.textContent);button.setAttribute('aria-label',`Follow ${title.textContent}`);await settle();
  assert.equal(title.textContent,'칼날의 춤 도적 레벨링 가이드');assert.equal(link.getAttribute('aria-label'),title.textContent);api.apply(payload());api.restore();assert.equal(title.textContent,'Dance of Knives Rogue Leveling Guide');assert.equal(link.getAttribute('aria-label'),title.textContent);
});

test('changed link targets and later site edits release translated titles without overwriting newer content',async t=>{
  const {document,api}=setup(t),title=document.querySelector(titleSelector),link=document.querySelector(linkSelector);api.apply(payload());link.href='/d4/resources/changed';await settle();assert.equal(title.textContent,'Dash Rogue Endgame Build Guide');assert.equal(api.status().localizedBuildTitles,0);
  link.href='/d4/build-guides/dash-rogue-guide';await settle();assert.equal(title.textContent,'질주 도적 엔드게임 빌드 가이드');title.textContent='New site title';link.setAttribute('aria-label','New accessible label');api.restore();assert.equal(title.textContent,'New site title');assert.equal(link.getAttribute('aria-label'),'New accessible label');
});

test('split title text remains reversible while rich embedded graphics in a title are left intact',t=>{
  const {document,api}=setup(t),title=document.querySelector(titleSelector);title.innerHTML='<span>Dash </span><span>Rogue Endgame Build Guide</span>';const before=document.body.innerHTML;api.apply(payload());assert.equal(title.textContent,'질주 도적 엔드게임 빌드 가이드');assert.equal(title.children.length,2);api.restore();assert.equal(document.body.innerHTML,before);
  title.innerHTML='<img src="inside-title.png">Dash Rogue Endgame Build Guide';const rich=document.body.innerHTML;api.apply(payload());assert.equal(api.status().localizedBuildTitles,0);assert.equal(document.body.innerHTML,rich);
});
