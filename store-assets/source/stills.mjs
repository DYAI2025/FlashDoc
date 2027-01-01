import { createRequire } from 'node:module'; const { chromium } = createRequire('/')('playwright'); import { execFileSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
const [out, only] = process.argv.slice(2); const url = pathToFileURL(new URL('./stills.html', import.meta.url).pathname).href;
const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 2 }); await p.goto(url); const names = await p.evaluate(() => NAMES);
for (const [n, [w, h]] of Object.entries(names)) { if (only && !n.includes(only)) continue; await p.setViewportSize({ width: w, height: h }); await p.goto(url + '?s=' + n); await p.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth)); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${out}/${n}@2.png` });
  execFileSync('convert', [`${out}/${n}@2.png`, '-filter', 'Lanczos', '-resize', `${w}x${h}!`, '-alpha', 'off', '-strip', `PNG24:${out}/${n}.png`]); }
await b.close();
