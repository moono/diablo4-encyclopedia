// Optional integration check against a locally generated, private game catalog.
// No extracted names or pages are saved by this check.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';

const root = new URL('../private-userscript/', import.meta.url);
const code = await readFile(new URL('maxroll-d4-ko.user.js', root), 'utf8');
const info = JSON.parse(await readFile(new URL('build-info.json', root), 'utf8'));
assert.equal(createHash('sha256').update(code).digest('hex'), info.sha256);
assert.equal(Buffer.byteLength(code), info.bytes);
assert.equal(info.includesDescriptions, false);
assert.doesNotMatch(code, /@require|@downloadURL|@updateURL|\bfetch\s*\(|XMLHttpRequest|chrome\.|browser\./);

const fixture = name => readFile(new URL(`fixtures/${name}.html`, import.meta.url), 'utf8');
const body = '<main><p id="prose">Use Dance of Knives for 3 seconds and gain 25%.</p>'
  + '<a id="skill-link" href="/d4/planner"><span class="d4-skill" data-d4-id="Rogue_DanceOfKnives"><img src="knives.png">Dance of Knives</span></a>'
  + await fixture('equipment-slot') + await fixture('rotation') + await fixture('mercenary')
  + (await fixture('equipment-details')).replace('Zan', 'Bac').replace('Berú of the Sightless', 'Fer of the Sightless')
  + '<div class="d4t-GameTooltip"><div class="d4t-title">Cowl of the Nameless</div><p>Gain 25% Damage Reduction for 3 seconds.</p></div>'
  + await fixture('build-list-row') + '</main>';
const {document, window} = parseHTML(`<html><head></head><body>${body}</body></html>`);
const before = document.body.innerHTML;
const media = [...document.querySelectorAll('img,svg,[style*="background-image"]')].map(node => [node, node.outerHTML]);
const links = [...document.querySelectorAll('a')].map(node => [node, node.getAttribute('href')]);
let requests = 0, clicks = 0;
document.getElementById('skill-link').addEventListener('click', () => clicks++);
const location = {href: 'https://maxroll.gg/d4/build-guides/dance-of-knives-rogue-guide'};
const context = vm.createContext({document, window, location,
  URL, setTimeout, clearTimeout, MutationObserver: window.MutationObserver,
  fetch() {requests++; throw new Error('Network forbidden');}});
let api;
try {
  api = vm.runInContext(code, context, {timeout: 15000});
  assert.equal(api.status().error, '');
  assert.equal(api.status().build, info.gameBuild);
  assert.equal(api.status().dictionaryNames, info.names);
  assert.equal(api.status().mercenaries, info.mercenaries);
  assert.equal(api.status().descriptionsReplaced, 0);
  assert.equal(document.querySelector('#skill-link .d4-skill').textContent, '칼날의 춤');
  assert.equal(document.querySelector('[class*="equipment_Slot__title__"]').textContent, '이름 없는 자의 머리쓰개');
  assert.deepEqual([...document.querySelectorAll('[class*="_Label_"]')].map(node => node.textContent), ['어둠의 장막', '복제된 그림자', '은신', '칼날의 춤']);
  assert.equal(document.querySelector('[class*="mercenary_MercenaryButton__name__"]').textContent, '라헤어');
  assert.equal(document.querySelector('[class*="equipment_Equipment__runeName__"]').textContent, '바크');
  assert.deepEqual([...document.querySelectorAll('[class*="equipment_TalismanListItem__title__"]')].map(node => node.textContent), ['다이아몬드 정신의 문장', '보이지 않는 자들의 페르']);
  assert.equal(document.querySelector('[class*="_BuildTableRow__title_"]').textContent, 'Dash Rogue Endgame Build Guide');
  location.href = 'https://maxroll.gg/d4/build-guides'; api.scan();
  assert.equal(document.querySelector('[class*="_BuildTableRow__title_"]').textContent, '질주 도적 엔드게임 빌드 가이드');
  assert.equal(document.querySelector('.d4t-title').textContent, '이름 없는 자의 머리쓰개');
  assert.equal(document.querySelector('.d4t-GameTooltip p').textContent, 'Gain 25% Damage Reduction for 3 seconds.');
  assert.equal(document.getElementById('prose').textContent, 'Use Dance of Knives for 3 seconds and gain 25%.');
  for (const [node, html] of media) {assert.ok(node.isConnected); assert.equal(node.outerHTML, html);}
  for (const [node, href] of links) {assert.ok(node.isConnected); assert.equal(node.getAttribute('href'), href);}
  document.getElementById('skill-link').dispatchEvent(new window.Event('click'));
  assert.equal(clicks, 1); assert.equal(requests, 0);
  const renamed = api.status().renamed;
  api.destroy(); assert.equal(document.body.innerHTML, before);
  console.log(JSON.stringify({gameBuild: info.gameBuild, names: info.names, renamed,
    mediaPreserved: media.length, linksPreserved: links.length, restored: true,
    descriptionsChanged: 0, networkRequests: requests, ipadTested: false}, null, 2));
} finally {api?.destroy();}
