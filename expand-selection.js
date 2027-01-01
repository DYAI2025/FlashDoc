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
  // Nothing once the extension was updated while the box is open.
  const text = (key, args) => { try { return chrome.i18n.getMessage('expand_' + key, args); } catch { return ''; } };
  const language = chrome.i18n.getUILanguage();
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
  // end of the article, section or page part they are in. Notes inside belong to
  // it; menus, adverts and imprints beside or after it do not.
  function sectionOf(heading, headings, start) {
    let area = heading.parentElement;
    while (area !== document.body && !(area.matches('article,main,section,[role="main"]') && area.contains(start))) area = area.parentElement;
    const range = document.createRange();
    range.setStartBefore(heading);
    range.setEnd(area, area.childNodes.length);
    const follows = (node) => heading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING && area.contains(node);
    let next = headings.find((other) => other.localName <= heading.localName && follows(other));
    if (next) range.setEndBefore(next);
    const common = document.createRange();
    common.setStart(heading, 0);
    if (follows(start)) common.setEnd(start, 0);
    const shared = common.commonAncestorContainer;
    for (const part of [...area.querySelectorAll('nav,aside,footer')].reverse()) {
      if (!follows(part) || part.contains(start) || !range.intersectsNode(part) || part.parentElement.closest('blockquote,figure,nav,aside,footer')) continue;
      const rest = range.cloneRange();
      rest.setStartAfter(part);
      const own = part.localName === 'aside' && area.matches('article,section');
      const last = !next && !own && !read(rest).text.trim();
      if (shared.contains(part) && !last) continue;
      range.setEndBefore(part);
      next = part;
    }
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

  // A triple click ends at the start of the next block. For what lies around the
  // marked text only its words count.
  function wordsOf(original) {
    const end = original.endContainer;
    if (end.nodeType === 3 && original.endOffset > 0) return original;
    const walker = document.createTreeWalker(original.commonAncestorContainer, NodeFilter.SHOW_TEXT);
    let last = null;
    while (walker.nextNode()) if (original.intersectsNode(walker.currentNode) && walker.currentNode !== end && walker.currentNode.data.trim()) last = walker.currentNode;
    if (!last || last === original.startContainer && !last.data.slice(original.startOffset).trim()) return original;
    const range = original.cloneRange();
    range.setEnd(last, last.length);
    const rest = original.cloneRange();
    rest.setStart(last, last.length);
    return rest.cloneContents().querySelector('img,svg,video,canvas,input,hr') ? original : range;
  }

  /** The parts of the page around a range, from small to large, the range first. */
  function levelsAround(original) {
    const words = wordsOf(original);
    const node = words.commonAncestorContainer;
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
      if (contains(level.range, levels.length > 1 ? last.range : words) && squash(level.range.toString()) !== squash(last.range.toString())) levels.push(level);
    }
    // Measured exactly only where it matters: data in scripts is text, too.
    for (const level of levels.slice(1)) if (size(level) > LIMIT) level.length = read(level.range).text.length;
    for (const level of levels) level.tooLarge = level.length > LIMIT;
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
    if (restore && original && original.toString() === words) mark(original);
  }

  function mark(range) {
    const selection = getSelection();
    const now = selection.rangeCount ? selection.getRangeAt(0) : null;
    if (now && now.toString() === range.toString() && contains(now, range) && contains(range, now)) return;
    selection.setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
  }

  function start() {
    close(false);
    const selection = getSelection();
    const field = /^(textarea|input)$/.test(document.activeElement?.localName);
    const usable = selection.rangeCount && selection.toString().trim() && !field;
    const original = usable ? selection.getRangeAt(0).cloneRange() : null;
    const box = globalThis.FlashDocPanel.open('flashdoc-expand', STYLE);
    const stop = new AbortController();
    current = { box, stop, original, words: original ? original.toString() : '' };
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
    let warned = false; // the user was told that this part changes

    const place = () => {
      const rect = levels[at].range.getBoundingClientRect();
      Object.assign(area.style, { left: rect.left - 3 + 'px', top: rect.top - 3 + 'px', width: rect.width + 6 + 'px', height: rect.height + 6 + 'px' });
    };
    const number = (value) => value.toLocaleString(language);

    function show(index, notice = '', focus = false) {
      const level = levels[index];
      if (level.tooLarge) {
        message.textContent = text('tooLarge', [nameOf(level), number(level.length), number(LIMIT)]);
        return;
      }
      at = index;
      warned = Boolean(notice);
      seen = read(level.range);
      const words = squash(seen.text);
      message.textContent = (notice ? notice + ' ' : '') + text('size', [nameOf(level), number(words.length)]);
      excerpt.textContent = excerptOf(words);
      [...group.children].forEach((radio, i) => { radio.setAttribute('aria-checked', String(i === at)); radio.tabIndex = i === at ? 0 : -1; });
      narrower.disabled = at === 0;
      wider.disabled = at === levels.length - 1;
      if (focus) box.focus(group.children[at]);
      place();
    }

    function accept() {
      const { kind, range, title } = levels[at];
      const now = read(range);
      // A clock never stands still: after one warning only digits may differ.
      const plain = (value) => (warned ? value.replace(/\d+/g, '0') : value);
      const same = range.startContainer.isConnected && plain(now.html) === plain(seen.html) && plain(now.text) === plain(seen.text);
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
      box.focus(actions.firstChild);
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
    box.onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(true); return; }
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!step || !root.activeElement?.dataset.kind) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (levels[at + step]) show(at + step, '', true);
    };
    addEventListener('pointerdown', (event) => { if (event.isTrusted && !event.composedPath().includes(host) && event.target !== document.documentElement) close(false); }, { capture: true, signal });
    addEventListener('scroll', () => { if (area.isConnected) place(); }, { capture: true, passive: true, signal });
    addEventListener('resize', () => { if (area.isConnected) place(); }, { signal });
    addEventListener('pagehide', () => close(false), { signal });

    if (levels.length < 2) { onlySay(text('nothing')); return; }
    show(levels[1].tooLarge ? 0 : 1);
    box.focus(group.children[at]);
    panel.scrollTop = 0; // name and size first
  }

  globalThis.FlashDocExpand = Object.freeze({ start, levelsAround, nameOf, excerptOf, read, mark, STYLE });
})();
