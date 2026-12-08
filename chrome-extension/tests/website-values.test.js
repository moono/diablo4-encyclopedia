import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import '../src/website-values.js';
import '../src/tooltip.js';
const website = globalThis.D4LexiconWebsiteValues, tooltip = globalThis.D4LexiconTooltip;
const term = { id: 1690398, internalName: 'Rogue_DanceOfKnives' };
const base = 'Energy Cost: 24.5 per second<br>Lucky Hit Chance: 17%<br>Channel to launch knives at surrounding enemies with each knife dealing 1,234–1,987 [52%] damage. Attack Speed increases damage done rather than number of knives thrown.';
const combos = '<p>Combo Points increase damage and grant a Movement Speed bonus for 4 seconds.</p><ul><li>1 Point: 2,222 [69%] damage, +5% movement</li><li>2 Points: 3,333 [88%] damage, +10% movement</li><li>3 Points: 4,444 [104%] damage, +15% movement</li></ul>';
function collect(html, identity = term) {
  const { document } = parseHTML(`<html><body><div id="source">${html}</div></body></html>`);
  return { document, result: website.collect(document.getElementById('source'), identity) };
}
test('English values map by labels and point rows with original ranges and formatting intact', () => {
  const { result } = collect(base + combos);
  assert.equal(result.count, 10);
  assert.equal(result.values.ResourceCost.text, '24.5'); assert.equal(result.values.CombatEffectChance.text, '17%');
  assert.equal(result.values['payload:DAMAGE'].text, '1,234–1,987 [52%]'); assert.equal(result.values.SF_63.text, '4');
  for (const [point, damage, movement] of [[1,'2,222 [69%]','+5%'],[2,'3,333 [88%]','+10%'],[3,'4,444 [104%]','+15%']]) {
    assert.equal(result.values[`payload:DAMAGE_TOOLTIP_${point}CP`].text, damage);
    assert.equal(result.values[point === 1 ? 'SF_57*100*SF_61' : `SF_57*100*${point}*SF_61`].text, movement);
  }
  assert.equal(result.conditions.SF_58.visibility, 'shown');
});
test('Korean labels and reversed Korean word order resolve the same semantic fields', () => {
  const { result } = collect('소모: 초당 기력 24.5<br>행운의 적중 확률: 17%<br>칼날 하나당 각각 1,234 [52%]의 피해를 줍니다.<p>연계 점수에 따라 4초 동안 피해가 증가합니다.</p><li>1점: 피해 2,222 [69%], 이동 속도 +5%</li><li>2점: 피해 3,333 [88%], 이동 속도 +10%</li><li>3점: 피해 4,444 [104%], 이동 속도 +15%</li>');
  assert.equal(result.count, 10); assert.equal(result.values.ResourceCost.text, '24.5');
  assert.equal(result.values['payload:DAMAGE'].text, '1,234 [52%]'); assert.equal(result.values['SF_57*100*3*SF_61'].text, '+15%');
});
test('website-formatted values are not rounded, doubled in percent or written into the template', () => {
  const { result, document } = collect(base + combos);
  const raw = '소모 {Resource Cost}. 확률 [{Combat Effect Chance}|%|]. 피해 {payload:DAMAGE}. {if:SF_58}{SF_63}초, 1점 {payload:DAMAGE_TOOLTIP_1CP}, 이동 [{SF_57}*100*{SF_61}|%+|].{/if}';
  const rendered = tooltip.renderDescription(document, raw, result);
  assert.equal(rendered.websiteCount, 6); assert.equal(rendered.missingCount, 0); assert.equal(rendered.unknownConditions, 0);
  assert.match(rendered.element.textContent, /17%/); assert.doesNotMatch(rendered.element.textContent, /1700|%%|\+\+/);
  assert.match(rendered.element.textContent, /1,234–1,987 \[52%\]/);
  assert.match(rendered.element.textContent, /현재 Maxroll/); assert.match(raw, /\{Resource Cost\}/);
});
test('conflicting labels, wrong units and partial ranges are not guessed', () => {
  const { result } = collect('Energy Cost: 20 per second<br>Energy Cost: 30 per second<br>Lucky Hit Chance: 10%–20%<br>each knife dealing unknown damage');
  assert.equal(result.count, 0);
  const wrong = collect('Energy Cost: 20% per second<br>Lucky Hit Chance: 0.2<br>each knife dealing 30 seconds damage').result;
  assert.equal(wrong.count, 0);
  for (const value of ['20%', '1,23', '20–30']) assert.equal(collect(`소모: 초당 기력 ${value}`).result.count, 0);
});
test('point rows are indexed semantically rather than taken in document order', () => {
  const rows = '<p>Combo Points for 4 seconds.</p><li>3 Points: 400 damage, +15% movement</li><li>1 Point: 200 damage, +5% movement</li><li>2 Points: 300 damage, +10% movement</li>';
  const { result } = collect(base + rows);
  assert.equal(result.values['payload:DAMAGE_TOOLTIP_1CP'].text, '200');
  assert.equal(result.values['payload:DAMAGE_TOOLTIP_3CP'].text, '400');
  const duplicate = collect(base + rows + '<li>1 Point: 999 damage, +99% movement</li>').result;
  assert.equal(duplicate.conditions.SF_58, undefined); assert.equal(duplicate.values['payload:DAMAGE_TOOLTIP_1CP'], undefined);
});
test('only identified complete base text can omit an undisplayed combo section', () => {
  assert.equal(collect(base).result.conditions.SF_58.visibility, 'not-shown');
  assert.equal(collect('Loading…').result.conditions.SF_58, undefined);
  assert.equal(collect(base + '<li>1 Point: 200 damage, +5% movement</li>').result.conditions.SF_58, undefined);
});
test('hidden values and unrelated game identities are excluded', () => {
  const { result } = collect(base + '<div hidden>Energy Cost: 99 per second</div><span aria-hidden="true">Lucky Hit Chance: 99%</span><div style="display:none">Energy Cost: 80 per second</div>');
  assert.equal(result.values.ResourceCost.text, '24.5'); assert.equal(result.values.CombatEffectChance.text, '17%');
  assert.equal(collect(base, { id: 123, internalName: 'OtherSkill' }).result.count, 0);
});
test('base values never fill modifier fields or mismatched unit/multiplicative formats', () => {
  const { result, document } = collect(base);
  const rendered = tooltip.renderDescription(document, '강화 피해 {payload:UPGRADEB_DAMAGE}, [{Combat Effect Chance}|%x|].', result);
  assert.equal(rendered.websiteCount, 0); assert.equal(rendered.missingCount, 2);
  const bad = { values: { ResourceCost: { source: 'maxroll-tooltip', text: '20%', unit: 'percent' } } };
  assert.equal(tooltip.renderDescription(document, '{Resource Cost}', bad).missingCount, 1);
});
test('zero is a valid site value and disappears instead of leaking into later reads', () => {
  assert.equal(collect('Energy Cost: 0 per second').result.values.ResourceCost.text, '0');
  assert.equal(collect('Energy Cost: — per second').result.values.ResourceCost, undefined);
});
