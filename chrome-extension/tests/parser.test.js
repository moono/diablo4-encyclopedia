import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { decodeBlte, extractStringList, findIndexEntry, readBuildInfo, resolveSkill, tvfsEntries } from '../src/parser.js';
const bytes = s => new TextEncoder().encode(s);
function blte(mode, data) { return new Uint8Array([...bytes('BLTE'), 0, 0, 0, 0, mode.charCodeAt(0), ...data]); }

test('BLTE decodes Korean UTF-8 through raw, zlib and nested chunks', async () => {
  const original = bytes('칼날의 춤 · 123% {if:SF_58}');
  for (const b of [blte('N', original), blte('Z', deflateSync(original)), blte('F', blte('N', original))])
    assert.deepEqual(await decodeBlte(b), original);
});
test('BLTE rejects encrypted, unsupported and truncated content', async () => {
  await assert.rejects(decodeBlte(blte('E', bytes('secret'))), /암호화/);
  await assert.rejects(decodeBlte(blte('?', bytes('bad'))), /알 수 없는/);
  await assert.rejects(decodeBlte(bytes('BLTE')), /범위/);
  await assert.rejects(decodeBlte(blte('Z', new Uint8Array([0, 1, 2]))));
});
test('BLTE validates the chunk table and expected decompressed size', async () => {
  const b = new Uint8Array(39); b.set(bytes('BLTE')); const d = new DataView(b.buffer);
  d.setUint32(4, 36); b.set([15, 0, 0, 1], 8); d.setUint32(12, 3); d.setUint32(16, 2); b.set([78, 65, 66], 36);
  assert.deepEqual(await decodeBlte(b), bytes('AB'));
  d.setUint32(16, 3); await assert.rejects(decodeBlte(b), /길이/);
});
test('build selection rejects missing Korean packs or ambiguous active builds', () => {
  const header = 'Active!DEC:1|Build Key!HEX:16|Version!STRING:0|Tags!STRING:0\n';
  const row = '1|0123456789abcdef0123456789abcdef|3.2.4.74043|koKR text?';
  assert.equal(readBuildInfo(bytes(header + row)).locale, 'koKR');
  assert.throws(() => readBuildInfo(bytes(header + row.replace('koKR', 'enUS'))), /한국어/);
  assert.throws(() => readBuildInfo(bytes(header + row + '\n' + row)), /하나/);
});
test('CASC key comparison retains all nine bytes and unpacks archive offsets', () => {
  const b = new Uint8Array(58), d = new DataView(b.buffer); d.setUint32(0, 16, true); d.setUint32(32, 18, true);
  b.set([1,2,3,4,5,6,7,8,9,2], 40); d.setUint32(50, 0xc0000042); d.setUint32(54, 100, true);
  assert.deepEqual(findIndexEntry(b, '010203040506070809'), { archive: 11, offset: 66, size: 100 });
  assert.equal(findIndexEntry(b, '110203040506070809'), null);
  d.setUint32(32, 19, true); assert.throws(() => findIndexEntry(b, '010203040506070809'));
});
test('CoreTOC obtains both IDs from names, without relying on the known game IDs', () => {
  const n = 43, header = 12 + n * 16, names = ['Rogue_DanceOfKnives', 'Power_Rogue_DanceOfKnives'];
  const lengths = names.map(s => 13 + s.length), b = new Uint8Array(header + lengths[0] + lengths[1]);
  const d = new DataView(b.buffer); d.setUint32(0, 0xbcde6611, true); d.setUint32(4, n, true);
  let pos = 0;
  for (const [i, group] of [29, 42].entries()) {
    d.setUint32(8 + group * 4, 1, true); d.setUint32(8 + n * 4 + group * 4, pos, true);
    d.setUint32(header + pos, group, true); d.setUint32(header + pos + 4, 9001 + i, true);
    b.set(bytes(names[i]), header + pos + 12); pos += lengths[i];
  }
  d.setUint32(8 + n * 12 + 42 * 4, 1340376443, true);
  const skill = resolveSkill(b); assert.equal(skill.power.id, 9001); assert.equal(skill.stringList.id, 9002);
  d.setUint32(8 + n * 12 + 42 * 4, 99, true); assert.throws(() => resolveSkill(b), /스키마/);
});
test('combined StringList rejects a misleading index/body SNO association', () => {
  const b = new Uint8Array(20), d = new DataView(b.buffer);
  d.setUint32(0, 0x44cf00f5, true); d.setUint32(4, 1, true); d.setUint32(8, 10, true); d.setUint32(12, 4, true); d.setUint32(16, 11, true);
  assert.throws(() => extractStringList(b, 10), /ID가 일치/);
});
test('malformed TVFS does not follow out-of-range tables', () => {
  const b = new Uint8Array(40); b.set(bytes('TVFS')); b[4] = 1; b[6] = 9;
  new DataView(b.buffer).setUint32(12, 10000);
  assert.throws(() => tvfsEntries(b), /범위/);
});
