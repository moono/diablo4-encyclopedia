import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';import {parseHTML} from 'linkedom';import {eligibleFrames} from '../src/frame-routing.js';
const names=['terms.js','tooltip.js','template-match.js','website-values.js','native-localizer.js','content.js','review-guards.js','review-page.js'];
const sources=await Promise.all(names.map(n=>readFile(new URL(`../src/${n}`,import.meta.url),'utf8')));
function setup(t,html){const {document,window}=parseHTML(`<!doctype html><html><head><title>Guide</title></head><body>${html}</body></html>`);window.HTMLElement.prototype.getBoundingClientRect=()=>({left:100,top:100,right:300,bottom:200,width:200,height:100});const context=vm.createContext({document,window,location:{href:'https://maxroll.gg/d4/build-guides/test'},URL,crypto,setTimeout,clearTimeout,MutationObserver:window.MutationObserver,innerWidth:1200,innerHeight:800});sources.forEach(s=>vm.runInContext(s,context));t.after(()=>context.D4LexiconPage.restore());return {document,window,context};}
const payload={schema:1,build:{version:'3.3.0.74415'},terms:[{group:104,id:100,internalName:'Affix_Test',category:'Affix',name:'예시의 위상',englishName:'Aspect of Example',descriptionRaw:'피해 [V|%|]',strings:{}}],textPairs:[
  {source:'Example',target:'예시',group:104,id:100,tableId:1,label:'Name'},
  {source:'Gain [V|%|] Damage Reduction.',target:'피해 감소를 [V|%|] 획득합니다.',group:104,id:100,tableId:1,label:'Desc'},
  {source:'Vulnerable',target:'취약',group:42,id:200,tableId:200,label:'Vulnerable'}]};
test('item and planner native tooltips translate exact client text while keeping every original node',async t=>{
  const {document,window,context}=setup(t,'<canvas id="board"></canvas><div class="d4t-GameTooltip"><div class="d4t-top-icon-frame" style="background:url(icon.png)"><img id="icon" src="icon.png"></div><div class="d4t-title">Example</div><ul><li id="effect">Gain <span class="d4-color-number">25%</span> Damage Reduction.</li></ul><button id="control">Original control</button></div>');
  const before=document.body.innerHTML,canvas=document.getElementById('board'),icon=document.getElementById('icon'),span=document.querySelector('.d4-color-number');let clicks=0;document.getElementById('control').onclick=()=>clicks++;
  context.D4LexiconPage.apply(structuredClone(payload));assert.equal(document.querySelector('.d4t-title').textContent,'예시');assert.equal(document.getElementById('effect').textContent,'피해 감소를 25% 획득합니다.');assert.equal(document.querySelector('.d4-color-number'),span);assert.equal(document.getElementById('icon'),icon);assert.equal(document.getElementById('board'),canvas);
  document.getElementById('control').dispatchEvent(new window.Event('click'));assert.equal(clicks,1);
  const report=context.D4LexiconPage.report();assert.equal(report.tooltipParts.length,2);assert.equal(report.tooltipParts[0].method,'exact-bilingual-client-template');context.D4LexiconPage.restore();assert.equal(document.body.innerHTML,before);
});
test('original site value updates replace translated values, and unknown new prose is restored',async t=>{
  const {document,context}=setup(t,'<div class="d4t-GameTooltip"><div class="d4t-description">Gain <span id="n">25%</span> Damage Reduction.</div></div>');context.D4LexiconPage.apply(structuredClone(payload));
  document.getElementById('n').textContent='30%';await new Promise(r=>setTimeout(r,150));assert.match(document.querySelector('.d4t-description').textContent,/30%/);assert.doesNotMatch(document.querySelector('.d4t-description').textContent,/25%/);
  document.querySelector('.d4t-description').textContent='Unrecognized effect, do not guess 99%.';await new Promise(r=>setTimeout(r,150));assert.equal(document.querySelector('.d4t-description').textContent,'Unrecognized effect, do not guess 99%.');
});
test('native graphics inside a rich sentence are never removed by text-template matching',t=>{
  const {document,context}=setup(t,'<div class="d4t-GameTooltip"><p>Gain <img id="inline" src="icon.png">25% Damage Reduction.</p></div>');const img=document.getElementById('inline'),before=document.body.innerHTML;context.D4LexiconPage.apply(structuredClone(payload));assert.equal(img,document.getElementById('inline'));assert.equal(document.querySelector('p').textContent,'Gain 25% Damage Reduction.');context.D4LexiconPage.restore();assert.equal(document.body.innerHTML,before);
});
test('same-origin frame routing uses eligible frame IDs and falls back without requesting hosts',async()=>{
  const calls=[],chrome={scripting:{executeScript:async args=>{calls.push(args);return [{frameId:0,result:true},{frameId:3,result:true},{frameId:4,result:false}];}}};assert.deepEqual(await eligibleFrames(chrome,10),{frameIds:[0,3],limited:false});assert.equal(calls[0].target.allFrames,true);
  let n=0;const limited={scripting:{executeScript:async args=>{if(n++===0)throw new Error('Missing host permission');assert.deepEqual(args.target.frameIds,[0]);return [{frameId:0,result:true}];}}};assert.deepEqual(await eligibleFrames(limited,10),{frameIds:[0],limited:true});
});
test('paragraph comparison preserves terms, images and links during edit and undo',t=>{
  const {document,context}=setup(t,'<main><p>While Healthy, gain 25% damage with <span data-d4-id="1">Skill</span> for 3 seconds. <img src="a.png"><a href="/d4/a">Guide</a></p></main>');const api=context.D4GuideReview,p=document.querySelector('p'),img=document.querySelector('img'),link=document.querySelector('a');api.capture();
  p.firstChild.data='건강 상태에서 피해가 25% 증가하며 ';p.querySelector('span').textContent='기술';p.querySelector('span').nextSibling.data=' 효과는 3초 동안 유지됩니다. ';
  const before=p.innerHTML,review=api.compare(),row=review.rows[0];assert.equal(row.audit.passed,true);assert.equal(row.audit.requiresMeaningReview,true);
  const values=row.segments.map(s=>s.text.replace('증가하며','증가합니다.'));api.apply({session:review.session,comparison:review.comparison,edits:[{id:row.id,values}]});assert.match(p.textContent,/증가합니다/);assert.equal(document.querySelector('img'),img);assert.equal(document.querySelector('a'),link);assert.equal(link.getAttribute('href'),'/d4/a');assert.equal(p.querySelector('span').textContent,'기술');api.restore();assert.equal(p.innerHTML,before);
});
test('paragraph edits reject changed numbers, wrong session and changed live DOM without partial writes',t=>{
  const {document,context}=setup(t,'<main><p>Gain 25% damage for 3 seconds.</p><p>Gain 40% speed for 5 seconds.</p></main>');const api=context.D4GuideReview;api.capture();const r=api.compare(),before=document.body.innerHTML;
  const edits=r.rows.map(row=>({id:row.id,values:row.segments.map(s=>s.text.replace('Gain','You gain'))}));edits[1].values[0]=edits[1].values[0].replace('40%','99%');assert.throws(()=>api.apply({session:r.session,comparison:r.comparison,edits}),/숫자/);assert.equal(document.body.innerHTML,before);
  assert.throws(()=>api.apply({session:'wrong',comparison:r.comparison,edits:[]}),/페이지/);document.querySelector('p').firstChild.data='New website text';assert.throws(()=>api.apply({session:r.session,comparison:r.comparison,edits:[edits[0]]}),/변경/);
});
test('comparison detects removed paragraphs and rejects stale comparison revisions',t=>{
  const {document,context}=setup(t,'<main><p>Gain 25% damage for 3 seconds.</p></main>');const api=context.D4GuideReview;api.capture();const old=api.compare();api.compare();assert.throws(()=>api.apply({session:old.session,comparison:old.comparison,edits:[]}),/페이지/);document.querySelector('p').remove();assert.equal(api.compare().rows[0].stale,true);
});
test('review checks normalize units but retain signs, counts and meaning-review status',t=>{
  const {context}=setup(t,'');const check=context.D4LexiconReviewGuards.check;
  assert.equal(check('Gain +25% for 3 seconds.','3초 동안 +25% 증가합니다.').passed,true);
  assert.equal(check('Gain 25% for 3 seconds.','3분 동안 25% 증가합니다.').passed,false);
  assert.equal(check('Gain +25%.','25% 증가합니다.').passed,false);
  assert.equal(check('Only while Healthy, gain 25%.','건강 상태에서만 25% 증가합니다.').requiresMeaningReview,true);
  assert.equal(check('Gain 25%.','25% 증가합니다.',['칼날의 춤']).passed,false);
});
