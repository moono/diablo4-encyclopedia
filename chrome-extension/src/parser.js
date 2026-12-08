// CASC/TVFS/CoreTOC layout adapted from WiseOwl.Casc (MIT). See THIRD-PARTY-NOTICES.txt.
// Browser APIs only: this module never opens paths or launches a native process.
const utf8 = new TextDecoder('utf-8', { fatal: true });
const ascii = new TextDecoder('ascii');
const LIMIT = 256 * 1024 * 1024;
export const PARSER_VERSION = '0.3.0';
export const TARGET = 'Rogue_DanceOfKnives';
export const normalize = path => path.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '').toLowerCase();
export const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
export async function sha256(bytes) { return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))); }
export function check(bytes, offset, size) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 || size < 0 || offset + size > bytes.length)
    throw new Error(`파일 범위를 벗어난 데이터: ${offset} + ${size} / ${bytes.length}`);
}
const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
function u32(b, p, little = true) { check(b, p, 4); return view(b).getUint32(p, little); }
function slice(b, p, n) { check(b, p, n); return b.subarray(p, p + n); }
function signature(b, text) { return ascii.decode(slice(b, 0, text.length)) === text; }
function concat(parts, length) {
  if (length > LIMIT) throw new Error('디코딩 크기가 시제품의 256 MiB 제한을 초과합니다.');
  const output = new Uint8Array(length); let p = 0;
  for (const part of parts) { output.set(part, p); p += part.length; }
  return output;
}

export async function decodeBlte(b, depth = 0) {
  if (depth > 8 || !signature(b, 'BLTE')) throw new Error('지원하지 않는 BLTE 헤더입니다.');
  const headerSize = u32(b, 4, false);
  const chunks = [];
  if (headerSize === 0) chunks.push({ offset: 8, size: b.length - 8 });
  else {
    check(b, 8, 4);
    if (b[8] !== 15) throw new Error('지원하지 않는 BLTE 청크 형식입니다.');
    const count = b[9] * 65536 + b[10] * 256 + b[11];
    if (!count || headerSize !== 12 + count * 24) throw new Error('BLTE 청크 표 크기가 잘못되었습니다.');
    check(b, 0, headerSize); let p = headerSize;
    for (let i = 0; i < count; i++) {
      const size = u32(b, 12 + i * 24, false), expected = u32(b, 16 + i * 24, false);
      check(b, p, size); chunks.push({ offset: p, size, expected }); p += size;
    }
    if (p !== b.length) throw new Error('BLTE 청크 길이가 파일 길이와 다릅니다.');
  }
  let total = 0; const decoded = [];
  for (const chunk of chunks) {
    const payload = slice(b, chunk.offset + 1, chunk.size - 1); let result;
    if (b[chunk.offset] === 78) result = payload;
    else if (b[chunk.offset] === 90) {
      const reader = new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
      const parts = []; let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read(); if (done) break;
          size += value.length;
          if (size + total > LIMIT || (chunk.expected !== undefined && size > chunk.expected))
            throw new Error('압축 해제 결과가 허용된 크기를 초과했습니다.');
          parts.push(value);
        }
      } catch (error) { await reader.cancel().catch(() => {}); throw error; }
      result = concat(parts, size);
    } else if (b[chunk.offset] === 70) result = await decodeBlte(payload, depth + 1);
    else if (b[chunk.offset] === 69) throw new Error('암호화된 BLTE 청크는 이 시제품에서 지원하지 않습니다.');
    else throw new Error(`알 수 없는 BLTE 압축 모드: ${b[chunk.offset]}`);
    if (chunk.expected !== undefined && result.length !== chunk.expected) throw new Error('BLTE 압축 해제 길이가 다릅니다.');
    total += result.length; if (total > LIMIT) throw new Error('BLTE 크기 제한 초과'); decoded.push(result);
  }
  return concat(decoded, total);
}

export function readBuildInfo(b) {
  const rows = utf8.decode(b).replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(r => r.split('|'));
  const headers = rows.shift().map(h => h.split('!')[0]);
  const builds = rows.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i]]))).filter(r => r.Active === '1');
  if (builds.length !== 1) throw new Error('활성 게임 빌드를 하나로 확인할 수 없습니다.');
  const build = builds[0];
  if (!/^[a-f0-9]{32}$/i.test(build['Build Key'])) throw new Error('게임 Build Key가 잘못되었습니다.');
  if (!build.Tags?.includes('koKR')) throw new Error('한국어 게임 데이터가 설치되어 있지 않습니다.');
  return { version: build.Version, buildKey: build['Build Key'].toLowerCase(), locale: 'koKR' };
}

function readConfig(b) {
  const cfg = new Map();
  for (const line of utf8.decode(b).split(/\r?\n/)) {
    const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*?)\s*$/);
    if (match) cfg.set(match[1], match[2].split(/\s+/));
  }
  if (!/^[a-f0-9]{32}$/i.test(cfg.get('vfs-root')?.[1] ?? '')) throw new Error('vfs-root가 없는 빌드 설정입니다.');
  return cfg;
}

export function findIndexEntry(b, key) {
  const target = key.slice(0, 18).match(/../g).map(n => parseInt(n, 16));
  const p = Math.ceil((8 + u32(b, 0)) / 16) * 16;
  const size = u32(b, p); check(b, p + 8, size);
  if (size % 18) throw new Error('CASC 색인 항목 크기가 잘못되었습니다.');
  const dv = view(b);
  for (let q = p + 8; q < p + 8 + size; q += 18) {
    if (b[q] !== target[0]) continue;
    let equal = true;
    for (let i = 1; i < 9; i++) if (b[q + i] !== target[i]) { equal = false; break; }
    if (!equal) continue;
    const low = dv.getUint32(q + 10, false);
    return { archive: b[q + 9] * 4 + (low >>> 30), offset: low & 0x3fffffff, size: dv.getUint32(q + 14, true) };
  }
  return null;
}

// Parses only the directory structure. Nested manifests are read by the caller.
export function tvfsEntries(b, prefix = '') {
  if (!signature(b, 'TVFS') || b[4] !== 1 || b[6] !== 9) throw new Error('지원하지 않는 TVFS 버전입니다.');
  const pathOff = u32(b, 12, false), pathSize = u32(b, 16, false);
  const vfsOff = u32(b, 20, false), vfsSize = u32(b, 24, false);
  const cftOff = u32(b, 28, false), cftSize = u32(b, 32, false);
  check(b, pathOff, pathSize); check(b, vfsOff, vfsSize); check(b, cftOff, cftSize);
  const width = cftSize > 0xffffff ? 4 : cftSize > 0xffff ? 3 : cftSize > 0xff ? 2 : 1;
  const entries = [];
  function walk(start, end, saved, depth = 0) {
    if (depth > 100) throw new Error('TVFS 디렉터리 깊이 제한 초과');
    let p = start, path = saved;
    const ensure = n => { if (p + n > end) throw new Error('TVFS 경로 표가 손상되었습니다.'); };
    while (p < end) {
      if (b[p] === 0) { path += '/'; p++; }
      if (p < end && b[p] !== 255) { const len = b[p++]; ensure(len); path += ascii.decode(b.subarray(p, p + len)); p += len; }
      if (p < end && b[p] === 0) { path += '/'; p++; }
      if (p >= end) throw new Error('TVFS 경로 끝에 노드가 없습니다.');
      if (b[p] !== 255) { path += '/'; continue; }
      ensure(5); const value = u32(b, p + 1, false); p += 5;
      if (value & 0x80000000) {
        const length = (value & 0x7fffffff) - 4; if (length < 0) throw new Error('TVFS 폴더 크기 오류');
        ensure(length); walk(p, p + length, path, depth + 1); p += length;
      } else {
        if (value + 9 + width > vfsSize) throw new Error('TVFS VFS 범위 오류');
        const q = vfsOff + value, spans = b[q];
        if (spans < 1 || spans > 224) throw new Error('TVFS span 개수 오류');
        let cft = 0; for (let i = 0; i < width; i++) cft = cft * 256 + b[q + 9 + i];
        if (cft + 9 > cftSize) throw new Error('TVFS CFT 범위 오류');
        entries.push({ path: normalize(path), key: hex(b.subarray(cftOff + cft, cftOff + cft + 9)), spans });
      }
      path = saved;
    }
  }
  let start = pathOff;
  if (pathSize > 5 && b[start] === 255) {
    if (!(u32(b, start + 1, false) & 0x80000000)) throw new Error('TVFS 루트가 폴더가 아닙니다.'); start += 5;
  }
  walk(start, pathOff + pathSize, prefix); return entries;
}

export function resolveSkill(b, target = TARGET) {
  const modern = u32(b, 0) === 0xbcde6611, n = modern ? u32(b, 4) : u32(b, 0), start = modern ? 8 : 4;
  if (n < 43 || n > 1000) throw new Error('지원하지 않는 CoreTOC 그룹 수입니다.');
  const header = start + 16 * n + 4; check(b, 0, header);
  function find(group, wanted) {
    const count = u32(b, start + group * 4), groupStart = header + u32(b, start + n * 4 + group * 4);
    check(b, groupStart, count * 12); const strings = groupStart + count * 12;
    const matches = [];
    for (let i = 0; i < count; i++) {
      const p = groupStart + i * 12, nameStart = strings + u32(b, p + 8);
      check(b, nameStart, 1); const end = b.indexOf(0, nameStart);
      if (end < 0 || end - nameStart > 4096) throw new Error('CoreTOC 이름 길이 오류');
      const name = ascii.decode(b.subarray(nameStart, end));
      if (name === wanted) {
        if (u32(b, p) !== group) throw new Error('CoreTOC 그룹 불일치');
        matches.push({ group, id: u32(b, p + 4), internalName: name });
      }
    }
    if (matches.length !== 1) throw new Error(`${wanted}: 고유한 게임 ID를 찾지 못했습니다 (${matches.length}).`);
    return matches[0];
  }
  const formatHash = u32(b, start + 12 * n + 42 * 4);
  if (formatHash !== 1340376443) throw new Error(`StringList 스키마가 변경되었습니다 (${formatHash}). 파서 업데이트가 필요합니다.`);
  return { power: find(29, target), stringList: find(42, 'Power_' + target), formatHash };
}

export function extractStringList(b, id) {
  const body = indexStringLists(b).get(id);
  if (!body) throw new Error(`한국어 StringList ${id}를 찾지 못했습니다.`);
  const strings = decodeStringTable(body);
  if (!strings.name || !strings.desc || !/[가-힣]/u.test(strings.name)) throw new Error('한국어 이름/설명이 없는 항목입니다.');
  return { strings, body };
}

export function indexStringLists(b) {
  if (u32(b, 0) !== 0x44cf00f5) throw new Error('StringList 컨테이너 형식이 다릅니다.');
  const count = u32(b, 4); check(b, 8, count * 8); let cursor = 8 + count * 8;
  const bodies = new Map();
  for (let i = 0; i < count; i++) {
    const sno = u32(b, 8 + 8 * i), size = u32(b, 12 + 8 * i); cursor = Math.ceil(cursor / 8) * 8;
    check(b, cursor, size);
    if (size < 4 || u32(b, cursor) !== sno) throw new Error('StringList 색인/본문 ID가 일치하지 않습니다.');
    if (bodies.has(sno)) throw new Error('중복 StringList ID');
    bodies.set(sno, b.subarray(cursor, cursor + size));
    cursor += size;
  }
  return bodies;
}

export function decodeStringTable(body) {
  function descriptor(p) {
    check(body, p, 16);
    if (u32(body, p) || u32(body, p + 4)) throw new Error('StringList 포인터 형식 변경');
    const start = u32(body, p + 8), size = u32(body, p + 12); check(body, start, size); return { start, size };
  }
  function string(p) { const { start, size } = descriptor(p); return utf8.decode(body.subarray(start, start + size)).replace(/\0+$/, ''); }
  const { start, size } = descriptor(8);
  if (size % 40) throw new Error('StringTableEntry 크기 불일치');
  const strings = Object.create(null);
  for (let p = start; p < start + size; p += 40) {
    const label = string(p); if (Object.hasOwn(strings, label)) throw new Error(`중복 문자열 레이블: ${label}`);
    strings[label] = string(p + 16);
  }
  return strings;
}

export function indexCoreTOC(b, groups) {
  const modern = u32(b, 0) === 0xbcde6611, n = modern ? u32(b, 4) : u32(b, 0), start = modern ? 8 : 4;
  if (n < 43 || n > 1000) throw new Error('지원하지 않는 CoreTOC 그룹 수입니다.');
  const header = start + 16 * n + 4; check(b, 0, header);
  const formatHash = u32(b, start + 12 * n + 42 * 4);
  if (formatHash !== 1340376443) throw new Error(`StringList 스키마가 변경되었습니다 (${formatHash}). 파서 업데이트가 필요합니다.`);
  const records = [], seen = new Set(), names = new Set();
  for (const group of groups) {
    if (!Number.isInteger(group) || group < 0 || group >= n) continue;
    const count = u32(b, start + group * 4), base = header + u32(b, start + n * 4 + group * 4);
    check(b, base, count * 12);
    for (let i = 0; i < count; i++) {
      const p = base + i * 12, id = u32(b, p + 4), offset = base + count * 12 + u32(b, p + 8);
      if (u32(b, p) !== group) throw new Error('CoreTOC 그룹 불일치');
      check(b, offset, 1); const end = b.indexOf(0, offset);
      if (end < 0 || end - offset > 4096) throw new Error('CoreTOC 이름 길이 오류');
      const internalName = ascii.decode(b.subarray(offset, end));
      // The shipped TOC contains redacted entries consisting only of spaces.
      // They cannot establish an identity and must not participate in matching.
      if (!internalName.trim()) continue;
      if (seen.has(`${group}:${id}`) || names.has(`${group}:${internalName}`)) throw new Error(`CoreTOC ID 또는 이름 중복: ${group}:${id}:${internalName}`);
      seen.add(`${group}:${id}`); names.add(`${group}:${internalName}`);
      records.push({ group, id, internalName });
    }
  }
  return { records, formatHash };
}

// store contract: paths:string[], read(path, offset?, length?):Promise<Uint8Array>.
// Browser supplies File.slice; tests supply an explicit read-only Node adapter.
export async function openInstallation(store, progress = () => {}, bilingual = false) {
  const started = performance.now(); let bytesRead = 0, archiveReads = 0;
  const paths = new Map(store.paths.map(p => [normalize(p), p]));
  const read = async (path, offset, length) => {
    const actual = paths.get(normalize(path)); if (!actual) { const error=new Error(`설치 폴더에 필요한 파일이 없습니다: ${path}`);error.code='FILE_NOT_LOCAL';throw error; }
    const b = await store.read(actual, offset, length); bytesRead += b.length; return b;
  };
  progress('설치 빌드와 한국어 언어팩 확인');
  const buildBytes = await read('.build.info'), build = readBuildInfo(buildBytes);
  const k = build.buildKey;
  const config = readConfig(await read(`Data/config/${k.slice(0, 2)}/${k.slice(2, 4)}/${k}`));
  const latest = new Map();
  for (const path of paths.keys()) {
    const m = path.match(/^data\/data\/([a-f0-9]{2})[a-f0-9]{8}\.idx$/);
    if (m && (!latest.has(m[1]) || path > latest.get(m[1]))) latest.set(m[1], path);
  }
  if (!latest.size) throw new Error('CASC .idx 색인이 없는 설치 폴더입니다.');
  const indexes = [];
  for (const path of [...latest.values()].sort()) indexes.push(await read(path));
  const decodedCache = new Map();
  async function content(key, keep = false) {
    const short = key.slice(0, 18); if (decodedCache.has(short)) return decodedCache.get(short);
    let entry;
    for (const idx of indexes) { entry = findIndexEntry(idx, short); if (entry) break; }
    if (!entry) { const error=new Error(`로컬 CASC 색인에서 데이터를 찾지 못했습니다: ${short}`);error.code='CASC_NOT_LOCAL';throw error; }
    if (entry.size < 38 || entry.size > LIMIT) throw new Error('CASC 레코드 크기 오류');
    const envelope = await read(`Data/data/data.${String(entry.archive).padStart(3, '0')}`, entry.offset, entry.size); archiveReads++;
    const actualKey = hex(envelope.slice(0, 16).reverse());
    if (!actualKey.startsWith(short)) throw new Error('CASC 색인과 보관 파일의 EKey가 다릅니다.');
    const decoded = await decodeBlte(envelope.subarray(30));
    if (keep) decodedCache.set(short, decoded); return decoded;
  }
  progress('CASC 색인에서 CoreTOC와 한국어 StringList 위치 탐색');
  const nested = new Set([...config].filter(([name]) => /^vfs-(root|\d+)$/.test(name)).map(([, values]) => values[1]?.slice(0, 18)));
  const wanted = new Set(['base/coretoc.dat', 'base/stringlist-text-kokr.dat']), found = new Map(), ancestors = new Set();
  if (bilingual) wanted.add('base/stringlist-text-enus.dat');
  async function walk(key, prefix = '', depth = 0) {
    if (depth > 20 || ancestors.has(key)) throw new Error('TVFS 재귀 참조 오류');
    ancestors.add(key);
    const entries = tvfsEntries(await content(key, true), prefix);
    for (const e of entries) {
      if (wanted.has(e.path)) {
        if (e.spans !== 1) throw new Error(`다중 span 파일은 지원하지 않습니다: ${e.path}`);
        if (found.has(e.path) && found.get(e.path) !== e.key) throw new Error('중복 TVFS 경로'); found.set(e.path, e.key);
      } else if (nested.has(e.key) && [...wanted].some(p => p.startsWith(e.path + '/'))) {
        await walk(e.key, e.path + '/', depth + 1);
      }
    }
    ancestors.delete(key);
  }
  await walk(config.get('vfs-root')[1].slice(0, 18));
  for (const p of wanted) if (!found.has(p) && p !== 'base/stringlist-text-enus.dat') throw new Error(`TVFS에서 ${p} 경로를 찾지 못했습니다.`);
  decodedCache.clear();
  return {
    build, found, content,
    async verify() {
      if (hex(await read('.build.info')) !== hex(buildBytes)) throw new Error('추출 중 게임 빌드가 변경되었습니다. 업데이트 완료 후 다시 선택하세요.');
    },
    stats: () => ({ filesSelected: store.paths.length, bytesRead, archiveReads, durationMs: Math.round(performance.now() - started) })
  };
}

export async function extractDanceOfKnives(store, progress = () => {}) {
  const session = await openInstallation(store, progress), { build, found, content } = session;
  progress('게임 CoreTOC에서 칼날의 춤 Power ID와 StringList ID 확인');
  const tocKey = found.get('base/coretoc.dat'), toc = await content(tocKey), resolved = resolveSkill(toc);
  progress(`Power ${resolved.power.id}: 한국어 이름과 설명 추출`);
  const stringsKey = found.get('base/stringlist-text-kokr.dat'), combined = await content(stringsKey);
  const { strings, body } = extractStringList(combined, resolved.stringList.id);
  await session.verify();
  const result = {
    schemaVersion: 1, parserVersion: PARSER_VERSION, locale: 'koKR', build, ...resolved,
    name: strings.name, descriptionRaw: strings.desc, strings,
    extractedAt: new Date().toISOString(), extractionId: crypto.randomUUID(),
    source: { tocPath: 'Base/CoreTOC.dat', tocEKey: tocKey, tocSha256: await sha256(toc),
      stringsPath: 'Base/StringList-Text-koKR.dat', stringsEKey: stringsKey, stringListSha256: await sha256(body) },
    stats: session.stats()
  };
  result.cacheKey = `${build.buildKey}:koKR:29:${result.power.id}`;
  return result;
}
