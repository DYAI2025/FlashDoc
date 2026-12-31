/**
 * FlashDocDocument: the shared document model, schema version 1.
 *
 * One pure conversion from a captured selection {text, html, sourceUrl} to
 * ordered blocks. All document renderers read this model and never HTML.
 * Classic script without DOM access: it runs in the service worker.
 *
 *   heading       {level, text, runs?}
 *   paragraph     {runs}
 *   orderedList   {start, items}      unorderedList {items}
 *   table         {columns, rows, complex?}   columns is [] without a header
 *   quote         {text} or {blocks}
 *   code          {text, language?}
 *   rule          {}
 *
 * An item or cell is a string, or an object {text, runs?, blocks?, checked?,
 * colspan?, rowspan?} when a string cannot hold it. "\n" in text is a break.
 */
(() => {
  const SCHEMA_VERSION = 1;
  const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr']);
  const IGNORED = new Set(['script', 'style', 'noscript', 'template', 'head', 'title', 'textarea', 'select', 'iframe', 'object']);
  const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'nav', 'figure', 'figcaption', 'address',
    'details', 'summary', 'dl', 'dt', 'dd', 'fieldset', 'form', 'li', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'body', 'html', 'center', 'hgroup', 'dialog']);
  const FORMAT = {
    strong: 'bold', b: 'bold', em: 'italic', i: 'italic', u: 'underline', s: 'strikethrough', strike: 'strikethrough', del: 'strikethrough',
    code: 'code', kbd: 'code', samp: 'code', tt: 'code', sub: 'subscript', sup: 'superscript'
  };
  // Marks runs whose blanks the page shows; never part of the finished model.
  const KEEP = Symbol('keep');
  const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

  // ---- HTML -> tree --------------------------------------------------------
  // The input is innerHTML of the capture. A serializer writes only these named
  // entities; every other character arrives as itself.
  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
  const decode = (text) => text.replace(/&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|(\w{2,4}));/g, (match, dec, hex, name) => {
    if (name) return ENTITIES[name] ?? match;
    const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
  });

  // Vertical tab, form feed, NEL, line and paragraph separator end a line, too.
  const LINE_ENDS = /\r\n?|[\v\f\u0085\u2028\u2029]/g;

  function parse(html) {
    const root = { tag: '#root', attrs: {}, children: [] };
    const stack = [root];
    const tag = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
    const addText = (text) => { if (text) stack[stack.length - 1].children.push(decode(text).replace(LINE_ENDS, '\n')); };
    let last = 0;
    for (let match; (match = tag.exec(html));) {
      addText(html.slice(last, match.index));
      last = tag.lastIndex;
      if (!match[2]) continue;
      const name = match[2].toLowerCase();
      if (match[1]) {
        const open = stack.findLastIndex((node) => node.tag === name);
        if (open > 0) stack.length = open;
        continue;
      }
      const attrs = {};
      for (const attr of match[3].matchAll(/([^\s"'=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
        attrs[attr[1].toLowerCase()] = decode(attr[2] ?? attr[3] ?? attr[4] ?? '');
      }
      const node = { tag: name, attrs, children: [] };
      stack[stack.length - 1].children.push(node);
      if (VOID.has(name)) continue;
      if (name === 'script' || name === 'style') {
        const end = html.toLowerCase().indexOf('</' + name, last);
        last = tag.lastIndex = end < 0 ? html.length : end;
      }
      stack.push(node);
    }
    addText(html.slice(last));
    return root;
  }

  // ---- Inline text ---------------------------------------------------------
  function safeUrl(value, base) {
    // Browsers ignore these characters in a scheme, so they must not hide one.
    const raw = String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (!raw) return null;
    try {
      const url = base ? new URL(raw, base) : new URL(raw);
      return SAFE_PROTOCOLS.has(url.protocol) ? (base ? url.href : raw) : null;
    } catch (_) {
      return null;
    }
  }

  const styleKey = (run) => JSON.stringify({ ...run, text: '' });

  // Collapses white space over run borders as a browser does, trims the edges
  // and joins neighbours with the same style.
  function normalizeRuns(runs) {
    const result = [];
    let previous = '\n';
    for (const run of runs) {
      let text = '';
      if (run.text === '\n') {
        text = '\n';
        const before = result[result.length - 1];
        if (before) before.text = before.text.replace(/ $/, '');
      } else if (run[KEEP]) {
        text = run.text;
      } else {
        for (const char of run.text.replace(/[ \t\n\r\f]+/g, ' ')) {
          if (char === ' ' && (previous === ' ' || previous === '\n')) continue;
          text += char;
          previous = char;
        }
      }
      if (!text) continue;
      previous = text[text.length - 1];
      const before = result[result.length - 1];
      if (before && !run.image && before[KEEP] === run[KEEP] && styleKey(before) === styleKey(run)) before.text += text;
      else result.push({ ...run, text });
    }
    while (result.length) {
      const last = result[result.length - 1];
      last.text = last.text.replace(/[ \n]+$/, '');
      if (last.text) break;
      result.pop();
    }
    if (result.length) result[0].text = result[0].text.replace(/^\n+/, '');
    // Trimming can bring runs of equal style next to each other.
    return joinRuns(result.filter((run) => run.text));
  }

  function joinRuns(runs) {
    return runs.reduce((all, run) => {
      const before = all[all.length - 1];
      if (before && !run.image && !before.image && before[KEEP] === run[KEEP] && styleKey(before) === styleKey(run)) before.text += run.text; else all.push(run);
      return all;
    }, []);
  }

  function splitAtEmptyLines(runs) {
    const parts = [[]];
    for (const run of runs) {
      // The two breaks may sit in neighbouring runs.
      const previous = parts[parts.length - 1].at(-1);
      const joined = previous?.text.endsWith('\n') && run.text.startsWith('\n');
      if (joined) { previous.text = previous.text.slice(0, -1); parts.push([]); }
      (joined ? run.text.replace(/^\n+/, '') : run.text).split(/\n{2,}/).forEach((text, index) => {
        if (index) parts.push([]);
        if (text) parts[parts.length - 1].push({ ...run, text });
      });
    }
    return parts.map((part) => part.filter((run) => run.text)).filter((part) => part.length);
  }

  const plain = (runs) => runs.map((run) => run.text).join('');
  const isPlain = (runs) => runs.every((run) => Object.keys(run).length === 1);

  // ---- Tree -> blocks ------------------------------------------------------
  function withBlanks(style, attrs) {
    const blanks = /white-space:\s*([\w-]+)/.exec(attrs.style || '')?.[1];
    return blanks ? { ...style, [KEEP]: /^(pre|pre-wrap|break-spaces)$/.test(blanks) } : style;
  }

  // Headings of which only a part was marked. They are no title.
  const CUT_HEADINGS = new WeakSet();

  function convert(node, base, inherited = {}) {
    inherited = withBlanks(inherited, node.attrs);
    const blocks = [];
    let pending = [];
    let checkbox = null;
    const flush = () => {
      // Two breaks in a row are an empty line, so a new paragraph starts.
      let indented = null;
      for (const kept of splitAtEmptyLines(normalizeRuns(pending))) {
        const runs = kept.map(({ [KEEP]: _, ...run }) => run);
        // Visible indentation can only be kept as code.
        if (kept.every((run) => run[KEEP] || run.text === '\n') && isPlain(runs) && /\n(?: {2,}|\t)\S/.test(plain(runs)) && !/^h\d$/.test(node.tag)) {
          if (indented) indented.text += '\n\n' + plain(runs);
          else blocks.push(indented = { type: 'code', text: plain(runs) });
        } else {
          indented = null;
          blocks.push({ type: 'paragraph', runs: joinRuns(runs) });
        }
      }
      pending = [];
    };

    const visit = (child, style) => {
      if (typeof child === 'string') { pending.push({ ...style, text: child }); return; }
      const { tag, attrs } = child;
      if (IGNORED.has(tag)) return;
      style = withBlanks(style, attrs);
      if (tag === 'br') { pending.push({ text: '\n' }); return; }
      if (tag === 'hr') { flush(); blocks.push({ type: 'rule' }); return; }
      if (tag === 'img') {
        const image = safeUrl(attrs.src, base);
        if (attrs.alt?.trim()) pending.push({ ...style, text: attrs.alt, ...(image ? { image } : {}) });
        return;
      }
      if (tag === 'input') {
        if (attrs.type !== 'checkbox') return;
        const checked = 'checked' in attrs;
        if (node.tag === 'li' && checkbox === null && !blocks.length && !plain(pending).trim()) checkbox = checked;
        else pending.push({ ...style, text: checked ? '☑ ' : '☐ ' });
        return;
      }
      if (/^h[1-6]$/.test(tag)) {
        flush();
        const inner = convert(child, base, style);
        const runs = normalizeRuns(inner.filter((block) => block.type === 'paragraph').flatMap((block, index) => (index ? [{ text: ' ' }, ...block.runs] : block.runs)));
        if (runs.length) {
          const heading = { type: 'heading', level: Number(tag[1]), text: plain(runs), ...(isPlain(runs) ? {} : { runs }) };
          if ('data-cut' in attrs) CUT_HEADINGS.add(heading);
          blocks.push(heading);
        }
        blocks.push(...inner.filter((block) => block.type !== 'paragraph'));
        return;
      }
      if (tag === 'pre') { flush(); blocks.push(codeBlock(child)); return; }
      if (tag === 'blockquote') {
        flush();
        const inner = convert(child, base, style);
        if (!inner.length) return;
        const simple = inner.length === 1 && inner[0].type === 'paragraph' && isPlain(inner[0].runs);
        blocks.push(simple ? { type: 'quote', text: plain(inner[0].runs) } : { type: 'quote', blocks: inner });
        return;
      }
      if (tag === 'ul' || tag === 'ol' || tag === 'menu') { flush(); blocks.push(...lists(child, base, style)); return; }
      if (tag === 'table') { flush(); blocks.push(...table(child, base, style)); return; }

      const next = { ...style };
      if (FORMAT[tag]) next[FORMAT[tag]] = true;
      if (tag === 'a') { const href = safeUrl(attrs.href, base); if (href) next.href = href; }
      const isBlock = BLOCK.has(tag);
      if (isBlock) flush();
      for (const inner of child.children) visit(inner, next);
      if (isBlock) flush();
    };
    for (const child of node.children) visit(child, inherited);
    flush();
    if (checkbox !== null) blocks.checked = checkbox;
    return blocks;
  }

  function codeBlock(pre) {
    let text = '';
    let language = null;
    const visit = (node) => {
      if (typeof node === 'string') { text += node; return; }
      if (IGNORED.has(node.tag)) return;
      if (node.tag === 'br') { text += '\n'; return; }
      language ||= /(?:^|\s)language-([\w+#.-]+)/.exec(node.attrs.class || '')?.[1] || null;
      // One element per line is common in highlighted code.
      const line = BLOCK.has(node.tag) && node !== pre;
      if (line && text && !text.endsWith('\n')) text += '\n';
      const before = text.length;
      node.children.forEach(visit);
      if (line && text.length > before && !text.endsWith('\n')) text += '\n';
    };
    visit(pre);
    text = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
    return { type: 'code', text, ...(language ? { language } : {}) };
  }

  // First paragraph becomes the item text, everything else stays a block.
  function item(blocks) {
    const checked = blocks.checked;
    const [first, ...rest] = blocks;
    const lead = first?.type === 'paragraph' ? first.runs : [];
    const others = first?.type === 'paragraph' ? rest : [...blocks];
    if (checked === undefined && !others.length && isPlain(lead)) return plain(lead);
    return {
      text: plain(lead),
      ...(isPlain(lead) ? {} : { runs: lead }),
      ...(checked === undefined ? {} : { checked }),
      ...(others.length ? { blocks: others } : {})
    };
  }

  // Usually one list. A number that jumps starts a further list block, because
  // the output formats can only number consecutively.
  function lists(node, base, style) {
    const ordered = node.tag === 'ol';
    const result = [];
    const step = 'reversed' in node.attrs ? -1 : 1;
    let number = parseInt(node.attrs.start, 10);
    if (Number.isNaN(number)) number = step < 0 ? node.children.filter((child) => child.tag === 'li').length : 1;
    let current = null;
    let expected = null;
    for (const child of node.children) {
      if (typeof child === 'string' ? !child.trim() : IGNORED.has(child.tag)) continue;
      if (child.tag === 'li') {
        const value = parseInt(child.attrs.value, 10);
        if (!Number.isNaN(value)) number = value;
        const entry = item(convert(child, base, style));
        if (!current || (ordered && number !== expected)) {
          current = ordered ? { type: 'orderedList', start: number, items: [] } : { type: 'unorderedList', items: [] };
          result.push(current);
        }
        if (entry !== '') current.items.push(entry);
        else current.items.push('');
        expected = number + 1;
        number += step;
        continue;
      }
      // Content directly inside a list belongs to the item before it.
      const extra = convert({ tag: '#stray', attrs: {}, children: [child] }, base, style);
      if (!extra.length) continue;
      if (!current) { result.push(...extra); continue; }
      const last = current.items.pop();
      const object = typeof last === 'string' ? { text: last } : last;
      current.items.push({ ...object, blocks: [...(object.blocks || []), ...extra] });
    }
    return result.filter((block) => !block.items || block.items.some((entry) => entry !== ''));
  }

  const nestedTable = (node) => node.children.some((child) => child.tag && (child.tag === 'table' || nestedTable(child)));

  // Several blocks in one cell become lines; a cell cannot hold blocks.
  function cellRuns(blocks) {
    const runs = [];
    const line = (prefix, more) => {
      if (runs.length) runs.push({ text: '\n' });
      if (prefix) runs.push({ text: prefix });
      runs.push(...more.map((run) => ({ ...run })));
    };
    const write = (list, indent) => {
      for (const block of list) {
        if (block.type === 'orderedList' || block.type === 'unorderedList') {
          block.items.forEach((entry, index) => {
            const mark = typeof entry === 'object' && 'checked' in entry ? (entry.checked ? '☑ ' : '☐ ') : '';
            line(indent + (block.type === 'orderedList' ? `${block.start + index}. ` : mark ? '' : '• ') + mark, runsOf(entry));
            if (entry.blocks) write(entry.blocks, indent + '  ');
          });
        } else if (block.type === 'quote') write(blocksOf(block), indent);
        else if (block.type === 'table') {
          for (const row of [block.columns, ...block.rows]) {
            if (row.length) line(indent, row.flatMap((cell, index) => (index ? [{ text: ' | ' }, ...runsOf(cell)] : runsOf(cell))));
          }
        } else if (block.type === 'rule') line('', [{ text: '———' }]);
        else line(indent, block.type === 'code' ? [{ text: block.text, code: true }] : runsOf(block));
      }
    };
    write(blocks, '');
    return joinRuns(runs);
  }

  function table(node, base, style) {
    // Tables that only position other content are not data tables.
    const rows = [];
    const extra = [];
    const collect = (parent, head) => {
      for (const child of parent.children) {
        if (typeof child === 'string') { if (child.trim()) extra.push(...convert({ tag: '#stray', attrs: {}, children: [child] }, base, style)); continue; }
        if (/^(thead|tbody|tfoot)$/.test(child.tag)) collect(child, child.tag === 'thead');
        else if (child.tag === 'tr') rows.push({ head, cells: child.children.filter((cell) => cell.tag === 'td' || cell.tag === 'th') });
        else if (child.tag !== 'colgroup' && child.tag !== 'col') extra.push(...convert({ tag: '#stray', attrs: {}, children: [child] }, base, style));
      }
    };
    collect(node, false);
    const filled = rows.filter((row) => row.cells.length);
    const single = filled.length === 1 && filled[0].cells.length === 1;
    const hasHeader = filled.some((row) => row.head || row.cells.some((cell) => cell.tag === 'th'));
    if (single || (nestedTable(node) && !hasHeader)) return [...extra, ...filled.flatMap((row) => row.cells.flatMap((cell) => convert(cell, base, style)))];
    if (!filled.length) return extra;

    let complex = false;
    const toCell = (cell) => {
      const runs = cellRuns(convert(cell, base, style));
      const colspan = parseInt(cell.attrs.colspan, 10) || 1;
      const rowspan = parseInt(cell.attrs.rowspan, 10) || 1;
      if (colspan > 1 || rowspan > 1) complex = true;
      if (isPlain(runs) && colspan < 2 && rowspan < 2) return plain(runs);
      return { text: plain(runs), ...(isPlain(runs) ? {} : { runs }), ...(colspan > 1 ? { colspan } : {}), ...(rowspan > 1 ? { rowspan } : {}) };
    };
    const headed = filled[0].head || filled[0].cells.every((cell) => cell.tag === 'th');
    const converted = filled.map((row) => row.cells.map(toCell));
    const columns = headed ? converted.shift() : [];
    return [...extra, { type: 'table', ...(complex ? { complex } : {}), columns, rows: converted }];
  }

  // ---- Reading helpers for renderers ---------------------------------------
  // Runs of a block, item or cell in one form.
  function runsOf(value) {
    if (typeof value === 'string') return value ? [{ text: value }] : [];
    if (value.runs) return value.runs;
    return value.text ? [{ text: value.text }] : [];
  }
  function blocksOf(value) {
    if (value.blocks) return value.type === 'quote' || !value.text ? value.blocks : [{ type: 'paragraph', runs: runsOf(value) }, ...value.blocks];
    return typeof value === 'object' || value ? [{ type: 'paragraph', runs: runsOf(value) }] : [];
  }
  // Table as a rectangle: every cell once at its place, null where a merged
  // neighbour covers the position. `merged` lists those cells.
  function gridOf(table) {
    const source = [table.columns, ...table.rows];
    const size = (cell, key) => (cell && typeof cell === 'object' && cell[key]) || 1;
    // A lone colspan="99" means "whole width", not 99 columns.
    let width = 1;
    const carried = [];
    for (const row of source) {
      const taken = carried.filter((left) => left > 0).length;
      width = Math.max(width, taken + (row.length === 1 ? 1 : row.reduce((sum, cell) => sum + Math.min(size(cell, 'colspan'), 50), 0)));
      for (let i = 0; i < carried.length; i++) carried[i]--;
      let at = 0;
      for (const cell of row) for (let i = 0; i < Math.min(size(cell, 'colspan'), 50); i++) { while (carried[at] > 0) at++; carried[at++] = size(cell, 'rowspan') - 1; }
    }
    const merged = [];
    const covered = new Set();
    const grid = source.map((row, y) => {
      // A short row leaves places without a cell, the header names them all.
      const line = Array(width).fill(y ? null : '');
      let x = 0;
      for (const cell of row) {
        while (covered.has(`${y},${x}`)) x++;
        if (x >= width) break;
        const colspan = Math.min(size(cell, 'colspan'), width - x);
        const rowspan = Math.min(size(cell, 'rowspan'), source.length - y);
        line[x] = cell;
        if (colspan > 1 || rowspan > 1) {
          merged.push({ text: typeof cell === 'string' ? cell : cell.text, colspan, rowspan });
          for (let dy = 0; dy < rowspan; dy++) for (let dx = 0; dx < colspan; dx++) if (dx || dy) {
            covered.add(`${y + dy},${x + dx}`);
            if (!dy) line[x + dx] = null;
          }
        }
        x += colspan;
      }
      return line;
    });
    return { columns: grid[0], rows: grid.slice(1), merged, headed: table.columns.length > 0 };
  }
  // All text of a document in reading order.
  function textOf(blocks) {
    const parts = [];
    const visit = (value) => {
      if (typeof value === 'string') { parts.push(value); return; }
      if (value.runs) parts.push(plain(value.runs)); else if (value.text) parts.push(value.text);
      for (const entry of value.items || []) visit(entry);
      for (const cell of value.columns || []) visit(cell);
      for (const row of value.rows || []) row.forEach(visit);
      for (const block of value.blocks || []) visit(block);
    };
    blocks.forEach(visit);
    return parts.join('\n');
  }

  // ---- Entry point ---------------------------------------------------------
  function fromText(text) {
    return String(text || '').replace(LINE_ENDS, '\n').split(/\n(?:[ \t]*\n)+/)
      .map((part) => part.replace(/^\n+|\s+$/g, '')).filter((part) => part.trim())
      .map((part) => ({ type: 'paragraph', runs: [{ text: part }] }));
  }

  // Is every character the user saw present in the blocks, in this order?
  function covers(blocks, text) {
    const squash = (value) => value.normalize('NFKC').toUpperCase().replace(/[\s\u0085]+/g, '');
    const wanted = squash(text);
    const found = squash(textOf(blocks));
    let at = 0;
    for (let i = 0; i < found.length && at < wanted.length; i++) if (found[i] === wanted[at]) at++;
    return at === wanted.length;
  }

  // Structure only from HTML. If the HTML misses text the user marked, the
  // plain text wins: less structure, but nothing lost and nothing invented.
  function fromSelection({ text, html, sourceUrl } = {}) {
    let blocks = [];
    if (html && html.trim()) {
      blocks = convert(parse(html), sourceUrl || null);
      delete blocks.checked;
      if (text && !covers(blocks, text)) blocks = [];
    }
    const origin = blocks.length ? 'html' : 'text';
    if (!blocks.length) blocks = fromText(text);
    const title = blocks.find((block) => block.type === 'heading' && block.text.trim() && !CUT_HEADINGS.has(block))?.text || '';
    // `origin` and `title` (first completely marked heading) are hints for the
    // output and not part of the document.
    return Object.defineProperties({ schemaVersion: SCHEMA_VERSION, blocks }, { origin: { value: origin }, title: { value: title } });
  }

  globalThis.FlashDocDocument = Object.freeze({ SCHEMA_VERSION, fromSelection, runsOf, blocksOf, gridOf, textOf, safeUrl });
})();
