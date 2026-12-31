/**
 * FlashDocExpand (FLAS-22): grows the marked part to a row, table, list, section
 * and so on. The page's own selection changes only when the user accepts the
 * preview. Everything stays in the document this script runs in.
 */
(function () {
  'use strict';
  if (globalThis.FlashDocExpand) return;

  const LIMIT = 200000; // characters
  const HEADINGS = 'h1,h2,h3,h4,h5,h6';
  const APART = 'nav,aside,footer,dialog';
  const BLOCKS = 'p,div,ul,ol,dl,table,pre,blockquote,section,article,figure,form,hr,' + HEADINGS;
  const KINDS = {
    tr: 'row', table: 'table', ul: 'list', ol: 'list', menu: 'list', li: 'item', pre: 'code', blockquote: 'quote',
    p: 'paragraph', dt: 'paragraph', dd: 'paragraph', figcaption: 'paragraph', address: 'paragraph',
    h1: 'paragraph', h2: 'paragraph', h3: 'paragraph', h4: 'paragraph', h5: 'paragraph', h6: 'paragraph'
  };
  const text = (key, args) => chrome.i18n.getMessage('expand_' + key, args) || key;
  const squash = (value) => value.replace(/\s+/g, ' ').trim();
  const isShown = (element) => element.getClientRects().length > 0;

  function kindOf(element) {
    if (element.closest('pre') && element.localName !== 'pre') return null;
    if (KINDS[element.localName]) return KINDS[element.localName];
    // Text directly in a box of its own, as chats and web apps have it.
    const own = [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim());
    const box = !/^(inline|contents|none|table)/.test(getComputedStyle(element).display);
    return own && box && !/^(td|th|body|main)$/.test(element.localName) && !element.querySelector(BLOCKS) ? 'paragraph' : null;
  }

  // From a heading to the next one of the same or a higher rank, at most to the
  // end of the article, section or page part they are in.
  function sectionOf(heading, headings, start) {
    let area = heading.parentElement;
    while (area !== document.body && !(area.matches('article,main,section,[role="main"]') && area.contains(start))) area = area.parentElement;
    const range = document.createRange();
    range.setStartBefore(heading);
    range.setEnd(area, area.childNodes.length);
    const follows = (node) => heading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING && area.contains(node);
    const next = [...headings.filter((other) => other.localName <= heading.localName && follows(other)),
      ...[...area.querySelectorAll('nav,aside,footer')].filter((part) => follows(part) && !part.contains(start))]
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0];
    if (!next) return range;
    // Leave out the box around the next heading unless this section reaches into it.
    let edge = next;
    while (edge.parentElement !== area && !edge.parentElement.contains(heading)) {
      const lead = document.createRange();
      lead.setStart(edge.parentElement, 0);
      lead.setEndBefore(next);
      if (lead.toString().trim() && !edge.parentElement.matches('article,section')) break;
      edge = edge.parentElement;
    }
    range.setEndBefore(edge);
    return range;
  }

  const contains = (outer, inner) => outer.compareBoundaryPoints(Range.START_TO_START, inner) <= 0 && outer.compareBoundaryPoints(Range.END_TO_END, inner) >= 0;

  /** The parts of the page around a range, from small to large, the range first. */
  function levelsAround(original) {
    const node = original.commonAncestorContainer;
    const found = [];
    for (let element = node.nodeType === 1 ? node : node.parentElement; element && element !== document.body; element = element.parentElement) {
      const kind = kindOf(element);
      if (!kind) continue;
      const range = document.createRange();
      range.selectNode(element);
      found.push({ kind, range });
    }
    const start = original.startContainer;
    const headings = [...document.body.querySelectorAll(HEADINGS)].filter((heading) => isShown(heading) && (!heading.closest(APART) || heading.closest(APART).contains(start)));
    let rank = 'h7';
    for (const heading of headings.filter((h) => h.contains(start) || h.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).reverse()) {
      if (heading.localName >= rank) continue;
      rank = heading.localName;
      found.push({ kind: 'section', range: sectionOf(heading, headings, start), title: squash(heading.textContent) });
    }
    const levels = [{ kind: 'selection', range: original.cloneRange() }];
    const size = (level) => level.range.toString().length;
    for (const level of found.sort((a, b) => size(a) - size(b))) {
      const last = levels[levels.length - 1];
      if (contains(level.range, last.range) && squash(level.range.toString()) !== squash(last.range.toString())) levels.push(level);
    }
    for (const level of levels) level.tooLarge = level.kind !== 'selection' && size(level) > LIMIT;
    return levels;
  }

  const read = (range) => globalThis.FlashDocSelection.captureRange(range, globalThis);

  const STYLE = `
    section { border-color: #00725d; width: 380px; }
    .area { position: fixed; box-sizing: border-box; border: 3px solid #00725d; background: rgba(0,114,93,.14); border-radius: 4px; pointer-events: none; }
    .levels { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .levels div { display: contents; }
    [aria-checked="true"] { background: #d5ece4; font-weight: 600; box-shadow: inset 0 0 0 1px #00725d; }
    .excerpt { overflow-wrap: anywhere; }`;

  const nameOf = (level) => (level.title ? text('sectionNamed', [level.title.length > 40 ? level.title.slice(0, 40).trimEnd() + '…' : level.title]) : text(level.kind));

  // Beginning and end, enough to recognise the part.
  function excerptOf(value) {
    const words = squash(value);
    return words.length > 130 ? words.slice(0, 80).trimEnd() + ' … ' + words.slice(-45).trimStart() : words;
  }

  let current = null;

  function close(restore) {
    if (!current) return;
    const { box, stop, original, words } = current;
    current = null;
    stop.abort();
    box.close();
    if (restore && original.toString() === words) mark(original);
  }

  function mark(range) {
    const selection = getSelection();
    const now = selection.rangeCount ? selection.getRangeAt(0) : null;
    if (now && now.toString() === range.toString() && contains(now, range) && contains(range, now)) return;
    selection.setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
  }

  function start() {
    close(true);
    const selection = getSelection();
    const field = /^(textarea|input)$/.test(document.activeElement?.localName);
    const usable = selection.rangeCount && selection.toString().trim() && !field;
    const original = usable ? selection.getRangeAt(0).cloneRange() : null;
    const box = globalThis.FlashDocPanel.open('flashdoc-expand', STYLE);
    const stop = new AbortController();
    current = { box, stop, original, words: original ? original.toString() : '' };
    if (!original) current.original = document.createRange();
    const { panel, root, host } = box;
    const { button } = globalThis.FlashDocPanel;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', text('title'));

    const message = document.createElement('p');
    message.className = 'message';
    message.setAttribute('role', 'status');
    const excerpt = document.createElement('p');
    excerpt.className = 'hint excerpt';
    const choice = document.createElement('div');
    choice.className = 'levels';
    const group = document.createElement('div');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', text('title'));
    const actions = document.createElement('div');
    actions.className = 'actions';
    const area = document.createElement('div');
    area.className = 'area';

    const levels = original ? levelsAround(original) : [];
    let at = 0;
    let seen = null; // what the preview showed

    const place = () => {
      const rect = levels[at].range.getBoundingClientRect();
      Object.assign(area.style, { left: rect.left - 3 + 'px', top: rect.top - 3 + 'px', width: rect.width + 6 + 'px', height: rect.height + 6 + 'px' });
    };
    const number = (value) => value.toLocaleString(chrome.i18n.getUILanguage());

    function show(index, notice = '', focus = false) {
      const level = levels[index];
      if (level.tooLarge) {
        message.textContent = text('tooLarge', [nameOf(level), number(level.range.toString().length), number(LIMIT)]);
        return;
      }
      at = index;
      seen = read(level.range);
      const words = squash(seen.text);
      message.textContent = (notice ? notice + ' ' : '') + text('size', [nameOf(level), number(words.length)]);
      excerpt.textContent = excerptOf(words);
      [...group.children].forEach((radio, i) => { radio.setAttribute('aria-checked', String(i === at)); radio.tabIndex = i === at ? 0 : -1; });
      narrower.disabled = at === 0;
      wider.disabled = at === levels.length - 1;
      if (focus) group.children[at].focus({ preventScroll: true });
      place();
    }

    function accept() {
      const { kind, range, title } = levels[at];
      const now = read(range);
      const same = range.startContainer.isConnected && now.html === seen.html && now.text === seen.text;
      if (same) {
        close(false);
        mark(range);
        const rect = range.getBoundingClientRect();
        // The buttons beside the marked text, as after marking by hand.
        globalThis.FlashDocContent?.onExpanded?.(rect.left, Math.min(Math.max(rect.bottom, 0), innerHeight));
        return;
      }
      // Something was added, removed or changed after the preview.
      if (!original.startContainer.isConnected || original.toString() !== current.words) { onlySay(text('gone')); return; }
      levels.splice(0, levels.length, ...levelsAround(original));
      fill();
      const again = levels.findIndex((level) => level.kind === kind && level.title === title && !level.tooLarge);
      show(Math.max(again, 0), text('changed'));
    }

    function onlySay(sentence) {
      message.textContent = sentence;
      excerpt.remove(); choice.remove(); area.remove();
      actions.replaceChildren(button('cancel', text('close'), () => close(false), true));
      actions.firstChild.focus({ preventScroll: true });
    }

    const narrower = button('narrower', '−', () => show(at - 1));
    const wider = button('wider', '+', () => show(at + 1));
    narrower.setAttribute('aria-label', text('narrower')); narrower.title = text('narrower');
    wider.setAttribute('aria-label', text('wider')); wider.title = text('wider');
    const fill = () => group.replaceChildren(...levels.map((level, index) => {
      const radio = button('level', nameOf(level), () => show(index, '', true));
      radio.dataset.kind = level.kind;
      radio.setAttribute('role', 'radio');
      return radio;
    }));
    fill();
    choice.append(narrower, wider, group);
    actions.append(button('accept', text('accept'), accept, true), button('cancel', text('cancel'), () => close(true)));
    panel.append(message, excerpt, choice, actions);
    root.prepend(area);

    // A click in the box must not take the page's selection away.
    host.addEventListener('mousedown', (event) => event.preventDefault());
    const { signal } = stop;
    addEventListener('keydown', (event) => {
      if (!event.isTrusted) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(true); return; }
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step || !root.activeElement?.dataset.kind) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (levels[at + step]) show(at + step, '', true);
    }, { capture: true, signal });
    addEventListener('pointerdown', (event) => { if (event.isTrusted && !event.composedPath().includes(host) && event.target !== document.documentElement) close(false); }, { capture: true, signal });
    addEventListener('scroll', () => { if (area.isConnected) place(); }, { capture: true, passive: true, signal });
    addEventListener('resize', () => { if (area.isConnected) place(); }, { signal });
    addEventListener('pagehide', () => close(false), { signal });

    if (levels.length < 2) { onlySay(text('nothing')); return; }
    show(levels[1].tooLarge ? 0 : 1);
    group.children[at].focus({ preventScroll: true });
  }

  globalThis.FlashDocExpand = Object.freeze({ start, levelsAround, nameOf, excerptOf, read, mark, STYLE });
})();
