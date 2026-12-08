// Build-time only. Never bundle the full client strings or descriptions.
import {validateRecord, verifyEnvelope} from '../src/cache.js';
import '../src/terms.js';
const clean = value => value.replace(/\{\/?c(?:_[a-z0-9_]+)?\}|\{\/?[biu]\}/gi, '').trim();

export async function readBackup(json) {
  const envelopes = json?.format === 'd4-lexicon-backup' && json.version === 1 ? json.envelopes : [json];
  if (!Array.isArray(envelopes) || !envelopes.length || envelopes.length > 100) throw new Error('지원하지 않는 사전 백업입니다.');
  for (const item of envelopes) await verifyEnvelope(item);
  return envelopes.map(item => item.record);
}

export function namesCatalog(records) {
  for (const record of records) validateRecord(record);
  const payload = globalThis.D4LexiconTerms.makePayload(records.map(record => ({record})));
  if (!payload.build || !payload.terms.length) throw new Error('사용할 게임 사전이 없습니다.');
  // Tuple rows reduce file size; the runtime reconstructs only name fields.
  const terms = payload.terms.map(term => {
    const row = [term.group, term.id, term.internalName, term.englishName || '', term.name];
    const mods = Object.entries(term.englishStrings ?? {}).filter(([key, value]) =>
      /^Mod\d+_Name$/.test(key) && value && term.strings?.[key])
      .map(([key, value]) => [key, clean(value), clean(term.strings[key])]);
    if (mods.length) row.push(mods);
    return row;
  });
  if (!terms.some(row => row[3])) throw new Error('영문 이름이 없습니다. 영어 텍스트가 포함된 전체 사전이 필요합니다.');
  const classes = payload.textPairs.filter(pair => pair.group === 42 && /^PlayerClass[A-Za-z]+(?:Female|Male)$/.test(pair.label ?? ''))
    .map(pair => [pair.label, pair.source, pair.target, pair.tableId]);
  const mercenaries = payload.mercenaryNames.map(term => [term.id, term.internalName, term.englishName, term.name]);
  return {format: 'd4-private-names', schema: 1, build: payload.build.version, terms, classes, mercenaries};
}
