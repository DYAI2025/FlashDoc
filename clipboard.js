/**
 * FlashDocClipboard: the one place that writes to the clipboard. Injected into
 * the page only when the user copies something.
 */
(function () {
  'use strict';
  if (globalThis.FlashDocClipboard) return;

  // Pages without https have no clipboard API. The text goes straight into the
  // copy event: in the document, scripts of the page could read it, and it may
  // come from a frame that this page has no access to.
  function writeByEvent(text) {
    let copied = false;
    const fill = (event) => {
      event.stopImmediatePropagation();
      event.preventDefault();
      event.clipboardData.setData('text/plain', text);
      copied = true;
    };
    addEventListener('copy', fill, true);
    try { copied = document.execCommand('copy') && copied; } catch { copied = false; }
    removeEventListener('copy', fill, true);
    return copied;
  }

  async function write(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch { return writeByEvent(text); }
  }

  globalThis.FlashDocClipboard = Object.freeze({ write });
})();
