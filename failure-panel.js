/**
 * Shown in the tab where a save failed (FLAS-23). The marked text stays in this
 * script's memory only, never in the page, and is dropped on success, on close,
 * when the tab is left and when the page changes. Injected on demand.
 */
(function () {
  'use strict';
  if (globalThis.FlashDocFailurePanel) return;

  const HOST_ID = 'flashdoc-failure';
  const text = (key) => { try { return chrome.i18n.getMessage('feedback_' + key); } catch { return ''; } };
  const STYLE = `
    :host { all: initial; position: fixed; inset: auto 20px 20px auto; margin: 0; padding: 0; border: 0; background: none; overflow: visible; z-index: 2147483647; }
    section { box-sizing: border-box; width: 340px; max-width: calc(100vw - 40px); padding: 16px; border: 1px solid #b42318; border-radius: 8px; background: #fff; color: #172b3a; font: 14px/1.45 system-ui, sans-serif; box-shadow: 0 8px 24px rgba(0,0,0,.24); }
    p { margin: 0 0 8px; } .message { font-weight: 600; } .hint { color: #475766; }
    div { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    button { font: inherit; min-height: 32px; padding: 4px 12px; border: 1px solid #00725d; border-radius: 6px; background: #fff; color: #006b5b; cursor: pointer; }
    button[data-act="retry"] { background: #006b5b; color: #fff; }
    button:focus-visible { outline: 3px solid #f5a524; outline-offset: 2px; }
    button:disabled { opacity: .55; cursor: default; }`;

  let current = null; // { job, host, message, hint, buttons, before }
  let pageUrl = '';

  function drop() {
    if (!current) return;
    returnFocus();
    current.host.remove();
    current = null;
  }

  // Back to where the user was before going into the message.
  function returnFocus() {
    if (document.activeElement === current.host && current.before?.isConnected) current.before.focus({ preventScroll: true });
  }

  function finish(message) {
    // The job, and with it the marked text, goes first.
    current.job = null;
    current.message.textContent = message;
    returnFocus();
    current.hint.remove();
    current.buttons.remove();
    const { host } = current;
    setTimeout(() => { if (current?.host === host) drop(); }, 1500);
  }

  function say(message) {
    // Emptied first so that a repeated message is announced again.
    const { message: line } = current;
    line.textContent = '';
    setTimeout(() => { line.textContent = message; }, 30);
  }

  const busy = (on) => { for (const button of current.buttons.children) if (button.dataset.act !== 'close') button.disabled = on; };

  async function save(changes) {
    const shown = current;
    busy(true);
    say(text('busy'));
    let response = null;
    let code = 'errorUnknown';
    try { response = await chrome.runtime.sendMessage({ action: 'saveContent', ...shown.job, ...changes }); }
    catch { if (!globalThis.chrome?.runtime?.id) code = 'errorUnavailable'; }
    if (current !== shown) return; // closed meanwhile, or replaced by the next failure
    if (response?.success) return finish(response.message || '');
    busy(false);
    say(response?.error || text(code));
  }

  // Pages without https have no clipboard API. The text goes straight into the
  // copy event: in the document, scripts of the page could read it, and it may
  // come from a frame that this page has no access to.
  function copyByEvent(value) {
    let copied = false;
    const fill = (event) => {
      event.stopImmediatePropagation();
      event.preventDefault();
      event.clipboardData.setData('text/plain', value);
      copied = true;
    };
    addEventListener('copy', fill, true);
    try { copied = document.execCommand('copy') && copied; } catch { copied = false; }
    removeEventListener('copy', fill, true);
    return copied;
  }

  async function copy() {
    const shown = current;
    const value = shown.job.selection.text;
    let copied = false;
    try { await navigator.clipboard.writeText(value); copied = true; }
    catch {
      copied = copyByEvent(value);
    }
    if (current !== shown) return;
    if (copied) finish(text('copied')); else say(text('copyFailed'));
  }

  const ACTIONS = {
    retry: () => save(),
    // The marked characters as they are, without a detour through the HTML.
    text: () => save({ type: 'txt', selection: { ...current.job.selection, html: '' } }),
    document: () => save({ type: 'json-document' }),
    copy, close: drop
  };
  // Invalid data fails again in the same way, so a retry is not offered.
  const CHOICES = { errorJson: ['text', 'document', 'copy', 'close'] };

  // While a modal dialog of the page is open, only its content can be used. The
  // message goes inside and moves out again when the dialog is closed.
  function attach(host) {
    const dialog = [...document.querySelectorAll('dialog:modal')].findLast((open) => open !== host);
    (dialog || document.documentElement).append(host);
    // The top layer keeps the message above everything else.
    try { host.popover = 'manual'; host.showPopover(); } catch { /* older Chrome: z-index */ }
    dialog?.addEventListener('close', () => { if (current?.host === host) attach(host); }, { once: true });
  }

  function show({ code, message, url, job }) {
    drop();
    // The user may have moved on while the file was being made.
    if (document.visibilityState !== 'visible' || location.href.replace(/#$/, '') !== url) return false;
    pageUrl = location.href;
    const before = document.activeElement;
    const host = document.createElement('div');
    host.id = HOST_ID;
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];
    const panel = document.createElement('section');
    panel.dir = chrome.i18n.getMessage('@@bidi_dir') || 'ltr';
    const line = document.createElement('p');
    line.className = 'message';
    line.setAttribute('role', 'alert');
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = text('keep');
    const buttons = document.createElement('div');
    for (const act of CHOICES[code] || ['retry', 'copy', 'close']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.act = act;
      button.textContent = text(act);
      // Only the user may act here, not a script of the page.
      button.addEventListener('click', (event) => { if (event.isTrusted) ACTIONS[act](); });
      buttons.append(button);
    }
    panel.append(line, hint, buttons);
    panel.addEventListener('keydown', (event) => { if (event.isTrusted && event.key === 'Escape') drop(); });
    root.append(panel);
    // Rules of the page, such as "div:empty", must not hide the message.
    for (const [name, value] of [['display', 'block'], ['visibility', 'visible'], ['opacity', '1']]) host.style.setProperty(name, value, 'important');
    attach(host);
    const box = panel.getBoundingClientRect();
    if (!box.width || !box.height) { host.remove(); return false; }
    current = { job, host, message: line, hint, buttons, before };
    say(message);
    return true;
  }

  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') drop(); });
  addEventListener('pagehide', drop);
  const onNavigation = () => { if (current && location.href !== pageUrl) drop(); };
  addEventListener('popstate', onNavigation);
  addEventListener('hashchange', onNavigation);
  globalThis.navigation?.addEventListener('currententrychange', onNavigation);

  globalThis.FlashDocFailurePanel = Object.freeze({ show });
})();
