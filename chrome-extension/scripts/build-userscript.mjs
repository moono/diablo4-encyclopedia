// Personal, offline packaging. This Node adapter never ships to the iPad.
import {readdir, open, mkdir, readFile, writeFile, stat, rename} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {extractCatalog} from '../src/catalog.js';
import {namesCatalog, readBackup} from '../userscript/catalog.mjs';
import {bundle, VERSION} from '../userscript/bundle.mjs';

const args = process.argv.slice(2);
if (args.length !== 2 || !['--game', '--input'].includes(args[0])) {
  console.error('사용법: npm run build:userscript -- --game "C:\\Program Files (x86)\\Diablo IV"\n또는: npm run build:userscript -- --input "사전-백업.json"');
  process.exitCode = 1;
} else {
  let records;
  if (args[0] === '--input') {
    if ((await stat(args[1])).size > 128 * 1024 * 1024) throw new Error('백업 크기 제한: 128 MiB');
    records = await readBackup(JSON.parse(await readFile(args[1], 'utf8')));
  } else {
    const root = path.resolve(args[1]), paths = [];
    async function walk(relative = '') {
      for (const entry of await readdir(path.join(root, relative), {withFileTypes: true})) {
        const p = path.join(relative, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) await walk(p); else if (entry.isFile()) paths.push(p);
      }
    }
    await walk();
    records = [await extractCatalog({paths, async read(p, offset = 0, length) {
      const handle = await open(path.join(root, p), 'r');
      try {
        const size = length ?? (await handle.stat()).size;
        if (size > 256 * 1024 * 1024) throw new Error('Read size limit');
        const bytes = new Uint8Array(size); let done = 0;
        while (done < size) {
          const {bytesRead} = await handle.read(bytes, done, size - done, offset + done);
          if (!bytesRead) throw new Error('Unexpected EOF');
          done += bytesRead;
        }
        return bytes;
      } finally {await handle.close();}
    }}, console.log)];
  }
  const catalog = namesCatalog(records), code = await bundle(catalog);
  const output = new URL('../private-userscript/', import.meta.url);
  await mkdir(output, {recursive: true});
  const name = 'maxroll-d4-ko.user.js', temp = new URL(`${name}.tmp`, output);
  await writeFile(temp, code, 'utf8');
  await rename(temp, new URL(name, output));
  await writeFile(new URL('INSTALL-ko.txt', output), await readFile(new URL('../userscript/INSTALL-ko.txt', import.meta.url)));
  const summary = {version: VERSION, gameBuild: catalog.build, names: catalog.terms.length, mercenaries: catalog.mercenaries.length,
    modifierNames: catalog.terms.reduce((n, row) => n + (row[5]?.length ?? 0), 0), classNames: catalog.classes.length,
    bytes: Buffer.byteLength(code), sha256: createHash('sha256').update(code).digest('hex'),
    generatedAt: new Date().toISOString(), includesDescriptions: false, networkRequests: 0, ipadTested: false};
  await writeFile(new URL('build-info.json', output), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({file: new URL(name, output).pathname, ...summary}, null, 2));
}
