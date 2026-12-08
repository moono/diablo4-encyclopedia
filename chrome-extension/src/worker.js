import { extractDanceOfKnives, normalize } from './parser.js';
import { extractCatalog } from './catalog.js';
self.onmessage = async ({ data }) => {
  try {
    const files = new Map();
    for (const item of data.files) {
      // Pass the relative path explicitly; do not depend on File's nonstandard
      // webkitRelativePath property surviving structured cloning to a Worker.
      const { file } = item;
      const path = normalize(item.path);
      if (files.has(path)) throw new Error(`중복 파일 경로: ${path}`);
      files.set(path, file);
    }
    const store = {
      paths: [...files.keys()],
      async read(path, offset = 0, length) {
        const file = files.get(path), size = length ?? file.size;
        if (size > 256 * 1024 * 1024 || offset < 0 || offset + size > file.size) throw new Error(`파일 읽기 범위 오류: ${path}`);
        const bytes = new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
        if (bytes.length !== size) throw new Error(`파일 읽기가 완료되지 않았습니다: ${path}`);
        return bytes;
      }
    };
    const record = await (data.mode === 'single' ? extractDanceOfKnives : extractCatalog)(store, message => self.postMessage({ type: 'progress', message }));
    self.postMessage({ type: 'result', record });
  } catch (error) { self.postMessage({ type: 'error', message: `${error.name}: ${error.message}` }); }
};
