// A tiny local web server: npm start, then open the address it prints.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', json: 'application/json', wav: 'audio/wav', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json', gz: 'application/octet-stream' };
export const serve = (port = 0) => new Promise(done => {
  const s = http.createServer(async (q, r) => {
    const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(root + path.sep)) return r.writeHead(403).end();
    try { const b = await readFile(f); r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }).end(b); } catch { r.writeHead(404).end(); }
  }).listen(port, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}/`, close: () => { s.close(); s.closeAllConnections(); } }));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('Open ' + (await serve(8080)).url);
