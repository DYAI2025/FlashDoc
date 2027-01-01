/**
 * FlashDocAiPanel (FLAS-20): the marked text as context for AI tools, with an
 * optional note and an optional part of the page around it. What is added is
 * shown first. The text itself is made by the worker, for the count, the copy
 * and the file alike. Nothing is stored.
 */
(function () {
  'use strict';
  if (globalThis.FlashDocAiPanel) return;

  const LIMIT = 20000; // characters of the part around the selection
  const text = (key, args) => chrome.i18n.getMessage('ai_' + key, args) || key;
  const language = chrome.i18n.getUILanguage();
  const number = (value) => value.toLocaleString(language);
  const STYLE = `
    .levels { margin-bottom: 12px; }
    .area[hidden] { display: none; }
    label { display: block; margin: 8px 0 4px; }
    textarea { box-sizing: border-box; display: block; width: 100%; height: 64px; margin: 4px 0 12px; padding: 6px; border: 1px solid #5d6f7e; border-radius: 6px; background: #fff; color: inherit; font: inherit; resize: vertical; }
    section:focus { outline: none; }
    textarea:focus-visible, input:focus-visible { outline: 3px solid #f5a524; outline-offset: 2px; }`;

  let current = null;

  function close() {
    if (!current) return;
    const { box, stop, original, words } = current;
    current = null;
    stop.abort();
    box.close();
    if (original && original.toString() === words) globalThis.FlashDocExpand.mark(original);
  }

  /** `selection` is the usual payload, read by the worker just before. */
  function start({ selection, offerSource }) {
    close();
    const { levelsAround, nameOf, excerptOf, read, STYLE: SHARED } = globalThis.FlashDocExpand;
    const { open, button } = globalThis.FlashDocPanel;
    const now = getSelection();
    const original = now.rangeCount && now.toString().trim() ? now.getRangeAt(0).cloneRange() : null;
    const box = open('flashdoc-ai', SHARED + STYLE);
    const stop = new AbortController();
    current = { box, stop, original, words: original?.toString() };
    const { panel, root, host } = box;
    const make = (tag, className, content = '') => Object.assign(document.createElement(tag), { className, textContent: content });
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', text('title'));

    const message = make('p', 'message', text('title'));
    message.setAttribute('role', 'status');
    const size = make('p', 'hint size');
    const excerpt = make('p', 'hint excerpt');
    const note = document.createElement('textarea');
    note.dir = 'auto';
    const noteLabel = make('label', '', text('note'));
    noteLabel.append(note);
    const around = make('p', 'hint', text('around'));
    const group = make('div', 'levels');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', text('around'));
    const area = make('div', 'area');
    const source = Object.assign(document.createElement('input'), { type: 'checkbox' });
    source.dataset.act = 'source';
    const sourceLabel = make('label', '');
    sourceLabel.append(source, ' ' + text('source'));

    // Read now: not available any more once the extension is updated.
    const say = { title: text('title'), busy: text('busy'), failed: text('failed'), gone: chrome.i18n.getMessage('expand_gone') };

    // The first choice adds nothing. A part is read when it is chosen, so what
    // was shown is what is used, whatever the page does afterwards.
    const levels = [{ kind: 'none' }, ...(original ? levelsAround(original).slice(1) : [])];
    let at = 0;
    let context = null;

    const job = (run) => ({ action: 'aiContext', run, selection, context, note: note.value, source: source.checked });
    const ask = async (run) => { try { return await chrome.runtime.sendMessage(job(run)); } catch { return null; } };
    let asked = 0;
    async function count() {
      const mine = ++asked;
      const answer = await ask('measure');
      if (mine === asked && answer) size.textContent = text('size', [number(answer.characters), number(answer.tokens)]);
    }
    let timer = 0;
    const countSoon = () => { clearTimeout(timer); timer = setTimeout(count, 150); };

    const place = () => {
      if (!context) return;
      const rect = levels[at].range.getBoundingClientRect();
      Object.assign(area.style, { left: rect.left - 3 + 'px', top: rect.top - 3 + 'px', width: rect.width + 6 + 'px', height: rect.height + 6 + 'px' });
    };

    function choose(index) {
      const level = levels[index];
      const part = level.range ? read(level.range) : null;
      if (part && part.text.length > LIMIT) {
        message.textContent = text('tooLarge', [nameOf(level), number(part.text.length), number(LIMIT)]);
        return;
      }
      if (part && !part.text.trim()) { message.textContent = say.gone; return; }
      at = index;
      context = part;
      message.textContent = say.title;
      excerpt.textContent = part ? excerptOf(part.text) : '';
      area.hidden = !part;
      [...group.children].forEach((radio, i) => { radio.setAttribute('aria-checked', String(i === at)); radio.tabIndex = i === at ? 0 : -1; });
      place();
      count();
    }

    async function send(run) {
      const buttons = [...actions.children].slice(0, 2);
      const pressed = root.activeElement;
      panel.focus({ preventScroll: true }); // a disabled button would lose it
      buttons.forEach((one) => { one.disabled = true; });
      message.textContent = say.busy;
      const answer = await ask(run);
      if (current?.box !== box) return; // closed meanwhile
      buttons.forEach((one) => { one.disabled = false; });
      message.textContent = answer?.message || answer?.error || say.failed;
      if (!answer?.success) { if (pressed?.isConnected) box.focus(pressed); return; }
      box.returnFocus();
      [size, noteLabel, around, group, excerpt, sourceLabel, actions, area].forEach((part) => part.remove());
      setTimeout(() => { if (current?.box === box) close(); }, 1500);
    }

    group.append(...levels.map((level, index) => {
      const radio = button('level', level.kind === 'none' ? text('none') : nameOf(level), () => choose(index));
      radio.dataset.kind = level.kind;
      radio.setAttribute('role', 'radio');
      return radio;
    }));
    const actions = make('div', 'actions');
    actions.append(button('copy', text('copy'), () => send('copy'), true), button('download', text('download'), () => send('download')), button('cancel', text('cancel'), close));
    panel.append(message, size, noteLabel);
    if (levels.length > 1) panel.append(around, group, excerpt);
    if (offerSource) panel.append(sourceLabel);
    panel.append(actions);
    root.prepend(area);

    const { signal } = stop;
    host.addEventListener('mousedown', (event) => { if (event.composedPath()[0] !== note) event.preventDefault(); });
    box.onInput = countSoon;
    panel.tabIndex = -1;
    source.addEventListener('change', count);
    box.onKey = (event) => {
      if (event.key === 'Escape' && !event.isComposing) { event.preventDefault(); event.stopImmediatePropagation(); close(); return; }
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (step && root.activeElement?.dataset.kind) {
        event.preventDefault();
        if (levels[at + step]) { choose(at + step); box.focus(group.children[at]); }
      }
    };
    addEventListener('scroll', place, { capture: true, passive: true, signal });
    addEventListener('resize', place, { signal });
    addEventListener('pagehide', close, { signal });

    choose(0);
    box.focus(actions.firstChild);
    panel.scrollTop = 0;
  }

  globalThis.FlashDocAiPanel = Object.freeze({ start });
})();
