import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {parseHTML} from 'linkedom';
import {namesCatalog, readBackup} from '../userscript/catalog.mjs';
import {bundle} from '../userscript/bundle.mjs';
import {sha256} from '../src/parser.js';

const row = (group, id, internalName, englishName, name) => ({group, id, internalName, englishName, name,
  descriptionRaw: 'PRIVATE_DESCRIPTION_KO', descriptionEn: 'PRIVATE_DESCRIPTION_EN',
  strings: {name, desc: 'DO_NOT_SHIP_DESCRIPTION'}, englishStrings: {name: englishName, desc: 'DO_NOT_SHIP_DESCRIPTION'}});
function record() {
  const entries = [row(29, 1690398, 'Rogue_DanceOfKnives', 'Dance of Knives', '칼날의 춤'),
    row(29, 1, 'Rogue_DarkShroud', 'Dark Shroud', '어둠의 장막'),
    row(29, 2, 'Rogue_ShadowClone', 'Shadow Clone', '복제된 그림자'),
    row(29, 3, 'Rogue_Stealth', 'Concealment', '은신'),
    row(29, 4, 'Rogue_Dash', 'Dash', '질주'),
    row(73, 494989, 'Helm_Unique_Rogue_001', 'Cowl of the Nameless', '이름 없는 자의 머리쓰개'),
    row(73, 5, 'Rune_Condition_OnMove', 'Bac', '바크'),
    row(73, 6, 'Talisman_Seal_MythicUnique_03', 'Seal of the Diamond Mind', '다이아몬드 정신의 문장'),
    row(73, 7, 'Talisman_Charm_Set_Rogue_05_02', 'Fer of the Sightless', '보이지 않는 자들의 페르'),
    row(104, 8, 'legendary_Example', 'of Debilitating Toxins', '쇠약의 독소')];
  entries[0].strings.Mod8_Name = '{c_red}별 파편{/c}'; entries[0].englishStrings.Mod8_Name = 'Star Shards';
  entries[0].strings.Mod8_Description = 'DO_NOT_SHIP_MOD_DESCRIPTION';
  const build = {version: '3.3.0.74415', buildKey: 'a'.repeat(32)};
  return {schemaVersion: 2, locale: 'koKR', build, extractedAt: '2026-12-08T01:00:00Z', cacheKey: `${build.buildKey}:koKR:catalog`, entries,
    textPairs: [{group: 42, tableId: 15, label: 'PlayerClassRogueMale', source: 'Rogue', target: '도적'},
      {group: 29, label: 'desc', source: 'PRIVATE_DESCRIPTION_EN', target: 'PRIVATE_DESCRIPTION_KO'}],
    tables: [{group: 42, id: 14, internalName: 'Actor_Mercenary_ShieldBearer', strings: {Name: '라헤어'}, englishStrings: {Name: 'Raheir'}}]};
}
const catalog = namesCatalog([record()]);
const code = await bundle(catalog);
const settle = () => new Promise(resolve => setTimeout(resolve, 180));
async function fixture(name) {return readFile(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8');}
function setup(t, body, url = 'https://maxroll.gg/d4/build-guides/dance-of-knives-rogue-guide', source = code) {
  const {document, window} = parseHTML(`<html><head></head><body>${body}</body></html>`);
  const before = document.body.innerHTML;
  const location = {href: url};
  let network = 0;
  const context = vm.createContext({document, window, location, URL, setTimeout, clearTimeout,
    MutationObserver: window.MutationObserver, fetch() {network++; throw new Error('Network forbidden');}});
  const api = vm.runInContext(source, context);
  t.after(() => api?.destroy());
  return {document, window, location, context, api, before, network: () => network};
}

test('personal catalog allowlists names, modifiers, class names and mercenaries; no descriptions or source paths', () => {
  const json = JSON.stringify(catalog);
  assert.equal(catalog.terms.length, 10); assert.equal(catalog.mercenaries.length, 1);
  assert.deepEqual(catalog.terms[0][5], [['Mod8_Name', 'Star Shards', '별 파편']]);
  assert.equal(catalog.classes.length, 1);
  assert.doesNotMatch(json, /PRIVATE_DESCRIPTION|DO_NOT_SHIP|description|buildKey|extractedAt|source|image|texture/i);
});

test('backup import requires a valid digest and keeps the newest coherent build', async () => {
  const r = record(), item = {cacheKey: r.cacheKey, record: r, digest: await sha256(new TextEncoder().encode(JSON.stringify(r)))};
  assert.equal((await readBackup(item)).length, 1);
  assert.equal((await readBackup({format: 'd4-lexicon-backup', version: 1, envelopes: [item]})).length, 1);
  item.record.entries[0].name = 'modified'; await assert.rejects(readBackup(item), /무결성/);
  const newer = record(); newer.build = {version: '3.3.1.75000', buildKey: 'b'.repeat(32)};
  newer.cacheKey = `${newer.build.buildKey}:koKR:catalog`; newer.entries[0].name = '새 이름';
  const result = namesCatalog([newer, record()]); assert.equal(result.build, '3.3.1.75000'); assert.equal(result.terms[0][4], '새 이름');
});

test('bundle is scoped, self-contained and treats game text as data', async t => {
  assert.match(code, /@inject-into\s+content/); assert.match(code, /@grant\s+none/);
  assert.doesNotMatch(code, /@require|@updateURL|@downloadURL|chrome\.|browser\.|\bfetch\s*\(|XMLHttpRequest/);
  assert.doesNotMatch(code, /PRIVATE_DESCRIPTION|DO_NOT_SHIP/);
  const malicious = structuredClone(catalog); malicious.terms[0][4] = '</script><img src=x onerror="alert(1)">';
  const {document, api, network} = setup(t, '<span class="d4-skill" data-d4-id="1690398">Dance of Knives</span>', undefined, await bundle(malicious));
  assert.equal(document.querySelector('span').textContent, malicious.terms[0][4]); assert.equal(document.querySelector('img'), null);
  assert.equal(network(), 0); assert.equal(api.status().descriptionsReplaced, 0);
});

test('article and equipment names preserve icons, links, effects and event handlers; controls restore then reapply', async t => {
  const body = `<p id="prose">Use Dance of Knives for 3 seconds and gain 25%.</p><a id="link" href="/d4/planner"><span class="d4-skill" data-d4-id="Rogue_DanceOfKnives"><span class="d4-gametip"><img id="icon" src="knives.png"><span>Dance of Knives</span></span></span></a>`
    + await fixture('equipment-slot') + '<div class="d4t-GameTooltip"><div class="d4t-title">Cowl of the Nameless</div><p>Gain 25% Damage Reduction.</p></div>';
  const {document, window, api} = setup(t, body), icon = document.getElementById('icon'), link = document.getElementById('link');
  assert.equal(document.querySelector('.d4-gametip').textContent, '칼날의 춤');
  assert.equal(document.querySelector('[class*="equipment_Slot__title__"]').textContent, '이름 없는 자의 머리쓰개');
  assert.equal(document.querySelector('.d4t-title').textContent, '이름 없는 자의 머리쓰개');
  assert.equal(document.querySelector('.d4t-GameTooltip p').textContent, 'Gain 25% Damage Reduction.');
  assert.equal(document.getElementById('prose').textContent, 'Use Dance of Knives for 3 seconds and gain 25%.');
  let clicked = 0; link.onclick = () => clicked++; link.dispatchEvent(new window.Event('click')); assert.equal(clicked, 1);
  const host = document.getElementById('d4-private-names-control'), buttons = host.shadowRoot.querySelectorAll('button');
  buttons[0].dispatchEvent(new window.Event('click')); assert.equal(api.status().enabled, false);
  assert.equal(document.querySelector('.d4-gametip').textContent, 'Dance of Knives');
  buttons[0].dispatchEvent(new window.Event('click')); assert.equal(document.querySelector('.d4-gametip').textContent, '칼날의 춤');
  assert.equal(document.getElementById('icon'), icon); assert.equal(link.getAttribute('href'), '/d4/planner');
  api.destroy(); assert.equal(document.body.innerHTML, body);
});

test('Rotation, mercenary, rune and talisman names reuse observed structures', async t => {
  const body = await fixture('rotation') + await fixture('mercenary')
    + (await fixture('equipment-details')).replace('Zan', 'Bac').replace('Berú of the Sightless', 'Fer of the Sightless');
  const {document, api, before} = setup(t, body);
  assert.deepEqual([...document.querySelectorAll('[class*="_Label_"]')].map(e => e.textContent), ['어둠의 장막', '복제된 그림자', '은신', '칼날의 춤']);
  assert.equal(document.querySelector('[class*="mercenary_MercenaryButton__name__"]').textContent, '라헤어');
  assert.equal(document.querySelector('[class*="equipment_Equipment__runeName__"]').textContent, '바크');
  assert.deepEqual([...document.querySelectorAll('[class*="equipment_TalismanListItem__title__"]')].map(e => e.textContent), ['다이아몬드 정신의 문장', '보이지 않는 자들의 페르']);
  assert.equal(api.status().error, ''); api.destroy(); assert.equal(document.body.innerHTML, before);
});

test('build-list titles and accessible labels work without shipping prose templates', async t => {
  const body = await fixture('build-list-row'); const {document, api, before} = setup(t, body, 'https://maxroll.gg/d4/build-guides');
  assert.equal(document.querySelector('[class*="_BuildTableRow__title_"]').textContent, '질주 도적 엔드게임 빌드 가이드');
  assert.equal(document.querySelector('[class*="_BuildTableRow__link_"]').getAttribute('aria-label'), '질주 도적 엔드게임 빌드 가이드');
  assert.equal(api.status().error, ''); api.destroy(); assert.equal(document.body.innerHTML, before);
});

test('late names, tooltip titles and recycled IDs update without hovering; unknown IDs stay English', async t => {
  const {document, api} = setup(t, '<main></main>');
  document.querySelector('main').innerHTML = '<span class="d4-skill" data-d4-id="1690398">Dance of Knives</span><div class="d4t-GameTooltip d4t-tip-skill"><div class="d4t-title">Dark Shroud</div><p>Damage 30%</p></div>';
  await settle(); assert.equal(document.querySelector('main > span').textContent, '칼날의 춤'); assert.equal(document.querySelector('.d4t-title').textContent, '어둠의 장막');
  const term = document.querySelector('main > span'); term.setAttribute('data-d4-id', '2'); term.textContent = 'Shadow Clone';
  await settle(); assert.equal(term.textContent, '복제된 그림자'); term.setAttribute('data-d4-id', '999');
  await settle(); assert.equal(term.textContent, 'Shadow Clone');
  api.pause(); document.querySelector('.d4t-title').textContent = 'Changed by website'; api.resume();
  assert.equal(document.querySelector('.d4t-title').textContent, 'Changed by website');
  assert.equal(document.querySelector('.d4t-GameTooltip p').textContent, 'Damage 30%');
});

test('unknown/ambiguous names, icon-only skills, ranks and unrelated prose are preserved', async t => {
  const d = structuredClone(catalog); d.terms.push([29, 888, 'OtherPower', 'Dark Shroud', '다른 번역']);
  const body = '<span class="d4-skill">Dark Shroud</span><span class="d4-skill" data-d4-id="1">Dark Shroud (5/5)</span><span class="d4-skill" data-d4-icon="1" data-d4-id="1"><img src="icon.png">‍</span><p>Dark Shroud</p>';
  const {document, api} = setup(t, body, undefined, await bundle(d)); assert.equal(api.status().renamed, 0);
  api.destroy(); assert.equal(document.body.innerHTML, body);
});

test('modifier matching uses the English name with parent ID, not the site index', t => {
  const {document, api} = setup(t, '<span class="d4-skill-mod" data-d4-id="1690398:5" data-d4-text="Dance of Knives: Star Shards">Dance of Knives: Star Shards</span>');
  assert.equal(document.querySelector('span').textContent, '칼날의 춤: 별 파편'); assert.equal(api.status().renamed, 1);
});

test('scope checks, SPA navigation, duplicate injection and teardown leave no active duplicate', t => {
  const body = '<span class="d4-skill" data-d4-id="1690398">Dance of Knives</span>';
  const {document, context, location, api} = setup(t, body);
  assert.equal(vm.runInContext(code, context), null); assert.equal(document.querySelectorAll('#d4-private-names-control').length, 1);
  assert.equal(context.D4LexiconTerms, undefined);
  location.href = 'https://maxroll.gg/poe/build-guides'; api.scan(); assert.equal(document.querySelector('span').textContent, 'Dance of Knives');
  location.href = 'https://maxroll.gg/d4/build-guides/another'; api.scan(); assert.equal(document.querySelector('span').textContent, '칼날의 춤');
  api.destroy(); assert.equal(document.body.innerHTML, body); assert.equal(document.documentElement.hasAttribute('data-d4-private-names'), false);
  const outside = setup(t, body, 'https://example.com/d4/build-guides'); assert.equal(outside.api, null); assert.equal(outside.document.body.innerHTML, body);
});
