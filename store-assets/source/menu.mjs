// The real right-click menu, taken from the screen at double density.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import http from 'node:http';
const { launchExtension, sleep } = await import(process.env.FLASHDOC_REPO + '/scripts/lib/browser.mjs');
const [dir, out] = process.argv.slice(2);
const html = fs.readFileSync(new URL('./moons.html', import.meta.url), 'utf8');
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }); await new Promise((r) => server.listen(80, '127.0.0.1', r));
const site = { origin: 'http://orbit-notes.example', close: () => { server.closeAllConnections?.(); server.close(); } };
const MAP = '--host-resolver-rules=MAP orbit-notes.example 127.0.0.1';
const ext = await launchExtension(dir, { headless: false, settings: { sourcePolicy: 'never', autoHideButton: false }, args: [MAP, '--no-proxy-server', '--force-device-scale-factor=2', '--window-size=1280,900', '--window-position=0,0'] });
const key = (...k) => { for (const x of k) { execFileSync('xdotool', ['key', '--clearmodifiers', x]); execFileSync('sleep', ['0.35']); } };
const shot = (n) => execFileSync('import', ['-window', 'root', path.join(out, n + '.png')]);
const page = await ext.ctx.newPage(); await page.goto(site.origin + '/moons'); await page.waitForSelector('.flashdoc-floating', { state: 'attached' }); await page.bringToFront();
await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#sel')); getSelection().removeAllRanges(); getSelection().addRange(r); });
await sleep(800); shot('native-0');
execFileSync('xdotool', ['mousemove', '2550', '1790']); await sleep(200);
await page.mouse.click(230, 190, { button: 'right' }); await sleep(1200); shot('native-1');
key('Up', 'Up', 'Right'); await sleep(500); shot('native-2');
for (let i = 1; i <= 3; i++) { key('Down'); shot('m-d' + i); }
key('Right'); await sleep(700); shot('native-4');
key('Escape', 'Escape', 'Escape'); await ext.close(); site.close();
