// Draws the film frame by frame. usage: video.mjs <outdir> <from> <to> <step> [scale]
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
const { chromium } = createRequire('/')('playwright');
const [out, from, to, step, scale = 1] = process.argv.slice(2); const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURI(q.url.split('?')[0])); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', types[path.extname(f)] || 'text/plain'); fs.createReadStream(f).pipe(r); }); await new Promise((r) => srv.listen(0, r));
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }); p.on('pageerror', (e) => console.error(String(e)));
await p.goto(`http://127.0.0.1:${srv.address().port}/src/video.html`); await p.evaluate(() => window.ready); const cdp = await p.context().newCDPSession(p);
for (let f = +from; f < +to; f += +step) { await p.evaluate((t) => render(t), f / 30); const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, clip: { x: 0, y: 0, width: 1920, height: 1080, scale: +scale } }); fs.writeFileSync(path.join(out, String(f).padStart(5, '0') + '.jpg'), Buffer.from(data, 'base64')); }
await b.close(); srv.close();
