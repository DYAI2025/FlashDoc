#!/usr/bin/env node
/**
 * I10 / V5: how long a save takes, from the click to Chrome accepting the
 * download and to the finished file. A measurement, not a pass/fail check:
 * nobody has set a time limit yet.
 * Usage: node scripts/perf-measure.mjs <old-dir> <new-dir> [repeats]
 */
import fs from 'node:fs';
import { launchExtension, servePages, sleep, until } from './lib/browser.mjs';

const [oldDir, newDir, repeats = '5'] = process.argv.slice(2);
const table = (rows) => `<h2>Messreihe</h2><table><thead><tr><th>Nr.</th><th>Gerät</th><th>Ergebnis</th></tr></thead><tbody>${Array.from({ length: rows }, (_, i) => `<tr><td>${i + 1}</td><td>Gerät ${i + 1} im Dauertest</td><td><b>Bestanden</b> nach ${i % 60} Minuten</td></tr>`).join('')}</tbody></table>`;
const inputs = { 'short note': '<h2>Notiz</h2><p>Kurzer Text mit <b>fett</b> und <a href="https://example.org/">Link</a>.</p>', '100 rows': table(100), '1000 rows': table(1000) };
const site = await servePages(Object.fromEntries(Object.values(inputs).map((html, i) => [`/${i}`, `<!doctype html><title>P</title><main id="m">${html}</main>`])));
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const rows = [];

async function measure(version, dir, formats) {
  const ext = await launchExtension(dir, { settings: { autoHideButton: false, categoryShortcuts: formats.filter((f) => f.includes('-')).map((format) => ({ id: format, name: format, format })) } });
  await ext.sw.evaluate(() => {
    globalThis.times = {};
    chrome.downloads.onCreated.addListener((d) => { times[d.id] = { accepted: Date.now() }; });
    chrome.downloads.onChanged.addListener((d) => { if (d.state) times[d.id] = { ...times[d.id], done: Date.now(), state: d.state.current }; });
  });
  for (const [i, name] of Object.keys(inputs).entries()) {
    const page = await ext.ctx.newPage(); await page.goto(`${site.origin}/${i}`);
    await page.waitForSelector('.flashdoc-fab-option', { state: 'attached' });
    for (const format of formats) {
      const accepted = []; const done = []; let bytes = 0;
      for (let n = 0; n < Number(repeats); n++) {
        await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('m'))); await sleep(500); // the old version notices a selection late
        await ext.sw.evaluate(() => { globalThis.times = {}; });
        const start = await page.evaluate((f) => { const button = f.includes('-') ? [...document.querySelectorAll('.flashdoc-fab-option.flashdoc-shortcut')].find((b) => b.dataset.shortcutFormat === f) : document.querySelector(`.flashdoc-fab-option[data-format="${f}"]`); const now = Date.now(); button.click(); return now; }, format);
        const at = await until(() => ext.sw.evaluate(() => { const [t] = Object.entries(times); return t?.[1].done && t[1].accepted && { id: Number(t[0]), ...t[1] }; }), `${version} ${name} ${format}`, 60000);
        if (at.state !== 'complete') throw new Error(`${version} ${name} ${format}: ${at.state}`);
        accepted.push(at.accepted - start); done.push(at.done - start);
        const [file] = (await ext.downloads()).filter((d) => d.id === at.id); bytes = fs.statSync(file.filename).size;
      }
      rows.push({ version, name, format, accepted: median(accepted), acceptedMax: Math.max(...accepted), done: median(done), doneMax: Math.max(...done), bytes });
    }
    await page.close();
  }
  await ext.close();
}
await measure('before', oldDir, ['txt', 'md', 'pdf', 'docx']);
await measure('now', newDir, ['txt', 'md', 'pdf', 'docx', 'html-document', 'json-document']);
site.close();
console.log(`Median and slowest of ${repeats} saves, in milliseconds from the click.\n\n| Input | Format | Version | Accepted | Finished | File size |\n|---|---|---|---|---|---|`);
for (const r of rows.sort((a, b) => Object.keys(inputs).indexOf(a.name) - Object.keys(inputs).indexOf(b.name) || a.format.localeCompare(b.format) || (a.version < b.version ? -1 : 1))) console.log(`| ${r.name} | ${r.format} | ${r.version} | ${r.accepted} (${r.acceptedMax}) | ${r.done} (${r.doneMax}) | ${(r.bytes / 1024).toFixed(1)} KB |`);
