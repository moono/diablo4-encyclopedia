import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import '../src/tooltip.js';
const tooltip = globalThis.D4LexiconTooltip;
const text = value => tooltip.formatInline(value).map(token => token.text).join('');
function render(value) { return tooltip.renderDescription(parseHTML('<html><body></body></html>').document, value); }

test('only complete literal arithmetic can become a displayed number', () => {
  assert.equal(tooltip.literalValue('(0.25 * 100) + 5'), 30);
  assert.equal(tooltip.literalValue('-2.5 * 4'), -10);
  for (const expression of ['SF_57*100', '{Resource Cost}', '1/0', '1..2', '2 3', '2**4', 'Math.random()', 'globalThis.pwned=1', '1+']) assert.equal(tooltip.literalValue(expression), null);
  assert.equal(globalThis.pwned, undefined);
});
test('formatting keeps percent, explicit signs, decimals, and multiplicative meaning', () => {
  assert.equal(text('[0.25*100|%|]'), '25%');
  assert.equal(text('[0.25*100|+%|]'), '+25%');
  assert.equal(text('[-5|%|]'), '-5%');
  assert.equal(text('[1.25|1|]'), '1.3');
  assert.equal(text('[25|%x|]'), '25% (곱연산)');
  assert.equal(text('[SF_46*100|%x|]'), '미계산% (곱연산)');
});
test('unknown values remain visibly unresolved instead of becoming zero or a fabricated value', () => {
  const result = render('초당 기력 {Resource Cost}. {buffduration:SLOW}초 동안 [{SF_8}*100|%|] 감속. 피해 {payload:DAMAGE}.');
  assert.equal(result.missingCount, 4); assert.equal(result.failed, false);
  assert.doesNotMatch(result.element.textContent, /Resource Cost|SF_8|payload|\{|\}|\[/);
  assert.match(result.element.textContent, /초당 기력 미계산/); assert.match(result.element.textContent, /미계산초 동안 미계산% 감속/);
});
test('both nested conditional branches stay separate and surrounding text stays unconditional', () => {
  const result = render('기본 효과. {/if}{if:ADVANCED_TOOLTIP}확률 35%.{/if}{if:SF_58}연계 점수 1점.{if:Mod.A}2초.{else}3초.{/if}{else}다른 효과.{/if}항상 4초.');
  assert.equal(result.unknownConditions, 2); assert.equal(result.element.querySelectorAll('.d4-condition').length, 2);
  assert.equal(result.element.querySelectorAll('.d4-alternative').length, 2);
  assert.match(result.element.textContent, /확률 35%/); assert.match(result.element.textContent, /조건을 충족하지 않을 때/);
  const final = [...result.element.querySelectorAll('.d4-text')].find(node => node.textContent === '항상 4초.');
  assert.equal(final.closest('.d4-condition'), null); assert.doesNotMatch(result.element.textContent, /SF_58|Mod\.A|ADVANCED_TOOLTIP|\{/);
});
test('Korean particle alternatives and color/icon directives render without raw markup', () => {
  assert.equal(text('{c_important}칼날의 춤{/c} {SF_29}|1으로;로; 감소합니다.'), '칼날의 춤 미계산으로 감소합니다.');
  assert.equal(text('1|1으로;로; 2|1으로;로; 3|1으로;로;'), '1로 2로 3으로');
  assert.equal(text('{icon:bullet,1.2} 3점 {icon:arrow,1.2} 피해'), '•  3점  →  피해');
});
test('markup in source remains plain text, and extreme conditional nesting fails visibly', () => {
  const result = render('<img src=x onerror=alert(1)> {payload:DAMAGE}');
  assert.equal(result.element.querySelector('img'), null); assert.match(result.element.textContent, /<img/);
  const invalid = render('{if:X}'.repeat(60) + '효과' + '{/if}'.repeat(60));
  assert.equal(invalid.failed, true); assert.match(invalid.element.textContent, /원문/);
});
