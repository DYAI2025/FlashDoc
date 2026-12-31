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
  let current = null; // { job, box, message, hint, buttons }
  let pageUrl = '';

  function drop() {
    if (!current) return;
    current.box.close();
    current = null;
  }

  function finish(message) {
    // The job, and with it the marked text, goes first.
    current.job = null;
    current.message.textContent = message;
    current.box.returnFocus();
    current.hint.remove();
    current.buttons.remove();
    const { box } = current;
    setTimeout(() => { if (current?.box === box) drop(); }, 1500);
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

  async function copy() {
    const shown = current;
    const copied = await globalThis.FlashDocClipboard.write(shown.job.copyText ?? shown.job.selection.text);
    if (current !== shown) return;
    if (copied) finish(text(shown.job.copyText ? 'copiedToClipboard' : 'copied')); else say(text('copyFailed'));
  }

  const ACTIONS = {
    retry: () => save(),
    // The marked characters as they are, without a detour through the HTML.
    text: () => save({ type: 'txt', selection: { ...current.job.selection, html: '' } }),
    document: () => save({ type: 'json-document' }),
    copy, close: drop
  };
  // Invalid data fails again in the same way, so a retry is not offered.
  const CHOICES = { errorJson: ['text', 'document', 'copy', 'close'], errorCopy: ['copy', 'text', 'close'] };

  function show({ code, message, url, job }) {
    drop();
    // The user may have moved on while the file was being made.
    if (document.visibilityState !== 'visible' || location.href.replace(/#$/, '') !== url) return false;
    pageUrl = location.href;
    const box = globalThis.FlashDocPanel.open(HOST_ID);
    const { panel } = box;
    const line = document.createElement('p');
    line.className = 'message';
    line.setAttribute('role', 'alert');
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = text('keep');
    const buttons = document.createElement('div');
    buttons.className = 'actions';
    for (const act of CHOICES[code] || ['retry', 'copy', 'close']) {
      buttons.append(globalThis.FlashDocPanel.button(act, text(act === 'copy' && job.copyText ? 'copyNow' : act), ACTIONS[act], act === 'retry' || (act === 'copy' && Boolean(job.copyText))));
    }
    panel.append(line, hint, buttons);
    panel.addEventListener('keydown', (event) => { if (event.isTrusted && event.key === 'Escape') drop(); });
    const size = panel.getBoundingClientRect();
    if (!size.width || !size.height) { box.close(); return false; }
    current = { job, box, message: line, hint, buttons };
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
