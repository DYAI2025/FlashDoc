#!/usr/bin/env node
/**
 * I09 / FLAS-15: every shipped language has every text, with the same
 * placeholders and file name tokens as English.
 * Usage: node scripts/locale-contract-test.cjs [extension-dir]
 */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { createContract } = require('./lib/contract.cjs');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const { test, run } = createContract('Locale contract: ' + root);
const LANG = { de: 'de', en: 'en', es: 'es', fr: 'fr', he: 'he', ja: 'ja', zh_CN: 'zh-CN' };
const load = (locale) => JSON.parse(fs.readFileSync(path.join(root, '_locales', locale, 'messages.json'), 'utf8'));
const en = load('en');
const marks = (text) => (text.match(/\$[A-Za-z0-9_@]+\$|\{[a-z]+\}/g) || []).map((mark) => mark.toLowerCase()).sort().join(' ');
const source = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('the languages that ship are the ones tested', () => {
  assert.deepEqual(fs.readdirSync(path.join(root, '_locales'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(), Object.keys(LANG).sort());
});
for (const locale of Object.keys(LANG)) {
  test(`${locale}: all texts, same placeholders, right language code`, () => {
    const messages = load(locale);
    assert.deepEqual(Object.keys(en).filter((key) => !(key in messages)), []);
    assert.deepEqual(Object.keys(messages).filter((key) => !(key in en)), []);
    for (const key of Object.keys(en)) {
      const { message, placeholders = {} } = messages[key];
      assert.ok(message.trim(), key);
      assert.equal(marks(message), marks(en[key].message), key);
      const content = (all) => Object.entries(all || {}).map(([name, value]) => name.toLowerCase() + value.content).sort().join();
      assert.equal(content(placeholders), content(en[key].placeholders), key);
    }
    assert.equal(messages.locale_code.message, LANG[locale]);
    assert.ok(messages[/__MSG_(\w+)__/.exec(source('manifest.json').match(/"description": "__MSG_\w+__"/)[0])[1]].message.length <= 132);
  });
}
test('other alphabets and languages are really translated', () => {
  for (const [locale, letters] of [['he', /\p{Script=Hebrew}/u], ['ja', /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u], ['zh_CN', /\p{Script=Han}/u]]) {
    const messages = load(locale);
    const rest = Object.keys(en).filter((key) => /\p{L}{3}.* /u.test(en[key].message) && !letters.test(messages[key]?.message || '') && !/^contextMenu_\w+Label$/.test(key));
    assert.deepEqual(rest.filter((key) => messages[key]?.message === en[key].message), [], locale);
  }
  for (const locale of ['de', 'es', 'fr']) {
    const messages = load(locale);
    const same = Object.keys(en).filter((key) => en[key].message.split(' ').length > 3 && key !== 'extensionName' && messages[key]?.message === en[key].message);
    assert.deepEqual(same, [], locale);
  }
});
test('no fixed texts in pages and menus', () => {
  for (const file of ['popup.html', 'options.html']) {
    const text = source(file).replace(/<(script|style)[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '\n').replace(/__MSG_\w+__/g, '');
    const words = text.split('\n').map((line) => line.trim()).filter((line) => /\p{L}{3,}/u.test(line));
    const names = /^(FlashDoc|Gmail|PayPal|Localhost|TXT|HTML|JSON|YAML|XML|CSV|CSS|SQL|PDF|DOCX|Markdown|JavaScript|TypeScript|Python|Shell|\W*\.?\w{2,5}\W*)$/;
    assert.deepEqual(words.filter((word) => !names.test(word)), [], file);
  }
  assert.ok(!/title: '(?![^']*FlashDoc')[^']*[A-Za-z]{4,}/.test(source('service-worker.js')));
});
run().then(({ failed }) => process.exit(failed ? 1 : 0));
