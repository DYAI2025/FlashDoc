// FlashDoc canonical structured-selection contract (FLAS-6).
// Classic-script compatible: service worker, popup and content scripts share this
// exact normalizer and the one DOM capture without modules or remote code.
(() => {
  const normalizeString = (value) => typeof value === 'string' ? value : '';
  const normalizeSourceUrl = (value) =>
    typeof value === 'string' && value.length > 0 ? value : null;
  const normalizeFrameId = (value) =>
    Number.isInteger(value) && value >= 0 ? value : null;

  function createSelectionPayload(input = {}) {
    return {
      text: normalizeString(input.text),
      html: normalizeString(input.html),
      sourceUrl: normalizeSourceUrl(input.sourceUrl),
      frameId: normalizeFrameId(input.frameId)
    };
  }

  function withRuntimeContext(input = {}, context = {}) {
    const payload = createSelectionPayload(input);
    return createSelectionPayload({
      ...payload,
      sourceUrl: payload.sourceUrl ?? context.sourceUrl ?? null,
      frameId: payload.frameId ?? context.frameId ?? null
    });
  }

  function hasStructuredHtml(input = {}) {
    return createSelectionPayload(input).html.trim().length > 0;
  }

  // ---- DOM capture (page context only) -------------------------------------
  // Rebuilds the marked range from allowed elements and attributes. Text comes
  // only from inside the range; ancestors add structure (code, list number,
  // link), never additional text. The live page is not modified.
  const SKIPPED = new Set(['script', 'style', 'noscript', 'template', 'textarea', 'select', 'option',
    'iframe', 'object', 'embed', 'canvas', 'video', 'audio', 'head', 'title', 'meta', 'link']);
  const UNWRAPPED = new Set(['font', 'center', 'button', 'svg', 'g', 'text', 'tspan', 'foreignobject']);
  const KEPT_ATTRIBUTES = {
    ol: ['start', 'reversed'], li: ['value'], td: ['colspan', 'rowspan', 'align'], th: ['colspan', 'rowspan', 'align', 'scope']
  };
  const INLINE_CONTEXT = new Set(['a', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'strike', 'code', 'kbd', 'samp', 'sub', 'sup', 'mark']);
  // Blocks the document model knows. Any other element laid out as a block
  // (a span, a custom element, <center>) is copied inside a <div>.
  const BLOCKS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'menu', 'li', 'dl', 'dt', 'dd', 'blockquote', 'pre', 'hr', 'br',
    'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'section', 'article', 'main', 'header', 'footer', 'aside', 'nav',
    'figure', 'figcaption', 'address', 'details', 'summary', 'fieldset', 'form', 'hgroup', 'dialog', 'img', 'input']);
  const HEADINGS = 'h1,h2,h3,h4,h5,h6';
  const TYPESET = '.katex,mjx-container';

  // Frames written by their page (about:srcdoc, about:blank) have the address
  // of the document around them.
  const pageAddress = (win) => (/^about:/.test(win.location.href) ? win.document.baseURI : win.location.href);

  // A link to the page itself is only the page's address. With parameters in
  // it, which may be access data, its text stays and the address does not.
  function repeatsAddress(link) {
    const [address] = pageAddress(link.ownerDocument.defaultView).split('#');
    return address.includes('?') && link.href.split('#')[0] === address;
  }

  function copyElement(source, doc) {
    const tag = source.localName;
    const copy = doc.createElement(tag);
    for (const name of KEPT_ATTRIBUTES[tag] || []) {
      if (source.hasAttribute(name)) copy.setAttribute(name, source.getAttribute(name));
    }
    if (tag === 'a' && source.hasAttribute('href') && !repeatsAddress(source)) copy.setAttribute('href', source.href);
    if (tag === 'pre' || tag === 'code') {
      const language = /(?:^|\s)(?:language|lang|highlight-source)-([\w+#.-]+)/.exec(source.getAttribute('class') || '');
      if (language) copy.setAttribute('class', 'language-' + language[1]);
    }
    return copy;
  }

  // The numbers the page shows for the items of an ordered list.
  function itemNumbers(list, win) {
    const items = [...list.children].filter((item) => item.localName === 'li' && win.getComputedStyle(item).display !== 'none');
    const numbers = new Map();
    let number = list.hasAttribute('start') ? list.start : list.reversed ? items.length : 1;
    for (const item of items) {
      if (item.hasAttribute('value')) number = item.value;
      numbers.set(item, number);
      number += list.reversed ? -1 : 1;
    }
    return numbers;
  }

  // MathML as readable text: 1/2, 10<sup>6</sup>, √(x). TeX if the page has it.
  function copyFormula(math, doc) {
    const tex = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent.trim();
    if (tex) {
      const code = doc.createElement('code');
      code.textContent = tex;
      return code;
    }
    const all = (nodes) => {
      const fragment = doc.createDocumentFragment();
      for (const node of nodes) fragment.append(write(node));
      return fragment;
    };
    const group = (node) => {
      const part = write(node);
      const text = part.textContent.trim();
      const simple = /^[\p{L}\p{N}.,]*$/u.test(text) || /^√?\([^()]*\)$/.test(text);
      const fragment = doc.createDocumentFragment();
      fragment.append(...(simple ? [part] : ['(', part, ')']));
      return fragment;
    };
    const tagged = (tag, node) => { const element = doc.createElement(tag); element.append(write(node)); return element; };
    const write = (node) => {
      if (node.nodeType === 3) return doc.createTextNode(node.data.trim());
      const fragment = doc.createDocumentFragment();
      const parts = node.nodeType === 1 ? [...node.children] : [];
      const [base, first, second] = parts;
      switch (node.localName) {
        case 'annotation': case 'annotation-xml': case undefined: break;
        case 'mfrac': fragment.append(group(base), '/', group(first)); break;
        case 'msqrt': fragment.append('√(', all(node.childNodes), ')'); break;
        case 'mroot': fragment.append(tagged('sup', first), '√(', write(base), ')'); break;
        case 'msup': case 'mover': fragment.append(write(base), tagged('sup', first)); break;
        case 'msub': case 'munder': fragment.append(write(base), tagged('sub', first)); break;
        case 'msubsup': case 'munderover': fragment.append(write(base), tagged('sub', first), tagged('sup', second)); break;
        case 'mtr': fragment.append(...parts.flatMap((cell, index) => (index ? [' ', write(cell)] : [write(cell)]))); break;
        case 'mtable': fragment.append(...parts.flatMap((row, index) => (index ? ['; ', write(row)] : [write(row)]))); break;
        default: fragment.append(all(node.childNodes));
      }
      return fragment;
    };
    return write(math);
  }

  const squash = (text) => text.normalize('NFKC').replace(/\s+/g, '');
  function isPartOf(wanted, found) {
    let at = 0;
    for (let i = 0; i < found.length && at < wanted.length; i++) if (found[i] === wanted[at]) at++;
    return at === wanted.length;
  }

  // Returns {html, formulas}. `formulas` is true when a formula the page shows
  // twice (for eyes and for screen readers) was copied once.
  function captureRange(range, win) {
    const doc = win.document;
    // An inert document: nothing in the copy can load or run.
    const inert = doc.implementation.createHTMLDocument('');
    const numbers = new Map();
    const styleOf = (node) => win.getComputedStyle(node);
    const keepsBreaks = (style) => /^(pre|pre-wrap|pre-line|break-spaces)$/.test(style.whiteSpace);
    const keepsBlanks = (style) => /^(pre|pre-wrap|break-spaces)$/.test(style.whiteSpace);
    const isBlock = (style) => !/^(inline|contents|none|ruby|math)/.test(style.display) && style.float === 'none' && !/^(absolute|fixed)$/.test(style.position);
    // Code without <pre>: a block in a code font whose blanks are visible.
    const isCodeBlock = (node, style) => !node.closest('pre') && keepsBlanks(style) && isBlock(style) && /mono|courier|consolas|menlo/i.test(style.fontFamily)
      && !/^(t[hdr]|li|table|thead|tbody|tfoot)$/.test(node.localName) && !node.querySelector(HEADINGS + ',p,ul,ol,table,blockquote,a,img');
    const isMuted = (style) => style.visibility !== 'visible' || style.userSelect === 'none';
    // <b> and <i> only count where the page shows them as bold and italic.
    const isUnstyled = (tag, style) => (/^(b|strong)$/.test(tag) && Number(style.fontWeight) < 600) || (/^(i|em)$/.test(tag) && style.fontStyle === 'normal');
    const isBlank = (copy) => !copy.textContent && !/^(hr|br|input|img)$/.test(copy.localName || '') && !copy.querySelector('input,img,hr,br');
    const holdsEdge = (node) => node.contains(range.startContainer) || node.contains(range.endContainer);

    function copyText(node, breaks) {
      const from = node === range.startContainer ? range.startOffset : 0;
      const to = node === range.endContainer ? range.endOffset : node.data.length;
      const text = node.data.slice(from, to);
      if (!text) return null;
      if (!breaks || !text.includes('\n')) return inert.createTextNode(text);
      const fragment = inert.createDocumentFragment();
      text.split('\n').forEach((line, index) => {
        if (index) fragment.appendChild(inert.createElement('br'));
        if (line) fragment.appendChild(inert.createTextNode(line));
      });
      return fragment;
    }

    function copyChildren(node, style, copy, breaks) {
      const muted = isMuted(style);
      const closed = node.localName === 'details' && !node.open;
      const boxes = /flex|grid/.test(style.display); // blanks between the boxes are not shown
      for (const child of node.childNodes) {
        if (closed && child.localName !== 'summary') continue;
        if (child.nodeType === 3 && (muted || (boxes && !child.data.trim()))) continue;
        const part = copyNode(child, breaks);
        if (part) copy.appendChild(part);
      }
    }

    function copyNode(node, breaks) {
      if (!range.intersectsNode(node)) return null;
      if (node.nodeType === 3) return copyText(node, breaks);
      if (node.nodeType !== 1) return null;
      const tag = node.localName;
      if (SKIPPED.has(tag) || /(?:^|\s)flashdoc-/.test(node.getAttribute('class') || '')) return null;
      const style = styleOf(node);
      if (style.display === 'none') return null;
      const muted = isMuted(style);
      if (tag === 'input' || tag === 'img' || tag === 'hr' || tag === 'br') {
        if (muted || (tag === 'input' && node.type !== 'checkbox') || (tag === 'img' && !node.alt)) return null;
        const copy = inert.createElement(tag);
        if (tag === 'input') {
          copy.setAttribute('type', 'checkbox');
          if (node.checked) copy.setAttribute('checked', '');
        } else if (tag === 'img') {
          copy.setAttribute('alt', node.alt);
          copy.setAttribute('src', node.src);
        }
        return copy;
      }
      const formula = muted ? null : copyMath(node, tag);
      if (formula) return formula;
      if (tag === 'table') return copyTable(node, style);

      const parentStyle = node.parentElement ? styleOf(node.parentElement) : style;
      const copy = UNWRAPPED.has(tag) || isUnstyled(tag, style) ? inert.createDocumentFragment() : copyElement(node, inert);
      // Remember each item's visible number; a cut-off list must not restart.
      const list = tag === 'li' && node.parentElement?.localName === 'ol' ? node.parentElement : null;
      if (list) {
        if (!numbers.has(list)) numbers.set(list, itemNumbers(list, win));
        copy.setAttribute('data-number', String(numbers.get(list).get(node)));
      }
      if (/^h[1-6]$/.test(tag) && copy.nodeType === 1 && isCut(node)) copy.setAttribute('data-cut', '');
      const inPre = Boolean(node.closest('pre'));
      copyChildren(node, style, copy, !inPre && keepsBreaks(style));
      // The range only touched this element, or it shows nothing selectable.
      if (isBlank(copy) && (muted || holdsEdge(node))) return null;
      return inPre ? asLine(tag, style, copy) : applyLayout(node, tag, style, parentStyle, copy);
    }

    const enclose = (tag, content) => { const outer = inert.createElement(tag); outer.appendChild(content); return outer; };
    const asLine = (tag, style, copy) => (copy.childNodes.length && !BLOCKS.has(tag) && isBlock(style) ? enclose('div', copy) : copy);

    // The page's CSS is not copied. What it means for the text is: emphasis
    // becomes an element, a box of its own a <div>, visible blanks a mark.
    function applyLayout(node, tag, style, parentStyle, copy) {
      if (!copy.childNodes.length) return copy;
      if (isCodeBlock(node, style) && !(node.parentElement && isCodeBlock(node.parentElement, parentStyle))) {
        return enclose('pre', copy);
      }
      let result = copy;
      // Inside an item, or the item would leave its list.
      const emphasize = (name) => {
        if (tag !== 'li') { result = enclose(name, result); return; }
        const inner = inert.createElement(name);
        inner.append(...copy.childNodes);
        copy.append(inner);
      };
      const inherited = /^(h[1-6]|t[hdr]|table|thead|tbody|tfoot)$/.test(tag) || node.closest(HEADINGS + ',th');
      const struck = style.textDecorationLine.includes('line-through') && !/^(s|del|strike)$/.test(tag);
      if (!inherited && (style.display.startsWith('inline') || node.hasAttribute('style') || /^(li|p|dt)$/.test(tag))) {
        if (Number(style.fontWeight) >= 600 && Number(parentStyle.fontWeight) < 600 && !/^(b|strong)$/.test(tag)) emphasize('strong');
        if (/italic|oblique/.test(style.fontStyle) && !/italic|oblique/.test(parentStyle.fontStyle) && !/^(i|em)$/.test(tag)) emphasize('em');
      }
      if (!inherited && struck) emphasize('s');
      if (keepsBlanks(style) !== keepsBlanks(parentStyle)) {
        if (result.nodeType !== 1) result = enclose('span', result);
        result.setAttribute('style', 'white-space:' + (keepsBlanks(style) ? 'pre-wrap' : 'normal'));
      }
      return asLine(tag, style, result);
    }

    // Is there text of this element that is not marked?
    function isCut(node) {
      const outside = doc.createRange();
      outside.selectNodeContents(node);
      if (node.contains(range.startContainer)) {
        outside.setEnd(range.startContainer, range.startOffset);
        if (outside.toString().trim()) return true;
        outside.selectNodeContents(node);
      }
      if (!node.contains(range.endContainer)) return false;
      outside.setStart(range.endContainer, range.endOffset);
      return Boolean(outside.toString().trim());
    }

    // A formula is copied as a whole or, if only a part is marked, as marked.
    function copyMath(node, tag) {
      const typeset = node.matches(TYPESET);
      const math = tag === 'math' ? node : typeset ? node.querySelector('math') : null;
      if (!math) return null;
      if (isCut((typeset && node.querySelector('.katex-html,mjx-math')) || node)) return null;
      const copy = inert.createElement('span');
      copy.append(copyFormula(math, inert));
      if (typeset) copy.setAttribute('data-shown', node.textContent);
      return copy;
    }

    // Cells keep their column. Cells of the used rows and columns that are not
    // marked, and places under a cell that is not marked, stay empty.
    function copyTable(table, style) {
      const rows = [...table.rows].filter((row) => styleOf(row).display !== 'none' && styleOf(row.parentElement).display !== 'none');
      const places = rows.map(() => []); // [row][column] -> cell entry
      const marked = [];
      rows.forEach((row, y) => {
        let x = 0;
        for (const cell of row.cells) {
          if (styleOf(cell).display === 'none') continue;
          while (places[y][x]) x++;
          // A cell never reaches beyond its group (thead, tbody, tfoot).
          const group = rows.slice(y).filter((other) => other.parentElement === row.parentElement).length;
          const height = Math.min(cell.rowSpan || group, group);
          const entry = { cell, x, y, width: Math.min(cell.colSpan, 50), copy: copyNode(cell, false) };
          for (let dy = 0; dy < height; dy++) for (let dx = 0; dx < entry.width; dx++) places[y + dy][x + dx] ||= entry;
          entry.height = height;
          if (entry.copy) marked.push(entry);
          x += entry.width;
        }
      });
      const result = copyElement(table, inert);
      for (const child of table.children) {
        const caption = child.localName === 'caption' ? copyNode(child, false) : null;
        if (caption) result.appendChild(caption);
      }
      if (!marked.length) return result.childNodes.length ? result : null;
      const used = new Set(marked.map((entry) => entry.y));
      const left = Math.min(...marked.map((entry) => entry.x));
      const right = Math.max(...marked.map((entry) => entry.x + entry.width));
      let section = null;
      let source = null;
      rows.forEach((row, y) => {
        if (!used.has(y)) return;
        if (row.parentElement !== source) {
          source = row.parentElement;
          section = result.appendChild(inert.createElement(source.localName === 'table' ? 'tbody' : source.localName));
        }
        const line = section.appendChild(inert.createElement('tr'));
        for (let x = left; x < right; x++) {
          const entry = places[y][x];
          if (!entry) continue; // a short row in the page itself
          if (!entry.copy) { line.appendChild(inert.createElement(entry.cell.localName)); continue; }
          if (entry.y !== y || entry.x !== x) continue;
          let height = 0;
          for (let dy = 0; dy < entry.height; dy++) if (used.has(y + dy)) height++;
          entry.copy.removeAttribute('rowspan');
          if (height > 1) entry.copy.setAttribute('rowspan', String(height));
          line.appendChild(entry.copy);
        }
      });
      return result;
    }

    let root = range.commonAncestorContainer;
    if (root.nodeType === 3) root = root.parentElement;
    if (!root) return { html: '', formulas: false };
    // Marked cells, or a formula whose marked parts have a common parent.
    const typeset = root.closest(TYPESET);
    if (typeset?.parentElement) root = typeset.parentElement;
    if (/^(table|thead|tbody|tfoot|tr)$/.test(root.localName) && root.closest('table')?.parentElement) root = root.closest('table').parentElement;

    let content = inert.createDocumentFragment();
    const rootStyle = styleOf(root);
    const inPre = Boolean(root.closest('pre'));
    copyChildren(root, rootStyle, content, !inPre && keepsBreaks(rootStyle));
    if (!content.childNodes.length) return { html: '', formulas: false };

    const wrap = (element) => { element.appendChild(content); content = inert.createDocumentFragment(); content.appendChild(element); return element; };
    // Structure the copy lost because the range starts below its container.
    if (root.localName === 'ol' || root.localName === 'ul') wrap(copyElement(root, inert));
    const pre = root.closest('pre');
    for (let node = root; node && node !== doc.body; node = node.parentElement) {
      const style = styleOf(node);
      if (node.localName === 'pre' || (INLINE_CONTEXT.has(node.localName) && !isUnstyled(node.localName, style))) wrap(copyElement(node, inert));
      if (node === pre) break;
      if (isCodeBlock(node, style)) { wrap(inert.createElement('pre')); break; }
      if (!pre && !INLINE_CONTEXT.has(node.localName) && style.display !== 'inline') break;
    }
    // Dragging over a heading marks the text inside it, a triple click the heading.
    const heading = root.closest(HEADINGS);
    if (heading && !isCut(heading) && !content.querySelector(HEADINGS)) wrap(copyElement(heading, inert));
    if (!pre && !heading && keepsBlanks(rootStyle) && content.firstChild.localName !== 'pre') wrap(inert.createElement('div')).setAttribute('style', 'white-space:pre-wrap');
    const holder = inert.createElement('div');
    holder.appendChild(content);
    for (const list of holder.querySelectorAll('ol')) {
      const first = [...list.children].find((item) => item.hasAttribute('data-number'));
      if (first && (list.hasAttribute('reversed') || first.getAttribute('data-number') !== '1')) list.setAttribute('start', first.getAttribute('data-number'));
    }
    holder.querySelectorAll('[data-number]').forEach((item) => item.removeAttribute('data-number'));
    // Whitespace alone is no structure; the caller falls back to plain text.
    return { html: holder.textContent.trim() || holder.querySelector('hr,img') ? holder.innerHTML : '', formulas: Boolean(holder.querySelector('[data-shown]')) };
  }

  // Reads a copy: `plain` with line breaks between blocks, `shown` as the page
  // has it, with formulas in pieces.
  function readCopy(holder) {
    let shown = '';
    let plain = '';
    const visit = (node) => {
      if (node.nodeType === 3) { shown += node.data; plain += node.data; return; }
      const hidden = node.getAttribute('data-shown');
      if (hidden !== null) { shown += hidden; plain += node.textContent; return; }
      const block = BLOCKS.has(node.localName) && !/^(img|input|td|th)$/.test(node.localName);
      if (block && plain && !plain.endsWith('\n')) plain += '\n';
      node.childNodes.forEach(visit);
      if (/^(td|th)$/.test(node.localName)) plain += '\t';
      if (block && !plain.endsWith('\n')) plain += '\n';
    };
    holder.childNodes.forEach(visit);
    return { shown, plain: plain.trim() };
  }

  const holderOf = (html, doc) => {
    const holder = doc.implementation.createHTMLDocument('').createElement('div');
    holder.innerHTML = html;
    return holder;
  };

  // The same reading for a part of the page that is not marked.
  function captureUnmarked(range, win) {
    const holder = holderOf(captureRange(range, win).html, win.document);
    const text = readCopy(holder).plain;
    holder.querySelectorAll('[data-shown]').forEach((node) => node.removeAttribute('data-shown'));
    return { text, html: holder.innerHTML };
  }

  // The browser's plain text holds such a formula twice and in pieces. If the
  // copy is otherwise complete, its text with the readable formula replaces it.
  function readableText(text, html, doc) {
    const holder = holderOf(html, doc);
    const { shown, plain } = readCopy(holder);
    if (!isPartOf(squash(text), squash(shown))) return { text, html };
    holder.querySelectorAll('[data-shown]').forEach((node) => node.removeAttribute('data-shown'));
    return { text: plain, html: holder.innerHTML };
  }

  // Returns {text, html, sourceUrl} plus the focus facts needed to pick the
  // active frame. The focus facts are not part of the transport contract.
  function captureFromWindow(win = globalThis) {
    const active = win.document.activeElement;
    const focus = {
      hasFocus: win.document.hasFocus(),
      delegatesToFrame: Boolean(active && /^(iframe|frame)$/.test(active.localName))
    };
    const selection = win.getSelection();
    let text = selection ? selection.toString() : '';
    let html = '';
    if (text.trim() && !(active && /^(textarea|input)$/.test(active.localName))) {
      try {
        let formulas = false;
        for (let i = 0; i < selection.rangeCount; i++) {
          const part = captureRange(selection.getRangeAt(i), win);
          html += part.html;
          formulas ||= part.formulas;
        }
        if (formulas) ({ text, html } = readableText(text, html, win.document));
      } catch (_) {
        html = '';
      }
    }
    return { text, html, sourceUrl: pageAddress(win), focus };
  }

  // Picks the frame the user is working in. An inactive neighbour frame is
  // never used, even if it still holds an older selection.
  function pickActiveFrame(results) {
    const entries = (results || []).filter((entry) => entry && entry.result);
    const top = entries.find((entry) => entry.frameId === 0) || null;
    if (top && !top.result.focus.delegatesToFrame) return top;
    const children = entries.filter((entry) => entry !== top && !entry.result.focus.delegatesToFrame);
    const focused = children.filter((entry) => entry.result.focus.hasFocus);
    if (focused.length === 1) return focused[0];
    const marked = children.filter((entry) => entry.result.text.trim());
    return marked.length === 1 ? marked[0] : null;
  }

  globalThis.FlashDocSelection = Object.freeze({
    captureFromWindow,
    captureRange: captureUnmarked,
    pageAddress,
    pickActiveFrame,
    createSelectionPayload,
    withRuntimeContext,
    hasStructuredHtml,
    fields: Object.freeze(['text', 'html', 'sourceUrl', 'frameId'])
  });
})();
