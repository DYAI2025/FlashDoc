#!/usr/bin/env node
/**
 * I09 / FLAS-15: language, keyboard, contrast, zoom and direction of popup,
 * options, page UI and failure message. Automatic rules (axe) find only a part
 * of all barriers; this is no proof of WCAG conformity.
 * Usage: node scripts/ui-e2e.mjs <extracted-zip-dir> [part/parts]
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { launchExtension, servePages, createChecks, sleep, until } from './lib/browser.mjs';

const { depsRequire } = createRequire(import.meta.url)('./lib/parsers.cjs');
const AXE = fs.readFileSync(depsRequire.resolve('axe-core/axe.min.js'), 'utf8');
const { check, state } = createChecks();
const root = process.argv[2] || '.';
const [part, parts] = (process.argv[3] || '1/1').split('/').map(Number);
const site = await servePages({ '/p': '<!doctype html><html lang="en"><title>P</title><main><button id="own">Page button</button><p id="one">Text that is marked for this test</p></main></html>' });
const text = (locale, key) => JSON.parse(fs.readFileSync(`${root}/_locales/${locale}/messages.json`, 'utf8'))[key].message;

async function violations(page, context = 'document') {
  await page.evaluate(AXE + ';0');
  return page.evaluate(async (selector) => (await axe.run(selector === 'document' ? document : selector, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] }))
    .violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.flat().join(' ')} ${(n.any[0]?.data?.contrastRatio) ?? ''}`)), context);
}

// axe gives up on gradients, which are nearly everywhere here. So the real
// background is taken from a picture of the page without its text.
async function lowContrast(page) {
  const texts = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found = [];
    for (let node; (node = walker.nextNode());) {
      const e = node.parentElement;
      if (!/[\p{L}\p{N}]/u.test(node.nodeValue) || e.closest(':disabled,script,style,option,[aria-hidden=true]') || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const style = getComputedStyle(e);
      if (style.webkitBackgroundClip === 'text') continue; // the two titles: gradient of --green-text and --gold-text, both measured elsewhere
      let opacity = 1; for (let up = e; up; up = up.parentElement) opacity *= getComputedStyle(up).opacity;
      found.push({ name: `${e.id ? '#' + e.id : e.className || e.tagName}: ${node.nodeValue.trim().slice(0, 20)}`, color: style.webkitTextFillColor, opacity, large: parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && style.fontWeight >= 700), x: box.x + scrollX, y: box.y + scrollY, w: box.width, h: box.height });
    }
    return found;
  });
  const style = await page.addStyleTag({ content: '* { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; transition: none !important; }' });
  const picture = (await page.screenshot({ fullPage: true, scale: 'css' })).toString('base64');
  await style.evaluate((e) => e.remove());
  return page.evaluate(async ({ texts, picture }) => {
    const image = new Image(); image.src = 'data:image/png;base64,' + picture; await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(image, 0, 0);
    const light = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const low = [];
    for (const t of texts) {
      const [r, g, b, a = 1] = t.color.match(/[\d.]+/g).map(Number);
      const alpha = a * t.opacity;
      if (t.x < 0 || t.y < 0 || t.x >= image.width || t.y >= image.height) continue;
      const data = context.getImageData(t.x, t.y, Math.max(1, Math.min(t.w, image.width - t.x)), Math.max(1, Math.min(t.h, image.height - t.y))).data;
      let worst = 99;
      for (let i = 0; i < data.length; i += 4 * 7) {
        const back = [data[i], data[i + 1], data[i + 2]];
        const front = [r, g, b].map((v, k) => v * alpha + back[k] * (1 - alpha));
        const [x, y] = [light(front), light(back)].sort((m, n) => n - m);
        worst = Math.min(worst, (x + 0.05) / (y + 0.05));
      }
      if (worst < (t.large ? 3 : 4.5)) low.push(`${worst.toFixed(2)} ${t.name}`);
    }
    return { low, measured: texts.length };
  }, { texts, picture });
}
const withPrivateNames = (page) => page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && /__MSG_|undefined|\[object/.test(n.nodeValue))).map((e) => e.textContent.trim().slice(0, 60)));

// Goes through the page with the Tab key alone.
async function tabThrough(page, limit = 160) {
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  const seen = [];
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      e.dataset.tabbed ||= String(Math.random());
      const looks = (el) => { const s = getComputedStyle(el); return [s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? s.outlineWidth + s.outlineColor : '', s.boxShadow, s.borderColor].join('|'); };
      const target = e.matches('.switch input') ? e.nextElementSibling : e;
      const focused = looks(target);
      const box = target.getBoundingClientRect();
      return { key: e.dataset.tabbed, id: e.id || e.className || e.tagName, focused, outline: /^\d/.test(focused), order: [...document.querySelectorAll('*')].indexOf(e), visible: box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight };
    });
    if (!at || seen.some((s) => s.key === at.key)) break;
    seen.push(at);
  }
  return seen;
}

async function pageChecks(ext, name, file, locale, dir) {
  const page = await ext.ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize(file === 'popup.html' ? { width: 400, height: 640 } : { width: 1280, height: 900 });
  await page.goto(`chrome-extension://${ext.extId}/${file}`);
  await sleep(300);
  const at = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: getComputedStyle(document.body).direction, title: document.title }));
  check(`${name}: language and direction`, at.lang === (locale === 'zh_CN' ? 'zh-CN' : locale) && at.dir === dir, JSON.stringify(at));
  check(`${name}: no raw keys, no script error`, (await withPrivateNames(page)).length === 0 && errors.length === 0, JSON.stringify([await withPrivateNames(page), errors]));
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' }); await sleep(350);
    const found = await violations(page);
    check(`${name}: axe rules, ${colorScheme}`, found.length === 0, `${found.length}: ` + [...new Set(found)].slice(0, 14).join('; '));
    const contrast = await lowContrast(page);
    check(`${name}: contrast of ${contrast.measured} texts, measured, ${colorScheme}`, contrast.low.length === 0, `${contrast.low.length}: ` + contrast.low.slice(0, process.env.FD_ALL ? 99 : 12).join('; '));
    if (process.env.FD_SHOTS) await page.screenshot({ path: `${process.env.FD_SHOTS}/${file.split('.')[0]}-${locale}-${colorScheme}.png`, fullPage: true });
  }
  check(`${name}: reduced motion stops animations`, await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect.getComputedTiming().activeDuration > 50)).length) === 0);
  if (file === 'popup.html') {
    const header = await page.evaluate(() => { const boxes = [...document.querySelectorAll('.logo-icon,.logo-text,.status-indicator,.sync-indicator')].map((e) => e.getBoundingClientRect()); return { icon: boxes[0].width, overlap: boxes.some((a, i) => boxes.some((b, j) => i < j && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)), touching: boxes.some((a, i) => boxes.some((b, j) => i !== j && a.top < b.bottom && b.top < a.bottom && b.left >= a.right - 0.5 && b.left - a.right < 4)), spill: [...document.querySelectorAll('.shortcut, .action-btn, .stat-card')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 30)) }; });
    check(`${name}: nothing squeezed, touching or spilling over`, header.icon === 48 && !header.overlap && !header.touching && !header.spill.length, JSON.stringify(header));
  }
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  // 200 % zoom leaves half of the CSS pixels.
  await page.setViewportSize(file === 'popup.html' ? { width: 400, height: 320 } : { width: 640, height: 450 });
  const zoomed = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, who: [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1).slice(0, 5).map((e) => e.id || e.className || e.tagName) }));
  check(`${name}: nothing cut off, also at 200 %`, wide <= 0 && zoomed.over <= 0, JSON.stringify([wide, zoomed]));
  return page;
}

const LANGS = [['en', 'en', 'ltr'], ['de', 'de', 'ltr'], ['he', 'he', 'rtl'], ['ar', 'en', 'ltr'], ['ja', 'ja', 'ltr'], ['fr', 'fr', 'ltr'], ['es', 'es', 'ltr'], ['zh-CN', 'zh_CN', 'ltr']];
const jobs = LANGS.map(([lang, locale, dir]) => async () => {
  console.log(`\n== Chrome in "${lang}", texts in ${locale}`);
  const ext = await launchExtension(root, { lang, settings: { categoryShortcuts: [{ id: 's1', name: 'Recherche', format: 'md', source: true }], privacyMode: 'smart', privacyPatterns: ['*://*.bank.example/*'] } });
  try {
    for (const [name, file] of [['popup', 'popup.html'], ['options', 'options.html']]) {
      const page = await pageChecks(ext, name, file, locale, dir);
      if (lang === 'en' || lang === 'he') {
        const stops = await tabThrough(page);
        const all = await page.evaluate(() => [...document.querySelectorAll('a[href],button,input,select,textarea,[tabindex="0"]')].filter((e) => !e.disabled && e.checkVisibility({ visibilityProperty: true }) && !(e.matches('input[type=radio]') && !e.checked)).filter((e) => !e.dataset.tabbed).map((e) => e.id || e.className || e.tagName));
        check(`${name}: Tab reaches every control (${stops.length}) in page order`, all.length === 0 && stops.every((s, i) => !i || s.order > stops[i - 1].order), JSON.stringify([all, stops.filter((s, i) => i && s.order < stops[i - 1].order).map((s) => s.id)]));
        check(`${name}: the focused control is on screen and marked`, stops.every((s) => s.visible && s.outline), JSON.stringify(stops.filter((s) => !s.visible || !s.outline).map((s) => [s.id, s.focused])).slice(0, 400));
      }
      await page.close();
    }
    if (lang === 'de') {
      // A shortcut can count before the total does: no "Infinity %".
      await ext.sw.evaluate(() => chrome.storage.local.set({ formatUsage: { 'json-document': 3 }, stats: { totalFiles: 0, todayFiles: 0, lastTimestamp: Date.now(), lastAction: { type: 'json-document', content: 'x', timestamp: Date.now() } } }).then(() => globalThis.__flashDoc.loadStats()));
      const popup = await ext.ctx.newPage(); await popup.goto(`chrome-extension://${ext.extId}/popup.html`); await sleep(300);
      check('popup names the last format in words', await popup.locator('.recent-item-name').innerText() === 'JSON-Dokument' && await popup.locator('.recent-item-badge').innerText() === '.json', await popup.locator('#recent-list').innerText());
      const options = await ext.ctx.newPage(); await options.goto(`chrome-extension://${ext.extId}/options.html`); await sleep(300);
      check('options: no senseless numbers', !/Infinity|NaN/.test(await options.locator('body').innerText()));
    }
    const titles = await ext.sw.evaluate(async () => { const create = chrome.contextMenus.create.bind(chrome.contextMenus); const seen = []; chrome.contextMenus.create = (item, cb) => { if (item.title) seen.push(item.title); return create(item, cb); }; globalThis.__flashDoc.setupContextMenus(); await new Promise((r) => setTimeout(r, 300)); chrome.contextMenus.create = create; return seen; });
    const expected = text(locale, 'menu_saveAs').replace('$FORMAT$', text(locale, 'contextMenu_mdLabel'));
    check('right-click menu in the same language', titles.some((t) => t.endsWith(expected)) && !titles.some((t) => /undefined|__MSG|â|ðŸ/.test(t)), JSON.stringify(titles));
  } finally { await ext.close(); }
});

jobs.push(async () => {
  console.log('\n== Options work with the keyboard and keep what was entered');
  const ext = await launchExtension(root, { settings: { floatingButtonPresets: [{ id: 'p1', name: 'Büro 1', slots: ['txt', 'md', 'docx', 'pdf', 'saveas'].map((format) => ({ type: 'format', format })) }], privacyMode: 'smart' } });
  try {
    const page = await ext.ctx.newPage(); page.setDefaultTimeout(4000);
    await ext.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`chrome-extension://${ext.extId}/options.html`);
    await page.focus('#new-pattern-input'); await page.keyboard.type('*://127.0.0.1:*/*'); await page.keyboard.press('Enter');
    await until(() => page.locator('#pattern-list').innerText().then((t) => t.includes('127.0.0.1')), 'pattern');
    const web = await ext.ctx.newPage(); await web.goto(site.origin + '/p'); await sleep(500);
    check('a pattern added here keeps FlashDoc off that page', await web.locator('.flashdoc-floating').count() === 0);
    await page.bringToFront();
    await page.selectOption('#preset-selector', 'p1'); await page.click('#preset-share');
    const shared = await until(() => page.evaluate(() => navigator.clipboard.readText()), 'clipboard');
    await page.click('#preset-import'); await page.keyboard.type('kein Preset'); await page.click('#import-confirm');
    check('an invalid preset is refused and the text stays', await page.locator('#import-modal').isVisible() && (await page.locator('#import-modal [role="alert"]').innerText()).trim() !== '' && await page.inputValue('#import-textarea') === 'kein Preset');
    await page.fill('#import-textarea', shared); await page.click('#import-confirm');
    const presets = await until(() => ext.sw.evaluate(async () => { const p = (await chrome.storage.sync.get('floatingButtonPresets')).floatingButtonPresets; return p.length === 2 && p; }), 'import');
    check('share and import keep name and slots', presets[1].name === 'Büro 1' && JSON.stringify(presets[1].slots) === JSON.stringify(presets[0].slots), JSON.stringify(presets));
    await page.waitForSelector('#import-modal', { state: 'hidden' }); // the open dialog locks the page behind it
    await page.focus('#preset-export'); await page.keyboard.press('Enter');
    await page.waitForSelector('#export-modal', { state: 'visible' });
    check('export opens a dialog with the text', JSON.parse(await page.inputValue('#export-textarea')).name === 'Büro 1');
    await page.keyboard.press('Escape');
    check('Escape closes it and focus returns to the button', !await page.locator('#export-modal').isVisible() && await page.evaluate(() => document.activeElement.id) === 'preset-export');
    check('the sync overview is filled', await page.locator('#synced-keys-list li').count() > 20);
  } finally { await ext.close(); }
});

jobs.push(async () => {
  console.log('\n== In the page: floating button and failure message');
  const ext = await launchExtension(root, { settings: { showCornerBall: true, folderPath: 'blocked/', organizeByType: false }, beforeLaunch: (dir) => fs.writeFileSync(dir + '/blocked', '') });
  try {
    const page = await ext.ctx.newPage(); page.setDefaultTimeout(4000);
    await page.goto(site.origin + '/p');
    await page.waitForSelector('.flashdoc-floating', { state: 'attached' });
    await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('one'))); await sleep(400);
    for (const colorScheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' }); await sleep(300); const found = await violations(page); check('axe rules, ' + colorScheme, found.length === 0, found.join('; ')); }
    await page.focus('#own');
    const selected = () => page.evaluate(() => getSelection().toString());
    const before = await selected();
    for (let i = 0; i < 6 && !await page.evaluate(() => document.activeElement.closest('.flashdoc-floating')); i++) await page.keyboard.press('Tab');
    check('Tab reaches the floating button, the selection stays', await page.evaluate(() => Boolean(document.activeElement.closest('.flashdoc-floating'))) && await selected() === before, before);
    await page.focus('#own');
    await page.evaluate(() => { document.querySelector('.flashdoc-fab-option[data-format="md"]').click(); });
    await page.locator('#flashdoc-failure').waitFor({ state: 'attached', timeout: 7000 });
    await page.focus('#own');
    check('failure message: axe rules', (await violations(page)).length === 0, (await violations(page)).join('; '));
    for (let i = 0; i < 12 && !await page.evaluate(() => document.activeElement.id === 'flashdoc-failure'); i++) await page.keyboard.press('Tab');
    check('Tab reaches the message', await page.evaluate(() => document.activeElement.id === 'flashdoc-failure'));
    await page.keyboard.press('Escape');
    check('Escape closes it and returns the focus', await page.locator('#flashdoc-failure').count() === 0 && await page.evaluate(() => document.activeElement.id) === 'own', await page.evaluate(() => document.activeElement.outerHTML.slice(0, 80)));
    check('the selection is still there', await selected() === before);
  } finally { await ext.close(); }
});

for (const [i, job] of jobs.entries()) if (i % parts === part - 1) try { await job(); } catch (error) { check('job ' + (i + 1), false, error.message.split('\n')[0]); }
site.close();
console.log(`\n${state.passed} passed, ${state.failures} failed`);
process.exit(state.failures ? 1 : 0);
