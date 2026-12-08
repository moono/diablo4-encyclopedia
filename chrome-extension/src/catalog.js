import { openInstallation, indexCoreTOC, indexStringLists, decodeStringTable, sha256, PARSER_VERSION } from './parser.js';

export const GROUPS = Object.freeze({ 29: 'Power', 73: 'Item', 98: 'ItemType', 104: 'Affix',
  106: 'ParagonNode', 108: 'ParagonBoard', 111: 'ParagonGlyph', 112: 'ParagonGlyphAffix' });
export const COMMON_TABLES = ['AttributeDescriptions', 'General', 'ItemQuality', 'ItemSlots',
  'RequiredAttributes', 'ParagonBoardUI', 'SkillTreeUI', 'SkillTagNames', 'SkillTags', 'TooltipTags', 'UIToolTips',
  'Actor_Mercenary_ShieldBearer', 'Actor_Mercenary_BerserkerCrone', 'Actor_Mercenary_CursedChild', 'Actor_Mercenary_BountyHunter'];
const first = (strings, labels) => labels.find(label => typeof strings[label] === 'string' && strings[label].trim());

// The same current-build CoreTOC connects typed SNOs to their sibling StringLists.
// A missing sibling is recorded, never filled from an older patch or guessed ID offset.
export function buildCatalog(toc, korean, english = new Map()) {
  const lists = new Map(toc.records.filter(r => r.group === 42).map(r => [r.internalName, r]));
  const entries = [], tables = [], missing = [], counts = Object.create(null), textPairs = [];
  const decodedKo = new Map(), decodedEn = new Map();
  function decode(index, memo, id) {
    if (!index.has(id)) return null;
    if (!memo.has(id)) memo.set(id, decodeStringTable(index.get(id)));
    return memo.get(id);
  }
  for (const sno of toc.records) {
    const prefix = GROUPS[sno.group]; if (!prefix) continue;
    const list = lists.get(`${prefix}_${sno.internalName}`);
    if (!list || !korean.has(list.id)) { missing.push({ ...sno, reason: list ? 'missing-koKR-table' : 'no-sibling-table' }); continue; }
    const strings = decode(korean, decodedKo, list.id), englishStrings = decode(english, decodedEn, list.id) ?? {};
    for (const [label, target] of Object.entries(strings)) {
      const source = englishStrings[label];
      if (source && target && /[가-힣]/u.test(target)) textPairs.push({ source, target, tableId: list.id, label, group: sno.group, id: sno.id });
    }
    const nameKey = first(strings, ['name', 'Name', 'Name_1', 'Title']);
    if (!nameKey || !/[가-힣]/u.test(strings[nameKey])) { missing.push({ ...sno, reason: 'no-korean-name' }); continue; }
    const descriptionKey = first(strings, ['desc', 'Description', 'Desc', 'description', 'RuneDescription', 'Tooltip']);
    entries.push({ ...sno, category: prefix, stringList: list, nameKey, descriptionKey: descriptionKey ?? null,
      name: strings[nameKey], englishName: englishStrings[nameKey] ?? '',
      descriptionRaw: descriptionKey ? strings[descriptionKey] : '',
      descriptionEn: descriptionKey ? englishStrings[descriptionKey] ?? '' : '', strings, englishStrings });
    counts[prefix] = (counts[prefix] ?? 0) + 1;
  }
  for (const tableName of COMMON_TABLES) {
    const list = lists.get(tableName); if (!list || !korean.has(list.id)) continue;
    tables.push({ ...list, strings: decode(korean, decodedKo, list.id), englishStrings: decode(english, decodedEn, list.id) ?? {} });
    const table = tables.at(-1);
    for (const [label, target] of Object.entries(table.strings)) {
      const source = table.englishStrings[label];
      if (source && target && /[가-힣]/u.test(target)) textPairs.push({ source, target, tableId: list.id, label, group: 42, id: list.id });
    }
  }
  return { entries, tables, textPairs, missing, counts };
}

export async function extractCatalog(store, progress = () => {}) {
  const session = await openInstallation(store, progress, true), { build, found, content } = session;
  progress('현재 빌드의 기술·아이템·위상·정복자 ID 확인');
  const tocKey = found.get('base/coretoc.dat'), tocBytes = await content(tocKey);
  const toc = indexCoreTOC(tocBytes, [42, ...Object.keys(GROUPS).map(Number)]);
  progress('한국어 텍스트 사전 읽기 · 이미지 파일은 추출하지 않습니다');
  const koKey = found.get('base/stringlist-text-kokr.dat'), koBytes = await content(koKey);
  const korean = indexStringLists(koBytes);
  let enBytes, english = new Map(); const warnings = [];
  const enKey = found.get('base/stringlist-text-enus.dat');
  if (enKey) {
    progress('강화 기술과 웹사이트 수치 대조용 영어 텍스트 읽기');
    // If present but corrupt, fail the extraction rather than silently trusting it.
    try { enBytes = await content(enKey); english = indexStringLists(enBytes); }
    catch(error) {
      if (!['FILE_NOT_LOCAL','CASC_NOT_LOCAL'].includes(error.code)) throw error;
      warnings.push('영어 문자열이 로컬 설치에 없어 한국어 사전만 추출했습니다. 강화명·일반 수치 대조가 제한됩니다.');
    }
  } else warnings.push('영어 문자열이 설치되어 있지 않아 강화 기술 이름 대조와 일반 수치 연결이 제한됩니다.');
  progress('분류·ID·문자열 레이블로 한국어 사전 구성');
  const catalog = buildCatalog(toc, korean, english);
  if (!catalog.entries.length) throw new Error('한국어 게임 용어를 추출하지 못했습니다.');
  await session.verify();
  return { schemaVersion: 2, parserVersion: PARSER_VERSION, cacheKey: `${build.buildKey}:koKR:catalog`,
    locale: 'koKR', build, formatHash: toc.formatHash, ...catalog, warnings,
    extractedAt: new Date().toISOString(), extractionId: crypto.randomUUID(),
    source: { tocSha256: await sha256(tocBytes), tocEKey: tocKey,
      korean: { path: 'Base/StringList-Text-koKR.dat', eKey: koKey, sha256: await sha256(koBytes) },
      english: enBytes ? { path: 'Base/StringList-Text-enUS.dat', eKey: enKey, sha256: await sha256(enBytes) } : null },
    stats: session.stats() };
}
