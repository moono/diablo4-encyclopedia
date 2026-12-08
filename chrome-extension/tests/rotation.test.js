import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {parseHTML} from 'linkedom';

// Exact outerHTML supplied by the user on 2026-12-08. No site scripts or images load.
const fixture=await readFile(new URL('./fixtures/rotation.html',import.meta.url),'utf8');
const names=[
  [786381,'Rogue_DarkShroud','Dark Shroud','어둠의 장막',1115525],
  [357628,'Rogue_ShadowClone','Shadow Clone','복제된 그림자',1118414],
  [794965,'Rogue_Stealth','Concealment','은신',1118076],
  [1690398,'Rogue_DanceOfKnives','Dance of Knives','칼날의 춤',1690397],
  [358508,'Rogue_PoisonImbue','Poison Imbuement','독 주입',1115367]
];
const payload=()=>({schema:1,build:{version:'3.3.0.74415'},
  terms:names.map(([id,internalName,englishName,name,tableId])=>({group:29,id,internalName,englishName,name,stringList:{id:tableId},descriptionRaw:'',strings:{}})),
  textPairs:names.map(([id,,source,target,tableId])=>({group:29,id,source,target,tableId,label:'Name'}))});
const sources=await Promise.all(['terms','tooltip','template-match','website-values','native-localizer','content'].map(n=>readFile(new URL(`../src/${n}.js`,import.meta.url),'utf8')));
const labelSelector='[class^="_Label_"]',buttonSelector='button[data-rotation-step]';
function setup(t,body=fixture){
  const {document,window}=parseHTML(`<html><head></head><body>${body}</body></html>`);
  window.HTMLElement.prototype.getBoundingClientRect=()=>({width:200,height:100,left:0,top:0,right:200,bottom:100});
  const ctx=vm.createContext({document,window,location:{href:'https://maxroll.gg/d4/build-guides/test'},URL,setTimeout,clearTimeout,MutationObserver:window.MutationObserver,innerWidth:1000,innerHeight:800});
  sources.forEach(s=>vm.runInContext(s,ctx));t.after(()=>ctx.D4LexiconPage.restore());return {document,window,api:ctx.D4LexiconPage};
}
const settle=()=>new Promise(r=>setTimeout(r,140));

test('user Rotation labels and accessible names localize on apply, preserving icons, lines, hints and button actions',t=>{
  const {document,window,api}=setup(t),before=document.body.innerHTML;
  const labels=[...document.querySelectorAll(labelSelector)],buttons=[...document.querySelectorAll(buttonSelector)];
  const preserved=[...document.body.querySelectorAll('.d4-gametip,svg,[class^="_Hint_"],[class^="_Node__number_"]')],markup=preserved.map(n=>n.outerHTML);
  const styled=[...document.body.querySelectorAll('[style]')],styles=styled.map(n=>n.getAttribute('style'));
  const controlAttrs=buttons.map(n=>[n.type,n.getAttribute('aria-pressed'),n.getAttribute('data-rotation-step'),n.className]);
  let clicks=0,hovers=0;buttons[0].addEventListener('click',()=>clicks++);document.addEventListener('mouseover',()=>hovers++);
  const status=api.apply(payload());assert.equal(status.localizedRotationNames,4);assert.equal(status.matched,5);assert.equal(status.renamed,0);assert.equal(hovers,0);
  assert.deepEqual(labels.map(n=>n.textContent),names.slice(0,4).map(n=>n[3]));assert.deepEqual(labels.map(n=>n.title),names.slice(0,4).map(n=>n[3]));
  assert.deepEqual(buttons.map(n=>n.getAttribute('aria-label')),names.slice(0,4).map((n,i)=>`${i+1}. ${n[3]}`));
  assert.deepEqual(preserved.map(n=>n.outerHTML),markup);assert.ok(preserved.every(n=>n.isConnected));assert.deepEqual(styled.map(n=>n.getAttribute('style')),styles);
  assert.deepEqual(buttons.map(n=>[n.type,n.getAttribute('aria-pressed'),n.getAttribute('data-rotation-step'),n.className]),controlAttrs);
  buttons[0].dispatchEvent(new window.Event('click'));assert.equal(clicks,1);
  const report=api.report();assert.equal(report.rotationNames.length,4);assert.ok(report.rotationNames.every(n=>n.pageIdentity==='typed-id'&&n.method==='rotation-typed-skill-id-and-label'));
  assert.equal(report.rotationNames[0].id,'Rogue_DarkShroud');assert.equal(report.rotationNames[0].records[0].id,786381);assert.equal(report.inlineNames.length,0);
  api.restore();assert.equal(document.body.innerHTML,before);
});

test('Rotation matching requires the observed structure, a unique typed skill marker and matching original name',t=>{
  const {document,api}=setup(t);
  const cases=[
    fixture.replaceAll('data-d4-id=', 'data-other-id='),
    fixture.replaceAll(/data-d4-id="[^"]+"/g,'data-d4-id="999999"'),
    fixture.replaceAll('class="d4-skill"','class="d4-item"'),
    fixture.replaceAll('_Canvas__inner_','_Other__inner_'),
    fixture.replaceAll('_Label_','not_Label_'),
    fixture.replaceAll('_Node_ncp9f','not_Node_ncp9f'),
    fixture.replaceAll('_PageIcon_','_OtherIcon_'),
    fixture.replaceAll('data-d4-icon="1"','data-d4-icon="0"'),
    fixture.replaceAll('<div class="_Label_', '<span>intervening content</span><div class="_Label_'),
    fixture.replaceAll('</button><div class="_Label_', '<span class="_PageIcon_x"><div class="d4-skill" data-d4-id="Rogue_DarkShroud" data-d4-icon="1"></div></span></button><div class="_Label_'),
    fixture.replaceAll('>Dark Shroud<','>Shadow Clone<').replaceAll('>Concealment<','>Shadow Clone<').replaceAll('>Dance of Knives<','>Shadow Clone<').replaceAll('data-d4-id="Rogue_ShadowClone"','data-d4-id="Rogue_DarkShroud"')
  ];
  for(const html of cases){api.restore();document.body.innerHTML=html;const before=document.body.innerHTML;api.apply(payload());assert.equal(api.status().localizedRotationNames,0);api.restore();assert.equal(document.body.innerHTML,before);}
});

test('ordinary names outside Rotation and icon-only weave never acquire skill labels',t=>{
  const {document,api}=setup(t,`<p>Dark Shroud and Shadow Clone</p><div class="_Label_other">Dark Shroud</div>${fixture}`);
  const weave=document.querySelector('[class^="_Weave_"]'),before=weave.innerHTML;api.apply(payload());
  assert.equal(document.querySelector('p').textContent,'Dark Shroud and Shadow Clone');assert.equal(document.querySelector('._Label_other').textContent,'Dark Shroud');assert.equal(weave.innerHTML,before);
});

test('late Rotation rendering, CSS hash changes and step reuse are localized without hover and remain reversible',async t=>{
  const {document,api}=setup(t,'<div id="rotation"></div>');api.apply(payload());
  document.getElementById('rotation').innerHTML=fixture.replaceAll('ncp9f','newbuild');await settle();assert.equal(api.status().localizedRotationNames,4);
  const button=document.querySelector(buttonSelector),label=button.nextElementSibling,marker=button.querySelector('.d4-skill');
  marker.setAttribute('data-d4-id','Rogue_ShadowClone');label.textContent='Shadow Clone';label.title='Shadow Clone';button.setAttribute('aria-label','1. Shadow Clone');button.setAttribute('data-rotation-step','loop:0');await settle();
  assert.equal(label.textContent,'복제된 그림자');assert.equal(label.title,'복제된 그림자');assert.equal(button.getAttribute('aria-label'),'1. 복제된 그림자');
  api.apply(payload());assert.equal(api.status().localizedRotationNames,4);api.restore();assert.equal(label.textContent,'Shadow Clone');assert.equal(label.title,'Shadow Clone');assert.equal(button.getAttribute('aria-label'),'1. Shadow Clone');assert.equal(button.getAttribute('data-rotation-step'),'loop:0');
});

test('changed ID, removed layout role and ambiguous current-cache IDs release stale Rotation text',async t=>{
  const {document,api}=setup(t),button=document.querySelector(buttonSelector),label=button.nextElementSibling,marker=button.querySelector('.d4-skill');
  api.apply(payload());marker.setAttribute('data-d4-id','Rogue_ShadowClone');await settle();assert.equal(label.textContent,'Dark Shroud');assert.equal(button.getAttribute('aria-label'),'1. Dark Shroud');
  marker.setAttribute('data-d4-id','Rogue_DarkShroud');await settle();assert.equal(label.textContent,'어둠의 장막');label.className='ordinary';await settle();assert.equal(label.textContent,'Dark Shroud');
  api.restore();document.body.innerHTML=fixture;const data=payload();data.terms.push({...data.terms[0],name:'충돌'});api.apply(data);assert.equal(document.querySelector(labelSelector).textContent,'Dark Shroud');assert.equal(api.status().localizedRotationNames,3);
});

test('only name-bearing title and aria attributes change, and later site edits are not lost on restore',async t=>{
  const {document,api}=setup(t),button=document.querySelector(buttonSelector),label=button.nextElementSibling;
  label.title='Custom hint 25%';button.setAttribute('aria-label','Custom step action');api.apply(payload());assert.equal(label.textContent,'어둠의 장막');assert.equal(label.title,'Custom hint 25%');assert.equal(button.getAttribute('aria-label'),'Custom step action');
  api.restore();label.title='Dark Shroud';button.setAttribute('aria-label','1. Dark Shroud');api.apply(payload());
  label.title='New hint 30%';button.setAttribute('aria-label','New accessible action');await settle();assert.equal(label.textContent,'어둠의 장막');
  label.textContent='Site replaced this label';api.restore();assert.equal(label.textContent,'Site replaced this label');assert.equal(label.title,'New hint 30%');assert.equal(button.getAttribute('aria-label'),'New accessible action');
});

test('original Rotation hover still opens a native skill tooltip with its image and displayed value intact',async t=>{
  const {document,window,api}=setup(t),marker=document.querySelector('.d4-skill');
  marker.addEventListener('mouseover',()=>{const tip=document.createElement('div');tip.className='d4t-GameTooltip';tip.innerHTML='<img id="tip-icon" src="original.png"><div class="d4t-title">Dark Shroud</div><p>Unmatched website effect 25%</p>';document.body.append(tip);});
  api.apply(payload());marker.dispatchEvent(new window.Event('mouseover',{bubbles:true}));await settle();
  assert.equal(document.querySelector('.d4t-title').textContent,'어둠의 장막');assert.equal(document.querySelector('.d4t-GameTooltip p').textContent,'Unmatched website effect 25%');assert.equal(document.getElementById('tip-icon').getAttribute('src'),'original.png');
  api.restore();assert.equal(document.querySelector('.d4t-title').textContent,'Dark Shroud');
});
