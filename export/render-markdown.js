/**
 * FlashDocMarkdown: document model v1 -> GitHub Flavored Markdown.
 * The only Markdown renderer. It reads the model, never HTML.
 */
(() => {
  const { runsOf, gridOf } = globalThis.FlashDocDocument;

  // A web address written as text. Parsers turn it into a link and take a
  // backslash inside it literally, so it must not be escaped.
  const ADDRESS = /(?<![\p{L}\p{N}])(?:https?:\/\/|www\.)[^\s<]+/giu;

  function splitAddress(match) {
    let url = match;
    for (;;) {
      const shorter = url.replace(/(?:&\w+;|[?!.,:*_~'"\]])$/, '');
      const count = (char) => url.split(char).length - 1;
      if (shorter !== url) url = shorter;
      else if (url.endsWith(')') && count(')') > count('(')) url = url.slice(0, -1);
      else return [url, match.slice(url.length)];
    }
  }

  function escapeText(text) {
    let result = '';
    let last = 0;
    for (const { 0: match, index } of text.matchAll(ADDRESS)) {
      const [url, rest] = splitAddress(match);
      const escaped = escapeMarkup(url);
      // "<...>" is the exact form; plain addresses stay as they are.
      const written = escaped === url ? url : /^www/i.test(url) ? url : `<${url}>`;
      result += escapeMarkup(text.slice(last, index)) + written;
      last = index + match.length - rest.length;
    }
    return result + escapeMarkup(text.slice(last));
  }

  // Escapes characters that would become markup. Single "_" inside a word and
  // characters surrounded by blanks are harmless and stay readable.
  function escapeMarkup(text) {
    return text
      .replace(/\\(?=[!-/:-@[-`{-~]|$)/g, '\\\\')
      .replace(/[`[\]]/g, '\\$&')
      .replace(/\*(?! )|(?<! )\*/g, '\\*')
      .replace(/_/g, (match, at, all) => (/[\p{L}\p{N}]/u.test(all[at - 1] || '') && /[\p{L}\p{N}]/u.test(all[at + 1] || '') ? '_' : '\\_'))
      .replace(/~(?! )|(?<! )~/g, '\\~')
      .replace(/<(?=[a-zA-Z/!?])/g, '\\<')
      .replace(/&(?=#?\w+;)/g, '\\&');
  }

  // Characters that are only markup at the beginning of a line.
  function escapeLineStart(line) {
    return line
      .replace(/^(\s*)(#{1,6}(?=\s|$)|>|[-+*](?=\s|$)|(?:=+|-+|(?:- *){3,}|(?:\* *){3,})\s*$)/, '$1\\$2')
      .replace(/^(\s*\d{1,9})([.)])(?=\s|$)/, '$1\\$2')
      .replace(/^(\s*):?-+:?(?=\s*\|)/, (match) => match.replace('-', '\\-'));
  }

  function codeSpan(text) {
    const longest = Math.max(0, ...(text.match(/`+/g) || []).map((run) => run.length));
    const fence = '`'.repeat(longest === 0 ? 1 : longest + 1);
    const pad = /^`|`$|^ .* $/.test(text) ? ' ' : '';
    return fence + pad + text + pad + fence;
  }

  const target = (url) => (/[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent).replace(/\s/g, '%20')}>` : url);

  // Asterisks only work between certain neighbours (CommonMark "flanking").
  // Elsewhere, for example x**"y"**z, the HTML element is the safe spelling.
  function emphasize(inner, mark, tag, before, after) {
    const [, lead, body, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
    if (!body) return inner;
    const word = (char) => Boolean(char) && !/[\s\p{P}\p{S}]/u.test(char);
    const punctuation = (char) => Boolean(char) && /[\p{P}\p{S}]/u.test(char);
    const opens = lead || !(punctuation(body[0]) && word(before));
    const closes = tail || !(punctuation(body[body.length - 1]) && word(after));
    return opens && closes ? lead + mark + body + mark + tail : `${lead}<${tag}>${body}</${tag}>${tail}`;
  }

  const STYLES = [
    ['href', (inner, run) => `[${inner}](${target(run.href)})`],
    ['bold', (inner, run, before, after) => emphasize(inner, '**', 'strong', before, after)],
    ['italic', (inner, run, before, after) => emphasize(inner, '*', 'em', before, after)],
    ['strikethrough', (inner, run, before, after) => emphasize(inner, '~~', 'del', before, after)],
    ['underline', (inner) => `<u>${inner}</u>`],
    ['subscript', (inner) => `<sub>${inner}</sub>`],
    ['superscript', (inner) => `<sup>${inner}</sup>`]
  ];

  // Markdown shows one blank where the page shows several.
  const visibleBlanks = (line) => line.replace(/\t/g, '    ').replace(/ (?= )/g, '\u00a0');

  // Groups neighbours that share a style, so "d *e*" in bold becomes one span.
  function inline(runs, lineBreak, depth = 0, before = '', after = '') {
    if (depth === STYLES.length) {
      return runs.map((run) => {
        if (run.image) return `![${escapeText(run.text)}](${target(run.image)})`;
        // Parsers disagree about a backslash before "|" in code within a table.
        if (run.code && lineBreak === '<br>' && /\\\|/.test(run.text)) return `<code>${escapeText(run.text).replace(/\|/g, '&#124;').replace(/\n/g, lineBreak)}</code>`;
        if (run.code) return run.text.split('\n').map((line) => (line ? codeSpan(line) : '')).join(lineBreak);
        return run.text.split('\n').map((line) => visibleBlanks(escapeText(line))).join(lineBreak);
      }).join('');
    }
    const [key, wrap] = STYLES[depth];
    let result = '';
    for (let from = 0, to; from < runs.length; from = to) {
      for (to = from + 1; to < runs.length && runs[to][key] === runs[from][key];) to++;
      const left = from ? runs[from - 1].text.slice(-1) : before;
      const right = to < runs.length ? runs[to].text[0] : after;
      const inner = inline(runs.slice(from, to), lineBreak, depth + 1, left, right);
      // "!" before "[" would turn the link into an image.
      if (key === 'href' && runs[from].href && /(?:^|[^\\])(?:\\\\)*!$/.test(result)) result = result.slice(0, -1) + '\\!';
      result += runs[from][key] ? wrap(inner, runs[from], left, right) : inner;
    }
    return result;
  }

  const paragraph = (value) => inline(runsOf(value), '  \n').split('\n').map(escapeLineStart).join('\n');
  const indent = (text, width) => text.replace(/\n(?=[^\n])/g, '\n' + ' '.repeat(width));

  function heading(block) {
    // The level already carries the weight, bold inside would only add markers.
    const runs = runsOf(block).map(({ bold, ...run }) => ({ ...run, text: run.text.replace(/\n/g, ' ') }));
    const text = inline(runs, ' ').replace(/(^|\s)(#+)$/, '$1\\$2');
    return '#'.repeat(block.level) + ' ' + text;
  }

  function code(block) {
    const longest = Math.max(2, ...(block.text.match(/`{3,}/g) || []).map((run) => run.length));
    const fence = '`'.repeat(longest + 1);
    return `${fence}${block.language || ''}\n${block.text}\n${fence}`;
  }

  function list(block, alternate, labels) {
    const ordered = block.type === 'orderedList';
    const representable = !ordered || (block.start >= 0 && block.start + block.items.length < 1e9);
    return block.items.map((entry, index) => {
      if (!representable) return `${block.start + index}\\. ${paragraph(entry)}`;
      const marker = ordered ? `${block.start + index}${alternate ? ')' : '.'} ` : alternate ? '* ' : '- ';
      const task = typeof entry === 'object' && 'checked' in entry ? (entry.checked ? '[x] ' : '[ ] ') : '';
      const text = task + paragraph(entry);
      let body = text;
      for (const child of groups(entry.blocks || [], labels)) {
        // A list may follow text directly unless it starts at another number or
        // with an empty item, which would read as an underline of the text.
        const tight = !body || (child.kind === 'list' && child.start === 1 && !/^(?:[-*]|1[.)])(?:\n|$)/.test(child.text));
        body += (body ? (tight ? '\n' : '\n\n') : '') + child.text;
      }
      return (marker + indent(body, marker.length)).trimEnd();
    }).join(representable ? '\n' : '\n\n');
  }

  function table(block, labels) {
    const { columns, rows, merged } = gridOf(block);
    const cell = (value) => (value === null ? '' : inline(runsOf(value), '<br>').replace(/\|/g, '\\|').trim());
    const line = (cells) => `| ${cells.map(cell).join(' | ')} |`;
    const grid = [line(columns), `|${' --- |'.repeat(columns.length)}`, ...rows.map(line)].join('\n');
    if (!merged.length) return grid;
    const names = merged.map(({ text, colspan, rowspan }) => `"${escapeText(text.replace(/\n/g, ' '))}" (${rowspan} × ${colspan})`);
    return `${grid}\n\n*${labels.mergedCells}: ${names.join(', ')}*`;
  }

  function groups(blocks, labels) {
    const result = [];
    let previous = null;
    let alternate = false;
    for (const block of blocks) {
      const isList = block.type === 'orderedList' || block.type === 'unorderedList';
      // Two lists of one kind in a row would merge; another marker keeps them apart.
      alternate = isList && previous === block.type ? !alternate : false;
      previous = block.type;
      const text = block.type === 'heading' ? heading(block)
        : isList ? list(block, alternate, labels)
        : block.type === 'table' ? table(block, labels)
        : block.type === 'quote' ? quote(block, labels)
        : block.type === 'code' ? code(block)
        : block.type === 'rule' ? '---'
        : paragraph(block);
      result.push({ kind: isList ? 'list' : block.type, start: block.start ?? 1, text });
    }
    return result;
  }

  function quote(block, labels) {
    const inner = groups(block.blocks || [{ type: 'paragraph', runs: runsOf(block) }], labels).map((part) => part.text).join('\n\n');
    return inner.split('\n').map((line) => (line ? '> ' + line : '>')).join('\n');
  }

  // Without structure the selection may itself be Markdown source.
  const unstructured = (blocks) => blocks.every((block) =>
    (block.type === 'paragraph' && block.runs.every((run) => Object.keys(run).length === 1))
    || (block.type === 'code' && blocks.length === 1 && (!block.language || /^(md|markdown)$/i.test(block.language))));

  /**
   * @param {object} doc    document model
   * @param {string} text   plain text of the same selection
   * @param {(text: string) => boolean} isMarkdown  detects Markdown source
   */
  function render(doc, { text = '', isMarkdown = () => false, labels = {} } = {}) {
    if (doc.origin === 'text' || (text.trim() && unstructured(doc.blocks) && isMarkdown(text))) {
      return text.replace(/\r\n?/g, '\n').replace(/^\n+/, '').trimEnd() + '\n';
    }
    const names = { mergedCells: labels.mergedCells || 'Merged cells (rows × columns)' };
    return groups(doc.blocks, names).map((part) => part.text).join('\n\n') + '\n';
  }

  globalThis.FlashDocMarkdown = Object.freeze({ render });
})();
