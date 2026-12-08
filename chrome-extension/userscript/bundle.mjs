import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';

export const VERSION = '0.1.0';
export async function bundle(catalog) {
  if (catalog?.format !== 'd4-private-names' || catalog.schema !== 1 || !catalog.terms?.length) throw new Error('이름 사전 형식 오류');
  const files = ['src/terms.js', 'src/template-match.js', 'src/website-values.js', 'src/build-titles.js', 'src/native-localizer.js', 'userscript/runtime.js'];
  const sources = await Promise.all(files.map(file => readFile(new URL(`../${file}`, import.meta.url), 'utf8')));
  const json = JSON.stringify(catalog).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  const code = `// ==UserScript==
// @name         Diablo IV 한국어 이름 (개인용)
// @namespace    d4-private-lexicon
// @version      ${VERSION}
// @description  Maxroll 게임 이름 치환 · 클라이언트 ${catalog.build} · 이름만 적용
// @match        https://maxroll.gg/d4/*
// @match        https://www.maxroll.gg/d4/*
// @run-at       document-end
// @inject-into  content
// @grant        none
// ==/UserScript==

// Contains locally extracted game names. Personal file; do not publish.
// No downloads, credentials, remote dependencies or game descriptions.
(() => {
  'use strict';
  // Keep shared engine exports private, rather than overwriting page globals.
  const globalThis = {location};
${sources.slice(0, -1).join('\n')}
  // The shared localizer still handles names and build titles, but its prose
  // matcher is disabled. Client descriptions are not present in this package.
  globalThis.D4LexiconTemplates = {...globalThis.D4LexiconTemplates, createMatcher: () => () => null};
${sources.at(-1)}
  return globalThis.D4PrivateNames.start(${json});
})();
`;
  new Script(code, {filename: 'maxroll-d4-ko.user.js'});
  return code;
}
