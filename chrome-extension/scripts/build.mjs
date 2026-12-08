// Developer packaging only; the generated extension has no Node dependency.
import { copyFile, mkdir, readFile, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url), output = new URL('unpacked/', root);
const files = ['manifest.json', 'index.html', 'style.css', 'THIRD-PARTY-NOTICES.txt', 'popup.html', 'popup.css',
  'review.html','review.css','src/review.js','src/review-store.js','src/review-guards.js','src/review-page.js',
  'src/parser.js', 'src/catalog.js','src/worker.js', 'src/cache.js', 'src/app.js', 'src/terms.js', 'src/tooltip.js',
  'src/template-match.js','src/native-localizer.js','src/frame-routing.js','src/website-values.js','src/build-titles.js', 'src/content.js', 'src/popup.js'];
await mkdir(new URL('src/', output), { recursive: true });
for (const file of files) await copyFile(new URL(file, root), new URL(file, output));
const manifest = JSON.parse(await readFile(new URL('manifest.json', output), 'utf8'));
if (manifest.host_permissions || manifest.content_scripts || manifest.permissions.slice().sort().join(',') !== 'activeTab,scripting,unlimitedStorage') throw new Error('Unexpected permissions');
if (!manifest.content_security_policy.extension_pages.includes("connect-src 'none'")) throw new Error('Network must remain disabled');
const extensionId = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, digit => String.fromCharCode(97 + parseInt(digit, 16)));
if (extensionId !== 'nideiiedhohiokilojhkpeligglgmaek') throw new Error('Extension ID changed: existing cache would become inaccessible');
// Only remove the obsolete, generated background script; never touch browser storage.
await unlink(new URL('background.js', output)).catch(error => { if (error.code !== 'ENOENT') throw error; });
console.log(`Ready: ${output.pathname} (${files.length} files; no game data bundled)`);
console.log(`Extension ${manifest.version}: ${extensionId}; existing IndexedDB schema unchanged`);
