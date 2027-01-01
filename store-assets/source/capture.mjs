// Real extension, real page, real files: raw material for images and video.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import http from 'node:http';
const { launchExtension, sleep } = await import(process.env.FLASHDOC_REPO + '/scripts/lib/browser.mjs');
const [dir, out] = process.argv.slice(2);
const html = fs.readFileSync(new URL('./moons.html', import.meta.url), 'utf8');
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }); await new Promise((r) => server.listen(80, '127.0.0.1', r));
const site = { origin: 'http://orbit-notes.example', close: () => { server.closeAllConnections?.(); server.close(); } };
const MAP = '--host-resolver-rules=MAP orbit-notes.example 127.0.0.1';
const ext = await launchExtension(dir, { args: [MAP, '--no-proxy-server'], settings: { namingPattern: 'firstline', sourcePolicy: 'never', autoHideButton: false, organizeByType: false, folderPath: '' } });
const page = await ext.ctx.newPage();
const cdp = await ext.ctx.newCDPSession(page);
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
await page.goto(site.origin + '/moons'); await page.waitForSelector('.flashdoc-floating', { state: 'attached' });
const shot = async (name) => { const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(data, 'base64')); };
const geo = { drag: [] };
await page.mouse.move(5, 790); await sleep(300); await shot('page-plain');
// A real drag from the heading to the end of the list.
const [a, b] = await page.evaluate(() => { const f = document.querySelector('#sel h2').getBoundingClientRect(); const l = document.querySelector('#sel li:last-child'); const r = document.createRange(); r.selectNodeContents(l); const e = r.getBoundingClientRect(); return [[f.x + 1, f.y + f.height / 2], [e.right + 6, e.y + e.height / 2]]; });
const from = { x: a[0], y: a[1] }, to = { x: b[0], y: b[1] };
// The extension marks the text softly for a moment; single frames of that fade would flicker.
const still = await page.addStyleTag({ content: '.flashdoc-highlight{display:none!important}' });
await page.mouse.move(from.x, from.y); await page.mouse.down();
const N = 24;
for (let i = 1; i <= N; i++) { const t = i / N; const x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t; await page.mouse.move(x, y); await sleep(40); geo.drag.push([Math.round(x), Math.round(y)]); await shot('drag-' + String(i).padStart(2, '0')); }
await page.mouse.up(); await sleep(900); await still.evaluate((e) => e.remove()); await shot('chip');
const ui = () => page.evaluate(() => [...document.querySelectorAll('.flashdoc-contextual, [class*=flashdoc-ctx]')].filter((e) => e.getBoundingClientRect().width).map((e) => { const r = e.getBoundingClientRect(); return [String(e.className), e.dataset?.format || e.dataset?.slot || e.title || '', Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; }));
geo.ui = await ui(); geo.plain = await page.evaluate(() => getSelection().toString());
const target = await page.evaluate(() => { const e = [...document.querySelectorAll('.flashdoc-ctx-options *')].find((b) => /pdf/i.test(b.title + b.getAttribute('aria-label') + JSON.stringify(b.dataset)) && b.getBoundingClientRect().width); const r = e?.getBoundingClientRect(); return e && [e.className, e.title, r.x, r.y, r.width, r.height]; });
geo.pdfButton = target;
if (target) {
  await page.mouse.move(target[2] + target[4] / 2, target[3] + target[5] / 2, { steps: 8 }); await sleep(400); await shot('chip-hover');
  const [pdf] = await ext.captureDownloads(async () => { await page.mouse.down(); await page.mouse.up(); await sleep(260); await shot('saved-1'); await sleep(300); await shot('saved-2'); });
  geo.pdf = path.basename(pdf.filename); fs.copyFileSync(pdf.filename, path.join(out, 'out.pdf'));
  geo.toast = await page.evaluate(() => { const e = document.querySelector('.flashdoc-toast'); if (!e) return null; const r = e.getBoundingClientRect(); return [e.textContent, r.x, r.y, r.width, r.height]; });
}
const reselect = () => page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#sel')); getSelection().removeAllRanges(); getSelection().addRange(r); });
const menu = (id) => ext.sw.evaluate(async ({ url, id }) => { const tab = (await chrome.tabs.query({})).find((t) => t.url === url); globalThis.__flashDoc.onContextMenuClicked({ menuItemId: 'flashdoc-' + id, selectionText: '', frameId: 0 }, tab); }, { url: site.origin + '/moons', id });
geo.files = {};
for (const f of ['md', 'docx', 'html-document', 'json-document']) { await reselect(); const [d] = await ext.captureDownloads(() => menu(f)); geo.files[f] = path.basename(d.filename); fs.copyFileSync(d.filename, path.join(out, 'out-' + f + path.extname(d.filename))); }
await page.evaluate(() => { document.querySelector('.flashdoc-toast')?.remove(); });
await reselect(); await sleep(400); await menu('ai-context'); await sleep(1200); await shot('ai');
const ai = page.locator('#flashdoc-ai'); geo.ai = await ai.count();
geo.aiBox = await page.evaluate(() => { const h = document.getElementById('flashdoc-ai'); const e = h?.shadowRoot?.querySelector('[role=dialog], section, div'); const r = e?.getBoundingClientRect(); return r && [r.x, r.y, r.width, r.height]; });
geo.aiFields = await page.evaluate(() => [...(document.getElementById('flashdoc-ai')?.shadowRoot?.querySelectorAll('textarea,input,button') || [])].map((e) => [e.tagName, e.type, e.textContent || e.getAttribute('aria-label') || e.id]));
const note = page.locator('#flashdoc-ai textarea'); if (await note.count()) { await note.first().fill('Which moon should I look for first? Explain it for a beginner.'); await sleep(900); await shot('ai-note');
  const b = await page.evaluate(() => { const r = document.getElementById('flashdoc-ai').shadowRoot.querySelector('textarea').closest('[role],section,form,div').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }); geo.aiBox = b;
  const [f] = await ext.captureDownloads(() => page.getByRole('button', { name: 'Save as file' }).click()); geo.files.ai = path.basename(f.filename); fs.copyFileSync(f.filename, path.join(out, 'out-ai.md')); }
fs.writeFileSync(path.join(out, 'geo.json'), JSON.stringify(geo, null, 1));
await ext.close(); site.close();
