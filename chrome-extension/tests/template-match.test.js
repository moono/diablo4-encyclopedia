import test from 'node:test';import assert from 'node:assert/strict';
import '../src/tooltip.js';import '../src/template-match.js';
const {matchPair,createMatcher}=globalThis.D4LexiconTemplates;
test('bilingual templates bind by expression identity across reordered Korean values',()=>{
  const r=matchPair('Gain [SF_1*100|%|] damage for {SF_2} seconds.','{SF_2}초 동안 피해가 [SF_1*100|%|] 증가합니다.','Gain 25% damage for 3 seconds.');
  assert.equal(r.text,'3초 동안 피해가 25% 증가합니다.');assert.equal(r.values.SF_2.text,'3');assert.equal(r.count,2);
});
test('damage ranges, coefficients, signs and multiplicative indicators are not recomputed',()=>{
  for(const value of ['1,234 [52%]','52%','1,200–1,800 [52%]'])assert.equal(matchPair('Each knife deals {payload:DAMAGE} damage.','각 칼날이 {payload:DAMAGE} 피해를 줍니다.',`Each knife deals ${value} damage.`).text,`각 칼날이 ${value} 피해를 줍니다.`);
  assert.equal(matchPair('Increases damage by [SF_0|%x|].','피해가 [SF_0|x%|] 증가합니다.','Increases damage by 30%[x].').text,'피해가 30%[x] 증가합니다.');
  assert.equal(matchPair('Gain [Affix_Value_1|1%|] Damage Reduction.','피해 감소를 [Affix_Value_1|1%|] 획득합니다.','Gain [10.0 – 20.0]% Damage Reduction.').text,'피해 감소를 [10.0 – 20.0]% 획득합니다.');
});
test('whole sentence anchors reject changed conditions and partial matches',()=>{
  const en='While Healthy, gain [SF_1|%|] damage.',ko='건강 상태에서 피해가 [SF_1|%|] 증가합니다.';
  for(const source of ['While Injured, gain 20% damage.','Not While Healthy, gain 20% damage.','While Healthy, gain 20 damage.','While Healthy, gain 20% damage. Extra text.'])assert.equal(matchPair(en,ko,source),null);
});
test('conditions choose the matching Korean branch and reject unrelated Korean-only conditions',()=>{
  const en='{if:UPGRADE}Gain {SF_1} charges.{else}Lose {SF_2} charges.{/if}',ko='{if:UPGRADE}{SF_1}회 충전합니다.{else}{SF_2}회 충전을 잃습니다.{/if}';
  assert.equal(matchPair(en,ko,'Lose 2 charges.').text,'2회 충전을 잃습니다.');
  assert.equal(matchPair('Gain {SF_1} charges.','{if:UNRELATED}{SF_1}회 충전합니다.{/if}','Gain 2 charges.'),null);
});
test('ambiguous values, absent fields, locale constants and conflicting translations fail closed',()=>{
  assert.equal(matchPair('Gain {A}{B} damage.','피해 {A}{B}','Gain 123 damage.'),null);
  assert.equal(matchPair('Gain {A} damage for {A} seconds.','{A}초 피해 {A}','Gain 10 damage for 3 seconds.'),null);
  assert.equal(matchPair('Gain {A} damage.','피해 {B}','Gain 10 damage.'),null);
  assert.equal(matchPair('Gain 20% damage.','피해가 30% 증가합니다.','Gain 20% damage.'),null);
  const match=createMatcher([{source:'Damage',target:'피해'},{source:'Damage',target:'손상'}]);assert.equal(match('Damage'),null);
});
test('static client strings and same-output duplicates are supported with provenance',()=>{
  const match=createMatcher([{source:'Vulnerable',target:'{c_important}취약{/c}',tableId:100,label:'Vulnerable'},{source:'Vulnerable',target:'취약',tableId:101,label:'Other'}]);
  assert.equal(match('Vulnerable').text,'취약');assert.equal(match('Vulnerable').provenance.tableId,100);assert.equal(match('Not Vulnerable'),null);
});
test('typed template scope disambiguates same-English records without guessing',()=>{
  const match=createMatcher([{source:'Increased Damage',target:'피해 증가',group:29,id:1},{source:'Increased Damage',target:'피해 증폭',group:104,id:2}]);
  assert.equal(match('Increased Damage'),null);assert.equal(match('Increased Damage',{group:29,id:1}).text,'피해 증가');
});
test('Korean particles, zeros and untrusted markup remain safe display text',()=>{
  assert.equal(matchPair('Energy Cost is reduced to {SF_1}.','기력 소모량이 {SF_1}|1으로;로; 감소합니다.','Energy Cost is reduced to 0.').text,'기력 소모량이 0으로 감소합니다.');
  const r=matchPair('Gain {SF_1} charges.','<script>bad</script> {SF_1}회','Gain 2 charges.');assert.equal(r.text,'<script>bad</script> 2회');
});
