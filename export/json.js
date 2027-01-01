/**
 * FlashDocJson: two different outputs that must not be mixed up.
 *   formatData(text)      valid JSON data, only white space outside strings changes
 *   renderDocument(doc)   the document model v1 as JSON, see document.schema.json
 */
(() => {
  // Web pages indent code with no-break spaces, files may start with a BOM.
  const BLANK = /[ \t\n\r\u00a0\ufeff]*/y;
  const TOKEN = /[{}[\],:]|"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.+-])|(?:true|false|null)(?!\w)/y;

  function fail(text, at) {
    const before = text.slice(0, at).split(/\r\n?|\n/);
    const error = new SyntaxError('Invalid JSON');
    error.code = 'errorJson';
    error.line = before.length;
    error.column = before[before.length - 1].length + 1;
    throw error;
  }

  // The value is never parsed: numbers, escapes, order and duplicate keys stay.
  function formatData(text) {
    const open = []; // closing brackets still expected
    const out = [];
    let expect = 'value'; // value | first (value or end) | key | firstKey | colon | next
    let at = 0;
    const line = () => '\n' + '  '.repeat(open.length);
    for (;;) {
      BLANK.lastIndex = at;
      at += BLANK.exec(text)[0].length;
      if (at === text.length) break;
      TOKEN.lastIndex = at;
      const token = TOKEN.exec(text)?.[0];
      if (!token) fail(text, at);
      const closes = token === '}' || token === ']';
      if (closes) {
        if (open[open.length - 1] !== token || !['next', 'first', 'firstKey'].includes(expect)) fail(text, at);
        open.pop();
        out.push(expect === 'next' ? line() + token : token);
        expect = 'next';
      } else if (expect === 'next') {
        if (token !== ',' || !open.length) fail(text, at);
        expect = open[open.length - 1] === '}' ? 'key' : 'value';
        out.push(',' + line());
      } else if (expect === 'colon') {
        if (token !== ':') fail(text, at);
        out.push(': ');
        expect = 'value';
      } else {
        if (token === ',' || token === ':') fail(text, at);
        if (expect === 'first' || expect === 'firstKey') out.push(line());
        if (expect === 'key' || expect === 'firstKey') {
          if (token[0] !== '"') fail(text, at);
          expect = 'colon';
        } else if (token === '{' || token === '[') {
          open.push(token === '{' ? '}' : ']');
          expect = token === '{' ? 'firstKey' : 'first';
        } else expect = 'next';
        out.push(token);
      }
      at += token.length;
    }
    if (open.length || expect !== 'next') fail(text, at);
    return out.join('') + '\n';
  }

  const renderDocument = (document) => JSON.stringify({ schemaVersion: document.schemaVersion, ...(document.source ? { source: document.source } : {}), blocks: document.blocks }, null, 2) + '\n';

  globalThis.FlashDocJson = Object.freeze({ formatData, renderDocument });
})();
