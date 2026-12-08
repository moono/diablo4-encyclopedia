import { sha256 } from './parser.js';
const encode = value => new TextEncoder().encode(JSON.stringify(value));
export function validateRecord(record) {
  if (!record || ![1,2].includes(record.schemaVersion) || record.locale !== 'koKR'
    || !/^\d+(?:\.\d+){3}$/.test(record.build?.version) || !/^[a-f0-9]{32}$/.test(record.build?.buildKey)
    || typeof record.extractedAt !== 'string' || !Number.isFinite(Date.parse(record.extractedAt))) throw new Error('지원하지 않는 캐시 형식입니다.');
  const checkEntry = r => {
    if (!Number.isSafeInteger(r.id) || r.id <= 0 || !Number.isSafeInteger(r.group) || typeof r.internalName !== 'string'
      || typeof r.name !== 'string' || !r.name || typeof r.descriptionRaw !== 'string' || !r.strings || typeof r.strings !== 'object') throw new Error('용어 레코드 형식 오류');
    for (const values of [r.strings,r.englishStrings ?? {}]) if (Object.entries(values).some(([k,v]) => k.length > 500 || typeof v !== 'string' || v.length > 100000)) throw new Error('문자열 형식 오류');
  };
  if (record.schemaVersion === 1) {
    checkEntry({...record,...record.power});
    if (record.power.group !== 29 || record.cacheKey !== `${record.build.buildKey}:koKR:29:${record.power.id}`) throw new Error('캐시 ID 불일치');
  } else {
    if (record.cacheKey !== `${record.build.buildKey}:koKR:catalog` || !Array.isArray(record.entries) || !record.entries.length
      || record.entries.length > 100000 || !Array.isArray(record.tables) || !Array.isArray(record.textPairs) || record.textPairs.length > 500000) throw new Error('전체 사전 캐시 형식 오류');
    const ids = new Set();
    for (const r of record.entries) {
      checkEntry(r); const key=`${r.group}:${r.id}`;
      if (ids.has(key)) throw new Error('중복 용어 ID'); ids.add(key);
    }
    for (const pair of record.textPairs) if (typeof pair.source !== 'string' || typeof pair.target !== 'string'
      || pair.source.length > 100000 || pair.target.length > 100000) throw new Error('양언어 문자열 형식 오류');
    for (const t of record.tables) if (!t.strings || !t.englishStrings || typeof t.internalName !== 'string') throw new Error('공통 문자열 표 오류');
  }
  return record;
}
export async function verifyEnvelope(item) {
  validateRecord(item?.record);
  if (item.cacheKey !== item.record.cacheKey || item.digest !== await sha256(encode(item.record))) throw new Error('캐시 무결성 검사에 실패했습니다. 게임 폴더에서 다시 추출하세요.');
  return item;
}
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('d4-local-lexicon', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('records', { keyPath: 'cacheKey' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('다른 탭이 저장소 업데이트를 막고 있습니다. 추출기 탭을 닫고 다시 시도하세요.'));
  });
}
export async function saveRecord(record) {
  validateRecord(record);
  const envelope = { cacheKey: record.cacheKey, digest: await sha256(encode(record)), record };
  await saveEnvelopes([envelope]); return envelope;
}
export async function saveEnvelopes(envelopes) {
  if (!Array.isArray(envelopes) || !envelopes.length || envelopes.length > 100) throw new Error('백업 항목 수 오류');
  const keys = new Set();
  for (const item of envelopes) { await verifyEnvelope(item); if (keys.has(item.cacheKey)) throw new Error('중복 캐시 키'); keys.add(item.cacheKey); }
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('records', 'readwrite', { durability: 'strict' });
      for (const envelope of envelopes) tx.objectStore('records').put(envelope);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error ?? new Error('캐시 저장 취소'));
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}
export async function deleteRecord(cacheKey) {
  const db=await openDb();
  try { await new Promise((resolve,reject)=>{
    const tx=db.transaction('records','readwrite',{durability:'strict'}); tx.objectStore('records').delete(cacheKey);
    tx.oncomplete=resolve; tx.onabort=()=>reject(tx.error ?? new Error('삭제 취소')); tx.onerror=()=>reject(tx.error);
  }); } finally {db.close();}
}
export async function loadRecords() {
  const db = await openDb(); let envelopes;
  try {
    envelopes = await new Promise((resolve, reject) => {
      const tx = db.transaction('records', 'readonly'), request = tx.objectStore('records').getAll();
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
  for (const item of envelopes) {
    await verifyEnvelope(item);
  }
  return envelopes.sort((a, b) => b.record.extractedAt.localeCompare(a.record.extractedAt));
}
