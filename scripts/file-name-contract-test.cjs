#!/usr/bin/env node
/**
 * I09 / FLAS-14: one policy for folder and file name, used by the preview in
 * the options and by every download. The rules were measured in Chrome:
 * chrome.downloads refuses what is listed under REFUSED.
 * Usage: node scripts/file-name-contract-test.cjs [extension-dir]
 */
process.env.TZ = 'Europe/Berlin';
const assert = require('assert/strict');
const path = require('path');
const { createContract } = require('./lib/contract.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const { test, run } = createContract('File name contract: ' + root);
const names = () => { require(path.join(root, 'file-name.js')); return globalThis.FlashDocNames; };
const NOW = new Date('2026-12-31T23:05:09.123Z'); // already 2027 in Berlin
const settings = { folderPath: 'FlashDocs/', organizeByType: true, namingPattern: 'timestamp', customPattern: 'file_{date}' };
const of = (changes = {}, input = {}) => names().resolve({ ...settings, ...changes }, { format: 'md', now: NOW, ...input });
const REFUSED = [/(^|\/)\.\.?(\/|$)/, /^\//, /[<>:"|?*\\%]/, /[\p{Cc}\p{Cf}\p{Cs}]/u, /(^|\/)[\s.~]/, /[\s.](\/|$)/, /(^|\/)(con|prn|aux|nul|com\d|lpt\d)(\.|\/|$)/i, /\.(lnk|local|scf|url|\{[^/]*\})(\/|$)/i, /\/\//];
const accepted = (result) => {
  for (const rule of REFUSED) assert.ok(!rule.test(result.path), `${JSON.stringify(result.path)} breaks ${rule}`);
  assert.equal(result.path, result.folder + result.name + '.' + result.extension);
  for (const part of result.path.split('/')) assert.ok(Buffer.byteLength(part) <= 220, String(Buffer.byteLength(part)));
  assert.ok(result.name);
  return result;
};

test('existing patterns give the names they always gave', () => {
  assert.equal(of().path, 'FlashDocs/md/flashdoc_2026-12-31_23-05-09.md');
  assert.equal(of({ organizeByType: false }).path, 'FlashDocs/flashdoc_2026-12-31_23-05-09.md');
  assert.equal(of({ namingPattern: 'custom' }).path, 'FlashDocs/md/file_2026-12-31.md');
  assert.equal(of({ namingPattern: 'custom', customPattern: '{type}-{date}-{time}' }).name, 'md-2026-12-31-23-05-09');
  assert.equal(of({ namingPattern: 'firstline' }, { text: 'Hello, World! 1\nrest' }).name, 'hello_world_1');
  assert.equal(of({ namingPattern: 'firstline' }, { text: 'ab' }).name, 'flashdoc_2026-12-31_23-05-09');
  assert.equal(of({}, { prefix: 'Mein Projekt' }).name, 'Mein_Projekt_save_2026-12-31_23-05-09');
  assert.equal(of({ namingPattern: 'custom', customPattern: 'notizen/{date}' }).path, 'FlashDocs/md/notizen/2026-12-31.md');
});
test('format, extension and folder', () => {
  assert.equal(of({}, { format: 'label' }).path, 'FlashDocs/label/flashdoc_2026-12-31_23-05-09.pdf');
  assert.equal(of({}, { format: 'html-document' }).path, 'FlashDocs/html/flashdoc_2026-12-31_23-05-09.html');
  assert.equal(of({}, { format: 'json-document' }).path, 'FlashDocs/json/flashdoc_2026-12-31_23-05-09.json');
  assert.equal(of({ namingPattern: 'custom', customPattern: 'Notiz.md' }).path, 'FlashDocs/md/Notiz.md');
  assert.equal(of({ namingPattern: 'custom', customPattern: 'Notiz.MD' }).name, 'Notiz');
  assert.equal(of({ namingPattern: 'custom', customPattern: 'v1.2' }).name, 'v1.2');
});
test('title pattern: heading, then page title, then the time alone', () => {
  const title = (input) => of({ namingPattern: 'title' }, input).name;
  assert.equal(title({ heading: 'Release-Check für die mobile App', pageTitle: 'Seite' }), '2027-01-01_00-05-09 Release-Check für die mobile App');
  assert.equal(title({ pageTitle: 'Seite: Über uns | Firma' }), '2027-01-01_00-05-09 Seite - Über uns - Firma');
  assert.equal(title({}), 'flashdoc_2027-01-01_00-05-09');
  assert.equal(title({ text: 'geheimer Anfang' }), 'flashdoc_2027-01-01_00-05-09');
  assert.equal(title({ heading: ' ?? ' }), 'flashdoc_2027-01-01_00-05-09');
  assert.equal(of({ namingPattern: 'custom', customPattern: '{localdate} {title}' }, { heading: 'Was "ist" neu? <100%>' }).name, "2027-01-01 Was 'ist' neu 100");
  assert.equal(of({ namingPattern: 'custom', customPattern: '{localtime} {title}' }).name, '00-05-09 flashdoc');
});
test('nothing of the page gets into a name without a title pattern', () => {
  for (const pattern of ['timestamp', 'custom']) assert.ok(!/GEHEIM/.test(of({ namingPattern: pattern }, { heading: 'GEHEIM', pageTitle: 'GEHEIM', text: 'GEHEIM' }).path));
  assert.equal(names().usesTitle(settings), false);
  assert.equal(names().usesTitle({ ...settings, namingPattern: 'title' }), true);
  assert.equal(names().usesTitle({ ...settings, namingPattern: 'custom', customPattern: 'x {title}' }), true);
  assert.equal(names().usesTitle({ ...settings, customPattern: 'x {title}' }), false);
});
test('long titles are cut at a word, whole characters stay whole', () => {
  const long = of({ namingPattern: 'title' }, { heading: 'Wort '.repeat(60) }).name;
  assert.ok(long.length <= 100 && long.endsWith('Wort'), long);
  for (const character of ['漢', '😀', '👨‍👩‍👧', 'ü', 'e\u0301', 'ש']) {
    const { name } = accepted(of({ namingPattern: 'title' }, { heading: character.repeat(300) }));
    assert.ok(!/\ufffd/.test(Buffer.from(name).toString()));
  }
  accepted(of({ namingPattern: 'custom', customPattern: 'x'.repeat(500) }));
  accepted(of({ folderPath: 'ü'.repeat(300) }));
});
test('folders stay inside the download folder', () => {
  const folder = (folderPath) => accepted(of({ folderPath, organizeByType: false })).folder;
  assert.equal(folder('../x/'), 'x/');
  assert.equal(folder('/etc/x'), 'etc/x/');
  assert.equal(folder('C:\\Users\\a'), 'Users/a/');
  assert.equal(folder('a//b/./c/../d'), 'a/b/c/d/');
  assert.equal(folder(' Meine Notizen / Ü '), 'Meine Notizen/Ü/');
  assert.equal(folder('con/aux.txt/x'), '_con/_aux.txt/x/');
  assert.equal(folder('.versteckt/~x/ende.'), 'versteckt/x/ende/');
  assert.equal(folder('a.lnk/b.{x}/c.local'), 'a.lnk_/b.{x}_/c.local_/');
  assert.equal(folder('....//....//x'), 'x/');
  assert.equal(folder(''), '');
  assert.equal(folder('../..'), '');
});
test('reserved and odd names', () => {
  const name = (customPattern) => accepted(of({ namingPattern: 'custom', customPattern })).name;
  for (const reserved of ['CON', 'nul', 'Com1', 'lpt9', 'aux.tar']) assert.equal(name(reserved), '_' + reserved);
  assert.equal(name('console'), 'console');
  assert.equal(name('a:b*c'), 'a_b_c');
  assert.equal(name('a\u202egpj\u200b.exe'), 'agpj.exe');
  assert.equal(name('...'), 'flashdoc_2026-12-31_23-05-09');
  assert.equal(name(' x. '), 'x');
});
test('10000 random settings and titles give acceptable, repeatable paths', () => {
  let seed = 11;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const parts = ['..', '.', '/', '\\', ' ', 'con', 'NUL', 'a', 'Über', '😀', '\u202e', '\u0000', '\n', ':', '%', '~', '{title}', '{date}', '{time}', '{type}', '.md', '.lnk', '{localdate}', '漢字', '\ud83d', '\u00a0', '"', '*', '$&', '$1'];
  const text = () => Array.from({ length: random(9) }, () => parts[random(parts.length)]).join('');
  for (let i = 0; i < 10000; i++) {
    const changes = { folderPath: text(), customPattern: text(), namingPattern: ['timestamp', 'firstline', 'custom', 'title'][random(4)], organizeByType: random(2) === 1 };
    const input = { heading: random(2) ? text() : undefined, pageTitle: text(), text: text(), prefix: random(4) ? null : text() };
    assert.equal(accepted(of(changes, input)).path, of(changes, input).path);
  }
});
run().then(({ failed }) => process.exit(failed ? 1 : 0));
