#!/usr/bin/env node
/**
 * I11 / FLAS-32, FLAS-17: one favourite first, a short menu, no entry twice,
 * nothing lost on update. Also the plain text and code copies.
 * Usage: node scripts/menu-contract-test.cjs [extension-dir]
 */
const assert = require('assert/strict');
const path = require('path');
const { createContract } = require('./lib/contract.cjs');
const { loadWorker } = require('./lib/load-worker.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const { test, run } = createContract('Menu contract: ' + root);
const OLD = ['auto', 'txt', 'md', 'docx', 'html-document', 'json-document', 'json', 'js', 'ts', 'py', 'html', 'css', 'xml', 'sql', 'sh', 'yaml', 'csv', 'pdf', 'label', 'saveas'];
const COPIES = ['copy-md', 'copy-txt', 'copy-code', 'copy-source', 'copy-ai'];
const menu = async (sync = {}) => {
  const { calls, flashDoc, chrome } = await loadWorker(root, { sync });
  const ids = (parent) => calls.menus.filter((m) => m.parentId === parent && m.type !== 'separator').map((m) => m.id.replace('flashdoc-', ''));
  return { top: ids('flashdoc-parent'), more: ids('flashdoc-more'), all: calls.menus, flashDoc, calls, chrome };
};

test('new installation: Markdown, copy Markdown, PDF, more formats', async () => {
  const { top, more } = await menu();
  assert.deepEqual(top, ['md', 'copy-md', 'pdf', 'more']);
  assert.deepEqual([...top, ...more].filter((id) => id !== 'more').sort(), [...OLD, 'copy-md', 'copy-txt', 'copy-code', 'copy-ai', 'expand', 'ai-context'].sort());
});
for (const favorite of ['pdf', 'copy-md', 'copy-txt', 'csv', 'saveas']) test(`favourite ${favorite}: first, and nowhere else`, async () => {
  const { top, more, all } = await menu({ favoriteAction: favorite });
  assert.equal(top[0], favorite);
  assert.deepEqual(top.slice(1), ['md', 'copy-md', 'pdf'].filter((id) => id !== favorite).concat('more'));
  const ids = [...top, ...more];
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(all.map((m) => m.id)).size, all.length);
});
test('the order depends on the settings only, not on use', async () => {
  const m = await menu();
  const before = JSON.stringify(m.all);
  await m.flashDoc.trackFormatUsage('csv'); m.flashDoc.setupContextMenus();
  assert.equal(JSON.stringify(m.calls.menus), before);
});
test('chosen formats stay as they were, whatever is off stays off', async () => {
  for (const list of [['txt', 'docx'], ['pdf'], ['json', 'csv', 'yaml', 'js', 'py', 'xml']]) {
    const m = await menu({ contextMenuFormats: list, favoriteAction: 'md', offeredFormats: ['html-document', 'json-document'] });
    await m.flashDoc.offerNewFormats();
    assert.deepEqual([...m.top, ...m.more].filter((id) => id !== 'more').sort(), [...list].sort());
  }
});
test('a short list needs no second level', async () => {
  assert.deepEqual((await menu({ contextMenuFormats: ['txt', 'docx', 'md'] })).top, ['md', 'txt', 'docx']);
});
test('update from the full old list adds the copies once', async () => {
  const m = await menu({ contextMenuFormats: OLD, offeredFormats: ['html-document', 'json-document'] });
  await m.flashDoc.offerNewFormats();
  let stored = await m.chrome.storage.sync.get(null);
  assert.deepEqual([...stored.contextMenuFormats], [...OLD, ...COPIES, 'expand', 'ai-context']);
  await m.chrome.storage.sync.set({ contextMenuFormats: OLD });
  await m.flashDoc.offerNewFormats();
  stored = await m.chrome.storage.sync.get(null);
  assert.deepEqual(stored.contextMenuFormats, OLD);
});
test('update keeps the entry first that was first before', async () => {
  for (const [sync, first] of [[{ contextMenuFormats: OLD }, 'auto'], [{ contextMenuFormats: ['pdf', 'docx', 'txt'] }, 'txt'], [{ folderPath: 'x/' }, 'auto'], [{ contextMenuFormats: OLD, favoriteAction: 'csv' }, 'csv']]) {
    const m = await menu(sync);
    await m.flashDoc.keepFirstEntry();
    assert.equal((await m.chrome.storage.sync.get(null)).favoriteAction, first);
    assert.equal(m.calls.menus.find((e) => e.parentId === 'flashdoc-parent').id, 'flashdoc-' + first);
  }
});
test('new installation: the next update leaves Markdown first', async () => {
  const m = await menu();
  await m.calls.installed({ reason: 'install' });
  await m.calls.installed({ reason: 'update' });
  assert.deepEqual([...m.flashDoc.menuLayout().first], ['md', 'copy-md', 'pdf']);
});
test('menu switched off stays off', async () => assert.equal((await menu({ enableContextMenu: false })).all.length, 0));
test('own shortcuts stay below, with their ids', async () => {
  const { top } = await menu({ categoryShortcuts: [{ id: 'a1', name: 'Recherche', format: 'md' }] });
  assert.equal(top.at(-1), 'shortcut-a1');
});
test('copy with source only where the source is allowed', async () => {
  for (const [sourcePolicy, shown] of [['never', false], ['explicit', true], ['always', true]]) {
    const { top, more } = await menu({ sourcePolicy });
    assert.equal([...top, ...more].includes('copy-source'), shown, sourcePolicy);
  }
});
test('two changes at once leave one tree', async () => {
  const m = await menu();
  const pending = [];
  m.chrome.contextMenus.removeAll = (cb) => { m.calls.menus.length = 0; pending.push(cb); };
  m.flashDoc.setupContextMenus(); m.flashDoc.setupContextMenus();
  pending.forEach((cb) => cb());
  assert.equal(m.calls.menus.filter((e) => e.id === 'flashdoc-parent').length, 1);
});

const copied = async (type, html, text, sync = {}) => (await loadWorker(root, { sync })).flashDoc.renderCopy(type, text, html, null);
test('plain text keeps paragraphs, list numbers, tables and code', async () => {
  const html = '<h2>Titel</h2><p>Erster <b>Absatz</b>.</p><p>Zweiter mit <a href="https://example.com/x">Link</a>.</p><ol start="3"><li>drei<ul><li>innen</li></ul></li><li>vier</li></ol><table><tr><th>Gerät</th><th>Wert</th></tr><tr><td>Pixel<br>8</td><td>2.4.1</td></tr></table><pre>def f():\n\n    return 1</pre>';
  assert.equal((await copied('copy-txt', html, '')).text,
    'Titel\n\nErster Absatz.\n\nZweiter mit Link.\n\n3. drei\n   - innen\n4. vier\n\nGerät\tWert\nPixel 8\t2.4.1\n\ndef f():\n\n    return 1');
});
test('plain text without markup is the marked text', async () => assert.equal((await copied('copy-txt', '', 'a_b *c*\n\n  - x')).text, 'a_b *c*\n\n  - x'));
test('code block: indents and blank lines stay, the fence is long enough', async () => {
  assert.equal((await copied('copy-code', '<pre><code class="language-python">    a = 1\n\n\n        b\t= "```"</code></pre>', '    a = 1\n\n\n        b\t= "```"')).text, '````python\n    a = 1\n\n\n        b\t= "```"\n````\n');
  assert.equal((await copied('copy-code', '<p>eins</p><p>  zwei</p>', '\n  eins\n\n  zwei\n')).text, '```\n  eins\n\n  zwei\n```\n');
});

run().then(({ failed }) => process.exit(failed ? 1 : 0));
