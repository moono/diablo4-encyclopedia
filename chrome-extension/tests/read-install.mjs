// Development verification only. This adapter is never imported by the extension.
import { readdir, open, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { extractDanceOfKnives } from '../src/parser.js';
import { extractCatalog } from '../src/catalog.js';
const full = process.argv.includes('--catalog');
const root = path.resolve(process.argv[2] ?? 'C:/Program Files (x86)/Diablo IV');
const paths = [];
async function walk(relative = '') {
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const p = path.join(relative, entry.name);
    if (entry.isDirectory()) await walk(p); else if (entry.isFile()) paths.push(p);
  }
}
await walk();
const record = await (full ? extractCatalog : extractDanceOfKnives)({ paths, async read(p, offset = 0, length) {
  const handle = await open(path.join(root, p), 'r');
  try {
    const size = length ?? (await handle.stat()).size;
    if (size > 256 * 1024 * 1024) throw new Error('Read size limit');
    const buffer = new Uint8Array(size); let done = 0;
    while (done < size) { const { bytesRead } = await handle.read(buffer, done, size - done, offset + done); if (!bytesRead) throw new Error('Unexpected EOF'); done += bytesRead; }
    return buffer;
  } finally { await handle.close(); }
}}, message => console.log(message));
const known = full ? record.entries.find(r => r.group === 29 && r.id === 1690398) : record;
if (known.name !== '칼날의 춤' || !known.descriptionRaw.includes('칼날')) throw new Error('Known-install comparison failed');
await mkdir(new URL('../test-results/', import.meta.url), { recursive: true });
await writeFile(new URL(`../test-results/${full ? 'catalog-extraction' : 'node-extraction'}.json`, import.meta.url), JSON.stringify(record, null, 2));
console.log(JSON.stringify({ name: record.name, power: record.power, stringList: record.stringList, build: record.build, source: record.source, stats: record.stats, counts: record.counts, warnings: record.warnings, strings: record.strings ? Object.keys(record.strings).length : undefined, missing: record.missing?.length }, null, 2));
