// Offline DOM integration check. Page scripts and remote resources are never executed.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import '../src/terms.js';
const [htmlPath, cachePath] = process.argv.slice(2);
if (!htmlPath || !cachePath) throw new Error('Usage: node tests/check-saved-guide.mjs saved-guide.html browser-cache.json');
const bytes = await readFile(htmlPath), input = JSON.parse(await readFile(cachePath, 'utf8'));
const envelope = input.record ? input : {record:input,digest:createHash('sha256').update(JSON.stringify(input)).digest('hex')};
assert.equal(envelope.digest, createHash('sha256').update(JSON.stringify(envelope.record)).digest('hex'));
const payload = globalThis.D4LexiconTerms.makePayload([envelope]);
const { window, document } = parseHTML(bytes.toString('utf8'));
const context = vm.createContext({ window, document, URL, location: { href: 'https://maxroll.gg/d4/build-guides/offline-fixture' },
  setTimeout, clearTimeout, MutationObserver: window.MutationObserver, innerWidth: 1200, innerHeight: 800 });
for (const name of ['terms.js', 'tooltip.js','template-match.js', 'website-values.js','build-titles.js','native-localizer.js', 'content.js']) vm.runInContext(await readFile(new URL(`../src/${name}`, import.meta.url), 'utf8'), context);
const originalCache = JSON.stringify(envelope);
const knownStrings=envelope.record.strings ?? envelope.record.entries.find(r=>r.group===29&&r.id===1690398).strings;
for (const raw of Object.values(knownStrings)) {
  const formatted = context.D4LexiconTooltip.renderDescription(document, raw);
  assert.equal(formatted.failed, false);
  assert.doesNotMatch(formatted.element.textContent, /\{[^}]+\}|\[[^\]]+\]|\|1[^;]*;/, 'Internal template leaked into the ordinary description');
}
assert.equal(JSON.stringify(envelope), originalCache, 'Formatting must not modify cached source');
const before = document.body.innerHTML;
const media = [...document.querySelectorAll('img,svg,canvas,.d4t-sprite-icon,.d4t-icon')];
const attributes = media.map(node => [...node.attributes].map(a => [a.name, a.value]));
const backgrounds=[...document.querySelectorAll('[style*="background"]')].map(node=>[node,node.getAttribute('style')]);
const links = [...document.querySelectorAll('a')].map(node => [node, node.getAttribute('href')]);
// These cards are separate from data-d4-id terms. Check every expected card result
// explicitly, while continuing to assert that subtitles and other text stay intact.
const matchName=globalThis.D4LexiconTerms.createItemNameMatcher(payload.terms);
const equipment=new Map([...document.querySelectorAll('[class*="equipment_Slot__info__"] > [class*="equipment_Slot__title__"]')].map(node=>{
  const source=node.textContent,kind=node.matches('.d4-color-legendary,.d4-color-transfigured')?'equipment-affix':'equipment-item';
  const target=matchName(source,kind)?.text ?? source;
  return [node,{source,target,className:node.className}];
}));
const matchDetail=globalThis.D4LexiconTerms.createEquipmentDetailMatcher(payload.terms);
for(const [selector,kind] of [
  ['[class*="equipment_Equipment__runeword__"] > [class*="equipment_Equipment__rune__"] > [class*="equipment_Equipment__runeName__"]','rune'],
  ['[class*="equipment_TalismanListItem__item__"] [class*="equipment_TalismanListItem__title__"]','talisman']
])for(const node of document.querySelectorAll(selector)) {
  const source=node.textContent,target=matchDetail(source,kind)?.text ?? source;
  equipment.set(node,{source,target,className:node.className});
}
const texts = [], walker = document.createTreeWalker(document.body, 4);
let node;
while ((node = walker.nextNode())) {
  const candidate = node.parentElement.closest('[data-d4-id]');
  const card=equipment.get(node.parentElement.closest('[class*="equipment_Slot__title__"],[class*="equipment_Equipment__runeName__"],[class*="equipment_TalismanListItem__title__"]'));
  if ((!candidate || !globalThis.D4LexiconTerms.matchTerm(candidate, payload.terms)) && (!card || card.source===card.target)) texts.push([node, node.data]);
}
let result;
try {
  result = context.D4LexiconPage.apply(payload);
  assert.ok(result.matched > 0, 'Saved guide must exercise at least one verified term');
  assert.ok(result.renamed > 0, 'At least one name must actually change');
  assert.deepStrictEqual([...document.querySelectorAll('img,svg,canvas,.d4t-sprite-icon,.d4t-icon')], media);
  assert.deepStrictEqual(media.map(n => [...n.attributes].map(a => [a.name, a.value])), attributes);
  for(const [node,style] of backgrounds){assert.ok(node.isConnected,'Background image node removed');assert.equal(node.getAttribute('style'),style,'Background image style changed');}
  for (const [link, href] of links) assert.equal(link.getAttribute('href'), href);
  for (const [node,expected] of equipment) {
    assert.equal(node.textContent,expected.target,`Equipment card ${expected.source}`);
    assert.equal(node.className,expected.className,'Equipment rarity color changed');
  }
  for (const [text, original] of texts) assert.equal(text.data, original, 'Text outside verified terms and equipment names changed');
} finally { context.D4LexiconPage.restore(); }
assert.equal(document.body.innerHTML, before, 'Restore must round-trip the original body');
const report = { checkedAt: new Date().toISOString(), environment: 'offline LinkeDOM; no page scripts or network',
  cacheSource:input.record?'browser-export':'development-node-extraction',schemaVersion:envelope.record.schemaVersion,
  sourceFile: htmlPath, sourceSha256: createHash('sha256').update(bytes).digest('hex'), result,
  equipmentNameChecks:[...equipment.values()].map(({source,target})=>({source,target,changed:source!==target})),
  preservedMediaNodes: media.length, preservedBackgroundNodes:backgrounds.length, preservedLinks: links.length, preservedOtherTextNodes: texts.length,
  bodyRestoredExactly: true, liveChromeVerified: false };
await mkdir(new URL('../test-results/', import.meta.url), { recursive: true });
await writeFile(new URL(`../test-results/saved-guide-application${envelope.record.schemaVersion===2?'-catalog':''}.json`, import.meta.url), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
