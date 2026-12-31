/**
 * FlashDocHtml: document model v1 -> self-contained HTML reading document.
 * Markup is written only here, from known model fields. Nothing of the page's
 * own HTML is copied, and the document neither runs nor loads anything.
 */
(() => {
  const { runsOf, textOf, safeUrl } = globalThis.FlashDocDocument;
  const RTL = /^(?:ar|dv|fa|he|iw|ps|sd|ug|ur|yi)\b/;
  const RTL_TEXT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

  const STYLE = `:root{color-scheme:light}
body{margin:0 auto;padding:clamp(1rem,5vw,4rem);max-width:46rem;color:#172b3a;background:#fff;font:1.0625rem/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;overflow-wrap:anywhere}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:1.8em 0 .6em}main>:first-child{margin-top:0}
h1{font-size:2rem}h2{font-size:1.65rem}h3{font-size:1.3rem}h4,h5,h6{font-size:1.1rem}
p,li,th,td,h1,h2,h3,h4,h5,h6,.text{white-space:pre-wrap}p{margin:0 0 1em}
a{color:#006b5b}ul,ol{margin:0 0 1em;padding-inline-start:1.8em}li{margin:.25em 0}li::marker{color:#006b5b}li>ul,li>ol{margin-bottom:0}
ul:has(>li[dir]),ol:has(>li[dir]){padding-inline-end:1.8em}li.task{list-style:none}li.task>.box{margin-inline-start:-1.4em;margin-inline-end:.4em}
blockquote{margin:0 0 1em;padding-inline-start:1rem;border-inline-start:.25rem solid #006b5b}blockquote>:last-child{margin-bottom:0}
.table{overflow-x:auto;margin:0 0 1.2em}table{border-collapse:collapse;min-width:100%}
th,td{padding:.55em .7em;border:1px solid #c7d3d3;text-align:start;vertical-align:top;overflow-wrap:normal}th{background:#e4f4ee;color:#005a4d}
pre{margin:0 0 1.2em;padding:1rem;overflow-x:auto;background:#f0f4f7;border-radius:.35rem;tab-size:4;direction:ltr;text-align:left}
code{font:.9em/1.5 ui-monospace,"Cascadia Mono",Menlo,Consolas,monospace}:not(pre)>code{background:#f0f4f7;padding:.1em .3em;border-radius:.2rem}
hr{border:0;border-top:1px solid #c7d3d3;margin:2em 0}sub,sup{line-height:0}
nav{margin:0 0 2em;padding:1rem;background:#f5f8f8;border-radius:.35rem}nav ol{list-style:none;margin:0;padding:0}
:focus-visible{outline:3px solid #b45f06;outline-offset:2px}
@media print{@page{margin:18mm}body{padding:0;max-width:none;font-size:11pt}.table,pre{overflow:visible}pre,pre code{white-space:pre-wrap;overflow-wrap:anywhere}table{width:100%}th,td{overflow-wrap:break-word;padding:.3em .35em}td.long,th.long,table.tight th,table.tight td{overflow-wrap:anywhere}table.wide{font-size:7pt}tr,blockquote{break-inside:avoid}thead{display:table-header-group}h1,h2,h3,h4,h5,h6{break-after:avoid}th,pre,code{print-color-adjust:exact}}`;

  const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    // Characters that HTML does not allow or changes while reading.
    .replace(/\r/g, '&#13;').replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '\ufffd');
  const attr = (name, value) => ` ${name}="${escape(value)}"`;

  const STYLES = [['bold', 'strong'], ['italic', 'em'], ['strikethrough', 's'], ['underline', 'u'], ['subscript', 'sub'], ['superscript', 'sup'], ['code', 'code']];

  // Neighbours that share a style share one element.
  function inline(runs, depth = -1) {
    if (depth === STYLES.length) return runs.map((run) => escape(run.text).replace(/\n/g, '<br>')).join('');
    const key = depth < 0 ? (run) => run.href || run.image || '' : (run) => Boolean(run[STYLES[depth][0]]);
    let html = '';
    for (let from = 0, to; from < runs.length; from = to) {
      const value = key(runs[from]);
      for (to = from + 1; to < runs.length && key(runs[to]) === value;) to++;
      const inner = inline(runs.slice(from, to), depth + 1);
      const url = depth < 0 && value ? safeUrl(value) : null;
      html += url ? `<a${attr('href', url)} rel="noopener noreferrer">${inner}</a>`
        : depth >= 0 && value ? `<${STYLES[depth][1]}>${inner}</${STYLES[depth][1]}>` : inner;
    }
    return html;
  }

  const direction = (value, html) => ((html.dir === 'rtl' ? /\p{L}/u : RTL_TEXT).test(value) ? ' dir="auto"' : '');

  function render(document, { language = '', labels = {} } = {}) {
    const names = { contents: 'Contents', table: 'Table', done: 'Done', open: 'Open', untitled: 'FlashDoc', ...labels };
    const page = { dir: RTL.test(language) ? 'rtl' : 'ltr' };
    const headings = [];

    const element = (tag, value, extra = '') => {
      const runs = runsOf(value);
      return `<${tag}${extra}${direction(runs.map((run) => run.text).join(''), page)}>${inline(runs)}</${tag}>`;
    };

    function item(entry) {
      const nested = blocks(entry.blocks || []);
      const task = typeof entry === 'object' && 'checked' in entry;
      const box = task ? `<span class="box" role="img"${attr('aria-label', entry.checked ? names.done : names.open)}>${entry.checked ? '☑' : '☐'}</span>` : '';
      const runs = runsOf(entry);
      return `<li${task ? ' class="task"' : ''}${direction(runs.map((run) => run.text).join(''), page)}>${box}${inline(runs)}${nested}</li>`;
    }

    const longestWord = (value) => Math.max(0, ...runsOf(value ?? '').map((run) => run.text).join('').split(/\s+/).map((word) => word.length));

    function cell(value, tag, scope = '') {
      const long = longestWord(value) > 30 ? ' class="long"' : '';
      const spans = typeof value === 'object' && value
        ? (value.colspan > 1 ? attr('colspan', Math.min(value.colspan, 1000)) : '') + (value.rowspan > 1 ? attr('rowspan', Math.min(value.rowspan, 65534)) : '') : '';
      return element(tag, value ?? '', scope + long + spans);
    }

    function table(block) {
      const row = (cells, tag, scope) => `<tr>${cells.map((value) => cell(value, tag, scope)).join('')}</tr>`;
      const all = block.columns.length ? [block.columns, ...block.rows] : block.rows;
      // The browser ends every cell with its group, so the header holds all
      // rows that its cells reach into.
      let depth = block.columns.length ? 1 : 0;
      for (let y = 0; y < depth; y++) for (const value of all[y] || []) depth = Math.max(depth, y + Math.min(value?.rowspan || 1, all.length - y));
      const head = depth ? `<thead>${all.slice(0, depth).map((cells) => row(cells, 'th', ' scope="col"')).join('')}</thead>` : '';
      const width = Math.max(0, ...all.map((cells) => cells.length));
      // Paper has room for about 75 letters. Beyond that every word may break.
      let letters = 0;
      for (let x = 0; x < width; x++) letters += 1.5 + Math.max(0, ...all.map((cells) => longestWord(cells[x])).map((length) => (length > 30 ? 10 : length)));
      const kind = [width > 8 && 'wide', letters > 75 && 'tight'].filter(Boolean).join(' ');
      return `<div class="table" role="region" tabindex="0"${attr('aria-label', names.table)}><table${kind ? attr('class', kind) : ''}>${head}<tbody>${all.slice(depth).map((cells) => row(cells, 'td')).join('')}</tbody></table></div>`;
    }

    function blocks(list) {
      return list.map((block) => {
        switch (block.type) {
          case 'heading': {
            const id = `section-${headings.length + 1}`;
            headings.push({ id, text: textOf([block]).replace(/\s+/g, ' ').trim() });
            return element(`h${block.level}`, block, attr('id', id));
          }
          case 'orderedList': {
            // Room for long numbers. They stand outside the text, and paper cuts them off.
            const digits = Math.max(...[block.start, block.start + block.items.length - 1].map((number) => String(number).length));
            return `<ol${block.start !== 1 ? attr('start', block.start) : ''}${digits > 2 ? attr('style', `padding-inline-start:${(digits * 0.62 + 0.6).toFixed(2)}em`) : ''}>${block.items.map(item).join('')}</ol>`;
          }
          case 'unorderedList': return `<ul>${block.items.map(item).join('')}</ul>`;
          case 'table': return table(block);
          case 'quote': return `<blockquote>${block.blocks ? blocks(block.blocks) : element('div', block, ' class="text"')}</blockquote>`;
          // The first line break after <pre> is dropped while reading, not one inside <code>.
          case 'code': return `<pre tabindex="0"><code${block.language ? attr('class', 'language-' + block.language) : ''}>${escape(block.text)}</code></pre>`;
          case 'rule': return '<hr>';
          default: return element('p', block);
        }
      }).join('');
    }

    const body = blocks(document.blocks);
    const first = headings.find((entry) => entry.text)?.text || textOf(document.blocks).trim().split('\n')[0] || names.untitled;
    const title = first.length > 90 ? first.slice(0, 90).replace(/\s+\S*$/, '') + '…' : first;
    const contents = headings.length >= 4
      ? `<nav${attr('aria-label', names.contents)}><ol>${headings.map(({ id, text }) => `<li><a href="#${id}">${escape(text)}</a></li>`).join('')}</ol></nav>\n` : '';
    return `<!doctype html>
<html${attr('lang', language || 'und')}${page.dir === 'rtl' ? ' dir="rtl"' : ''}>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escape(title)}</title>
<style>${STYLE}</style>
</head>
<body>
${contents}<main>${body}</main>
</body>
</html>
`;
  }

  globalThis.FlashDocHtml = Object.freeze({ render });
})();
