import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { parseHTML } from 'linkedom';
import '../src/terms.js';

const terms = globalThis.D4LexiconTerms;
const sources = await Promise.all(['terms.js', 'tooltip.js', 'template-match.js', 'website-values.js', 'native-localizer.js', 'content.js'].map(file => readFile(new URL(`../src/${file}`, import.meta.url), 'utf8')));
const record = (version = '3.3.0.74415', key = 'a'.repeat(32), when = '2026-12-04T08:00:00.000Z') => ({
  schemaVersion: 1, locale: 'koKR', build: { version, buildKey: key }, extractedAt: when,
  power: { group: 29, id: 1690398, internalName: 'Rogue_DanceOfKnives' }, name: '칼날의 춤',
  descriptionRaw: '{c_label}소모:{/c_label} 초당 {Resource Cost}\n{if:SF_58}3점: [{SF_57}*100|%+|] {payload:DAMAGE}{else}조건 없음{/if}',
  strings: { Mod0_Name: '강화 예시', Mod0_Description: '{if:Mod.UpgradeB}피해 {payload:UPGRADEB_DAMAGE}{/if}' }
});
const payload = () => terms.makePayload([{ record: record() }]);
const sample = `<p id="paragraph">조건을 충족하면 35% 증가: <a id="link" href="/d4/planner"><span id="numeric" class="d4-skill" data-d4-id="1690398" data-d4-text="Dance of Knives"><span class="d4-gametip"><span class="d4t-sprite-icon"><img id="icon" src="/existing-icon.png"></span>‍<span class="d4t-skill-name">Dance of Knives</span></span></span></a> 동안 유지됩니다.</p>
<span id="internal" class="d4-skill" data-d4-id="Rogue_DanceOfKnives">칼의 춤</span>
<span id="modifier" class="d4-skill-mod" data-d4-id="Rogue_DanceOfKnives" data-d4-index="4">Fan of Knives</span>
<span id="item" class="d4-item" data-d4-id="1690398">A different namespace</span>
<span id="unknown" class="d4-skill" data-d4-id="123">Unknown Skill</span>
<span id="unmarked">Dance of Knives</span>`;
function setup(t, body = sample, href = 'https://maxroll.gg/d4/build-guides/example') {
  const { window, document } = parseHTML(`<!doctype html><html><head></head><body>${body}</body></html>`);
  window.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 100, top: 200, right: 300, bottom: 220, width: 200, height: 20 });
  const context = vm.createContext({ window, document, location: { href }, URL, setTimeout, clearTimeout,
    MutationObserver: window.MutationObserver, innerWidth: 1200, innerHeight: 800 });
  sources.forEach(source => vm.runInContext(source, context));
  t.after(() => context.D4LexiconPage.restore());
  return { window, document, api: context.D4LexiconPage };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 130));

test('game terms inside accordion buttons retain button behavior and avoid nested tab stops',t=>{
  const {document,window,api}=setup(t,'<button id="accordion"><span class="d4-skill" data-d4-id="1690398">Dance of Knives</span></button>');
  const before=document.body.innerHTML,button=document.getElementById('accordion');let clicked=0;button.onclick=()=>clicked++;
  api.apply(payload());assert.equal(button.textContent,'칼날의 춤');assert.equal(button.querySelector('span').hasAttribute('tabindex'),false);
  button.dispatchEvent(new window.Event('click'));assert.equal(clicked,1);api.restore();assert.equal(document.body.innerHTML,before);
});

test('page scope permits only HTTPS Maxroll D4 paths', () => {
  for (const url of ['https://maxroll.gg/d4/build-guides/a', 'https://www.maxroll.gg/d4/planner']) assert.equal(terms.isSupportedPage(url), true);
  for (const url of ['http://maxroll.gg/d4/a', 'https://maxroll.gg.attacker.test/d4/a', 'https://maxroll.gg/d3/a', 'https://evil.test/#https://maxroll.gg/d4/', 'https://maxroll.gg:8443/d4/a', 'file:///test.html']) assert.equal(terms.isSupportedPage(url), false);
});
test('cache selection uses the newest game build without mixing builds', () => {
  const old = record('3.2.4.74043', 'b'.repeat(32), '2099-01-01T00:00:00Z');
  const current = record();
  const result = terms.makePayload([{ record: old }, { record: current }, { record: { ...current, locale: 'enUS' } }]);
  assert.equal(result.build.version, '3.3.0.74415'); assert.equal(result.terms.length, 1);
  assert.equal(terms.makePayload([]).terms.length, 0);
});
test('matching respects Power namespace and rejects unverified modifiers or approximate IDs', () => {
  const { document } = parseHTML(`<html><body>${sample}<span id="suffix" class="d4-skill" data-d4-id="Rogue_DanceOfKnives:5"></span><span id="index" class="d4-skill" data-d4-id="1690398" data-d4-index="0"></span></body></html>`);
  for (const id of ['numeric', 'internal']) assert.equal(terms.matchTerm(document.getElementById(id), payload().terms)?.id, 1690398);
  for (const id of ['modifier', 'item', 'unknown', 'unmarked', 'suffix', 'index']) assert.equal(terms.matchTerm(document.getElementById(id), payload().terms), null);
});
test('display formatting preserves numbers and every formula/conditional token', () => {
  assert.equal(terms.readable(record().descriptionRaw), record().descriptionRaw.replace('{c_label}', '').replace('{/c_label}', ''));
});
test('applying and restoring preserve icon nodes, links, other terms, surrounding numbers and handlers', t => {
  const { window, document, api } = setup(t);
  const before = document.body.innerHTML, icon = document.getElementById('icon'), link = document.getElementById('link');
  let clicks = 0; link.addEventListener('click', () => clicks++);
  const result = api.apply(payload());
  assert.equal(result.matched, 2); assert.equal(result.renamed, 2); assert.equal(result.unmatched, 3);
  assert.equal(document.getElementById('numeric').textContent.replace('‍', ''), '칼날의 춤');
  assert.equal(document.getElementById('internal').textContent, '칼날의 춤');
  assert.equal(document.getElementById('modifier').textContent, 'Fan of Knives');
  assert.equal(document.getElementById('unmarked').textContent, 'Dance of Knives');
  assert.equal(document.getElementById('icon'), icon); assert.equal(link.getAttribute('href'), '/d4/planner');
  assert.match(document.getElementById('paragraph').textContent, /조건을 충족하면 35% 증가/);
  document.getElementById('numeric').dispatchEvent(new window.Event('click', { bubbles: true })); assert.equal(clicks, 1);
  api.restore(); assert.equal(document.body.innerHTML, before); assert.equal(document.querySelector('[data-d4-lexicon-ui]'), null);
});
test('fallback displays clean Korean text and preserves the raw source in a closed disclosure', async t => {
  const { window, document, api } = setup(t);
  const data = payload(); data.terms[0].descriptionRaw += '<img src=x onerror=alert(1)>';
  api.apply(data);
  const element = document.getElementById('numeric');
  element.dispatchEvent(new window.Event('mouseover', { bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 380));
  const root = document.querySelector('[data-d4-lexicon-ui]').shadowRoot;
  assert.equal(root.querySelector('.card').hidden, false); assert.equal(root.querySelector('h2').textContent, '칼날의 춤');
  assert.match(root.querySelector('.d4-description').textContent, /조건 충족 시/);
  assert.doesNotMatch(root.querySelector('.d4-description').textContent, /\{[^}]+\}|\|%/);
  assert.equal(root.querySelector('img'), null);
  assert.equal(root.querySelector('.d4-source').hasAttribute('open'), false);
  assert.equal(root.querySelector('.d4-source pre').textContent, data.terms[0].descriptionRaw);
  const escape = new window.Event('keydown', { bubbles: true }); escape.key = 'Escape'; document.dispatchEvent(escape);
  assert.equal(root.querySelector('.card').hidden, true);
  element.dispatchEvent(new window.Event('focusin', { bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 380)); assert.equal(root.querySelector('.card').hidden, false);
});

const nativeFixture = `<div class="d4t-GameTooltip d4t-tip-skill" style="border-image-source:url(/frame.webp)"><div class="d4t-top-icon-frame" style="background-image:url(/skill-frames.webp)"><div class="d4t-icon" style="background-image:url(/knife.webp)"></div></div><div class="d4t-title">Dance of Knives</div><div class="d4t-header">Rank 1 / 5</div><div class="d4t-tag">Agility</div><div class="d4t-separator"></div><div class="d4t-description">Original description <span class="d4-color-number">35%</span></div></div>`;
test('native tooltip keeps its real icon, frame, tags and rank graphics while localizing text', t => {
  const { window, document, api } = setup(t, sample + nativeFixture);
  const tip = document.querySelector('.d4t-GameTooltip'), original = tip.outerHTML;
  const icon = tip.querySelector('.d4t-icon'), frame = tip.querySelector('.d4t-top-icon-frame'), description = tip.querySelector('.d4t-description');
  const originals = [icon.outerHTML, frame.outerHTML, description.innerHTML];
  api.apply(payload());
  let siteHover = 0; document.getElementById('numeric').addEventListener('mouseover', () => siteHover++);
  document.getElementById('numeric').dispatchEvent(new window.Event('mouseover', { bubbles: true }));
  assert.equal(siteHover, 1, 'Native hover must not be suppressed');
  assert.equal(tip.querySelector('.d4t-icon'), icon); assert.equal(tip.querySelector('.d4t-top-icon-frame'), frame);
  assert.deepEqual([icon.outerHTML, frame.outerHTML, description.innerHTML], originals);
  assert.equal(tip.querySelector('.d4t-title').textContent, '칼날의 춤');
  assert.equal(tip.querySelector('.d4t-header').textContent, 'Rank 1 / 5'); assert.equal(tip.querySelector('.d4t-tag').textContent, 'Agility');
  assert.equal(description.hidden, true);
  const korean = tip.querySelector('[data-d4-lexicon-native]').shadowRoot.querySelector('.d4-description');
  assert.match(korean.textContent, /미계산/); assert.doesNotMatch(korean.textContent, /\{[^}]+\}/);
  assert.equal(document.querySelector('[data-d4-lexicon-ui]').shadowRoot.querySelector('.card').hidden, true);
  api.restore(); assert.equal(tip.outerHTML, original);
});
test('a late native tooltip replaces the fallback without duplicate inserts or losing original graphics', async t => {
  const { window, document, api } = setup(t); api.apply(payload());
  document.getElementById('numeric').dispatchEvent(new window.Event('mouseover', { bubbles: true }));
  const holder = document.createElement('div'); holder.innerHTML = nativeFixture; document.body.append(holder);
  await settle();
  assert.equal(document.querySelectorAll('[data-d4-lexicon-native]').length, 1);
  await settle(); assert.equal(document.querySelectorAll('[data-d4-lexicon-native]').length, 1);
  api.restore(); assert.equal(holder.querySelector('.d4t-description').hasAttribute('hidden'), false);
  assert.equal(holder.querySelector('.d4t-title').textContent, 'Dance of Knives');
});
test('native title can match the Chrome-translated label captured before term correction', t => {
  const translatedSample = sample.replace('>Dance of Knives</span>', '>칼의 춤</span>');
  const { window, document, api } = setup(t, translatedSample + nativeFixture.replace('Dance of Knives</div>', '칼의 춤</div>'));
  api.apply(payload()); document.getElementById('numeric').dispatchEvent(new window.Event('mouseover', { bubbles: true }));
  assert.equal(document.querySelector('.d4t-title').textContent, '칼날의 춤');
  assert.ok(document.querySelector('[data-d4-lexicon-native]'));
  api.restore(); assert.equal(document.querySelector('.d4t-title').textContent, '칼의 춤');
});
test('native values update with the original tooltip and are discarded when their label disappears', async t => {
  const site = nativeFixture.replace('Original description <span class="d4-color-number">35%</span>', 'Energy Cost: 24.5 per second<br>Lucky Hit Chance: 17%<br>Channel to launch knives with each knife dealing 1,234 [52%] damage. Attack Speed increases damage done rather than number of knives thrown.');
  const { window, document, api } = setup(t, sample + site), data = payload();
  data.terms[0].descriptionRaw = '초당 기력 {Resource Cost}. 확률 [{Combat Effect Chance}|%|]. 피해 {payload:DAMAGE}.{if:SF_58}추가 효과 {SF_63}초{/if}';
  const originalData = JSON.stringify(data);
  api.apply(data); document.getElementById('numeric').dispatchEvent(new window.Event('mouseover', { bubbles: true }));
  const description = document.querySelector('.d4t-description');
  const translated = () => document.querySelector('[data-d4-lexicon-native]').shadowRoot.querySelector('.d4-description').textContent;
  assert.match(translated(), /기력 24\.5/); assert.match(translated(), /17%/); assert.match(translated(), /1,234 \[52%\]/);
  assert.doesNotMatch(translated(), /추가 효과|미계산|17%%/);
  description.firstChild.data = 'Energy Cost: 18 per second'; await settle();
  assert.match(translated(), /기력 18/); assert.doesNotMatch(translated(), /24\.5/);
  description.firstChild.data = 'No resource-cost value is displayed'; await settle();
  assert.match(translated(), /기력 미계산/); assert.doesNotMatch(translated(), /기력 18/);
  assert.equal(JSON.stringify(data), originalData);
  api.restore(); assert.equal(description.hidden, false); assert.match(description.textContent, /No resource-cost/);
});
test('unrecognized or media-rich native tooltip is neither hidden nor covered by a fallback', async t => {
  for (const fixture of [nativeFixture.replace('Dance of Knives</div>', 'Unknown Skill</div>'), nativeFixture.replace('Original description', '<img src="existing.png">Original description')]) {
    const { window, document, api } = setup(t, sample + fixture);
    const tip = document.querySelector('.d4t-GameTooltip'), before = tip.outerHTML;
    api.apply(payload()); document.getElementById('numeric').dispatchEvent(new window.Event('mouseover', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 380));
    assert.equal(tip.outerHTML, before); assert.equal(document.querySelector('[data-d4-lexicon-ui]').shadowRoot.querySelector('.card').hidden, true);
    api.restore();
  }
});
test('new graphics inserted into a native description are immediately restored to visibility', async t => {
  const { window, document, api } = setup(t, sample + nativeFixture); api.apply(payload());
  document.getElementById('numeric').dispatchEvent(new window.Event('mouseover', { bubbles: true }));
  const description = document.querySelector('.d4t-description'); assert.equal(description.hidden, true);
  const graphic = document.createElement('img'); graphic.src = '/late-graphic.png'; description.append(graphic);
  await settle(); assert.equal(description.hidden, false); assert.equal(description.querySelector('img'), graphic);
  assert.equal(document.querySelector('[data-d4-lexicon-native]'), null);
});
test('repeated application restores original split text and original translate/tabindex attributes', async t => {
  const { document, api } = setup(t, '<span id="split" class="d4-skill" data-d4-id="1690398" translate="yes" tabindex="4"><span class="d4t-skill-name"><font>Dance</font><font> of Knives</font></span></span>');
  const before = document.body.innerHTML;
  api.apply(payload()); await settle(); api.apply(payload()); await settle();
  assert.equal(document.getElementById('split').textContent, '칼날의 춤'); assert.equal(document.querySelectorAll('[data-d4-lexicon-ui]').length, 1);
  api.restore(); assert.equal(document.body.innerHTML, before);
});
test('observer translates late-loaded nodes and preserves a newer Chrome translation when restoring', async t => {
  const { document, api } = setup(t); api.apply(payload());
  const late = document.createElement('span'); late.className = 'd4-skill'; late.setAttribute('data-d4-id', '1690398'); late.textContent = 'Dance of Knives'; document.body.append(late);
  await settle(); assert.equal(late.textContent, '칼날의 춤'); assert.equal(api.status().matched, 3);
  late.firstChild.data = '칼의 춤'; await settle(); assert.equal(late.textContent, '칼날의 춤');
  api.restore(); assert.equal(late.textContent, '칼의 춤');
});
test('changing an ID removes the old binding; restore never overwrites a newer page edit', async t => {
  const { document, api } = setup(t); api.apply(payload());
  const node = document.getElementById('internal'); node.setAttribute('data-d4-id', '123'); node.textContent = 'A new skill';
  await settle(); assert.equal(node.textContent, 'A new skill'); assert.equal(api.status().matched, 1);
  const label = document.querySelector('.d4t-skill-name'); label.firstChild.data = 'A newer site update'; api.restore();
  assert.equal(label.textContent, 'A newer site update');
});
test('unknown rich labels and icon-only skills get a tooltip without destructive text replacement', t => {
  const { document, api } = setup(t, '<span class="d4-skill" data-d4-id="1690398"><img src="icon.png"><b>Rank 5 / 5</b></span>');
  const before = document.body.innerHTML, img = document.querySelector('img');
  assert.equal(api.apply(payload()).renamed, 0); assert.equal(document.querySelector('img'), img); assert.equal(document.body.textContent, 'Rank 5 / 5');
  api.restore(); assert.equal(document.body.innerHTML, before);
});
test('content script independently rejects unsupported origins', t => {
  const { api } = setup(t, sample, 'https://unrelated.example/d4/');
  assert.throws(() => api.apply(payload()), /Maxroll/); assert.equal(api.status().enabled, false);
});
