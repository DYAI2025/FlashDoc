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

  const INLINE_TAGS = new Set([...INLINE_CONTEXT, 'span', 'label', 'button', 'svg', 'time', 'small', 'big', 'q', 'cite', 'abbr', 'var', 'font', 'ins']);

  function copyElement(source, doc) {
    const tag = source.localName;
    const copy = doc.createElement(tag);
    for (const name of KEPT_ATTRIBUTES[tag] || []) {
      if (source.hasAttribute(name)) copy.setAttribute(name, source.getAttribute(name));
    }
    if (tag === 'a' && source.hasAttribute('href')) copy.setAttribute('href', source.href);
    if (tag === 'pre' || tag === 'code') {
      const language = /(?:^|\s)(?:language|lang|highlight-source)-([\w+#.-]+)/.exec(source.getAttribute('class') || '');
      if (language) copy.setAttribute('class', 'language-' + language[1]);
    }
    return copy;
  }

  function itemNumber(item) {
    const list = item.parentElement;
    let number = list.start;
    for (const other of list.children) {
      if (other.localName !== 'li') continue;
      if (other.hasAttribute('value')) number = other.value;
      if (other === item) break;
      number += list.reversed ? -1 : 1;
    }
    return number;
  }

  function captureRange(range, win) {
    const doc = win.document;
    // An inert document: nothing in the copy can load or run.
    const inert = doc.implementation.createHTMLDocument('');

    function copyNode(node, preserveBreaks) {
      if (!range.intersectsNode(node)) return null;
      if (node.nodeType === 3) {
        const from = node === range.startContainer ? range.startOffset : 0;
        const to = node === range.endContainer ? range.endOffset : node.data.length;
        const text = node.data.slice(from, to);
        if (!text) return null;
        if (!preserveBreaks || !text.includes('\n')) return inert.createTextNode(text);
        const fragment = inert.createDocumentFragment();
        text.split('\n').forEach((line, index) => {
          if (index) fragment.appendChild(inert.createElement('br'));
          if (line) fragment.appendChild(inert.createTextNode(line));
        });
        return fragment;
      }
      if (node.nodeType !== 1) return null;
      const tag = node.localName;
      if (tag === 'input') {
        if (node.type !== 'checkbox') return null;
        const box = inert.createElement('input');
        box.setAttribute('type', 'checkbox');
        if (node.checked) box.setAttribute('checked', '');
        return box;
      }
      if (SKIPPED.has(tag) || /(?:^|\s)flashdoc-/.test(node.getAttribute('class') || '')) return null;
      if (tag === 'img') {
        if (!node.alt) return null;
        const image = inert.createElement('img');
        image.setAttribute('alt', node.alt);
        image.setAttribute('src', node.src);
        return image;
      }
      const style = win.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.userSelect === 'none') return null;
      const parentStyle = node.parentElement ? win.getComputedStyle(node.parentElement) : style;
      // Remember each item's visible number; a cut-off list must not restart.
      const copy = UNWRAPPED.has(tag) ? inert.createDocumentFragment() : copyElement(node, inert);
      if (tag === 'li' && node.parentElement?.localName === 'ol') copy.setAttribute('data-number', String(itemNumber(node)));
      const breaks = tag !== 'pre' && !node.closest('pre') && /^(pre|pre-wrap|pre-line|break-spaces)$/.test(style.whiteSpace);
      const closed = tag === 'details' && !node.open;
      for (const child of node.childNodes) {
        if (closed && child.localName !== 'summary') continue;
        const part = copyNode(child, breaks);
        if (part) copy.appendChild(part);
      }
      return node.closest('pre') ? copy : applyLayout(node, tag, style, parentStyle, copy);
    }

    // The page's CSS is not copied. What it means for the text is: emphasis
    // becomes an element, and an inline element laid out as a block a <div>.
    function applyLayout(node, tag, style, parentStyle, copy) {
      if (!copy.childNodes.length) return copy;
      let result = copy;
      const enclose = (name) => { const outer = inert.createElement(name); outer.appendChild(result); result = outer; };
      const inline = style.display.startsWith('inline');
      if ((inline || node.hasAttribute('style')) && !/^(h[1-6]|t[hdr]|table|thead|tbody|tfoot|strong|b|em|i)$/.test(tag) && !node.closest('h1,h2,h3,h4,h5,h6,th')) {
        if (Number(style.fontWeight) >= 600 && Number(parentStyle.fontWeight) < 600) enclose('strong');
        if (/italic|oblique/.test(style.fontStyle) && !/italic|oblique/.test(parentStyle.fontStyle)) enclose('em');
        if (style.textDecorationLine.includes('line-through') && !/^(s|del|strike)$/.test(tag)) enclose('s');
      }
      if (INLINE_TAGS.has(tag) && !inline && style.display !== 'contents') enclose('div');
      return result;
    }

    let root = range.commonAncestorContainer;
    if (root.nodeType === 3) root = root.parentElement;
    if (!root) return '';
    let content = inert.createDocumentFragment();
    const rootBreaks = !root.closest('pre') && /^(pre|pre-wrap|pre-line|break-spaces)$/.test(win.getComputedStyle(root).whiteSpace);
    for (const child of root.childNodes) {
      const part = copyNode(child, rootBreaks);
      if (part) content.appendChild(part);
    }

    // Drop cells/items/blocks that the range only touched at its edge
    // (a triple click ends at offset 0 of the following element).
    const isBlank = (node) => !node.textContent && !node.querySelector('input,img,hr,br');
    for (const [container, offset, edge] of [[range.endContainer, range.endOffset, 'lastElementChild'], [range.startContainer, range.startOffset, 'firstElementChild']]) {
      const atEdge = edge === 'lastElementChild' ? offset === 0
        : offset === (container.nodeType === 3 ? container.data.length : container.childNodes.length);
      if (!atEdge || container === root) continue;
      for (;;) {
        let node = content;
        while (node[edge]) node = node[edge];
        if (node === content || !isBlank(node) || /^(hr|br|input|img)$/.test(node.localName)) break;
        node.remove();
      }
    }
    if (!content.childNodes.length) return '';

    const wrap = (element) => { element.appendChild(content); content = inert.createDocumentFragment(); content.appendChild(element); };
    // Structure the copy lost because the range starts below its container.
    const list = root.localName === 'ol' || root.localName === 'ul' ? root : null;
    if (list) {
      const element = copyElement(list, inert);
      wrap(element);
    } else if (/^(table|thead|tbody|tfoot|tr)$/.test(root.localName)) {
      if (root.localName === 'tr') wrap(inert.createElement('tr'));
      if (/^(thead|tbody|tfoot)$/.test(root.localName)) wrap(inert.createElement(root.localName));
      wrap(inert.createElement('table'));
    }
    const pre = root.closest('pre');
    for (let node = root; node && node !== doc.body; node = node.parentElement) {
      if (node.localName === 'pre' || INLINE_CONTEXT.has(node.localName)) wrap(copyElement(node, inert));
      if (!pre && !INLINE_CONTEXT.has(node.localName) && win.getComputedStyle(node).display !== 'inline') break;
      if (node === pre) break;
    }
    const holder = inert.createElement('div');
    holder.appendChild(content);
    for (const list of holder.querySelectorAll('ol')) {
      const first = [...list.children].find((item) => item.hasAttribute('data-number'));
      if (first && first.getAttribute('data-number') !== '1') list.setAttribute('start', first.getAttribute('data-number'));
    }
    holder.querySelectorAll('[data-number]').forEach((item) => item.removeAttribute('data-number'));
    // Whitespace alone is no structure; the caller falls back to plain text.
    return holder.textContent.trim() || holder.querySelector('hr,img') ? holder.innerHTML : '';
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
    const text = selection ? selection.toString() : '';
    let html = '';
    if (text.trim() && !(active && /^(textarea|input)$/.test(active.localName))) {
      try {
        for (let i = 0; i < selection.rangeCount; i++) html += captureRange(selection.getRangeAt(i), win);
      } catch (_) {
        html = '';
      }
    }
    return { text, html, sourceUrl: win.location.href, focus };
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
    pickActiveFrame,
    createSelectionPayload,
    withRuntimeContext,
    hasStructuredHtml,
    fields: Object.freeze(['text', 'html', 'sourceUrl', 'frameId'])
  });
})();
