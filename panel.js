/**
 * FlashDocPanel: the box FlashDoc shows inside a page, shared by the message
 * after a failed save and the selection preview. Injected on demand.
 */
(function () {
  'use strict';
  if (globalThis.FlashDocPanel) return;

  const STYLE = `
    :host { all: initial; position: fixed; inset: auto 20px 20px auto; margin: 0; padding: 0; border: 0; background: none; overflow: visible; z-index: 2147483647; }
    section { box-sizing: border-box; width: 340px; max-width: calc(100vw - 40px); padding: 16px; border: 1px solid #b42318; border-radius: 8px; background: #fff; color: #172b3a; font: 14px/1.45 system-ui, sans-serif; box-shadow: 0 8px 24px rgba(0,0,0,.24); }
    p { margin: 0 0 8px; } .message { font-weight: 600; } .hint { color: #475766; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    button { font: inherit; min-height: 32px; padding: 4px 12px; border: 1px solid #00725d; border-radius: 6px; background: #fff; color: #006b5b; cursor: pointer; }
    button.main { background: #006b5b; color: #fff; }
    button:focus-visible { outline: 3px solid #f5a524; outline-offset: 2px; }
    button:disabled { opacity: .55; cursor: default; }`;

  // Returns { host, root, panel, close }, or null where the page cannot show it.
  function open(id, css = '') {
    const before = document.activeElement;
    const host = document.createElement('div');
    host.id = id;
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE + css);
    root.adoptedStyleSheets = [sheet];
    const panel = document.createElement('section');
    // The direction of the texts, not that of Chrome (see i18n.js).
    panel.dir = chrome.i18n.getMessage('locale_code') === 'he' ? 'rtl' : 'ltr';
    root.append(panel);
    // Rules of the page, such as "div:empty", must not hide the box.
    for (const [name, value] of [['display', 'block'], ['visibility', 'visible'], ['opacity', '1']]) host.style.setProperty(name, value, 'important');

    let opened = true;
    // While a modal dialog of the page is open, only its content can be used. The
    // box goes inside and moves out again when the dialog is closed.
    const attach = () => {
      const dialog = [...document.querySelectorAll('dialog:modal')].findLast((other) => other !== host);
      (dialog || document.documentElement).append(host);
      // The top layer keeps the box above everything else.
      try { host.popover = 'manual'; host.showPopover(); } catch { /* older Chrome: z-index */ }
      dialog?.addEventListener('close', () => { if (opened) attach(); }, { once: true });
    };
    attach();
    // Back to where the user was before going into the box.
    const returnFocus = () => { if (document.activeElement === host && before?.isConnected) before.focus({ preventScroll: true }); };
    const close = () => { if (!opened) return; opened = false; returnFocus(); host.remove(); };
    return { host, root, panel, returnFocus, close };
  }

  // Only the user may act here, not a script of the page.
  function button(act, label, run, main = false) {
    const element = document.createElement('button');
    element.type = 'button';
    element.dataset.act = act;
    element.textContent = label;
    element.classList.toggle('main', main);
    element.addEventListener('click', (event) => { if (event.isTrusted) run(); });
    return element;
  }

  globalThis.FlashDocPanel = Object.freeze({ open, button });
})();
