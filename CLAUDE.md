# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

FlashDoc is a Chrome Extension (Manifest V3) that converts selected text into downloadable files. It supports multiple formats including PDF, DOCX, Markdown, JSON, and various code formats with smart content-type detection.

## Architecture

One direction, no way back: **capture → model → renderer → output**.

- **`selection-payload.js`** – captures the selection in the page. Transport is exactly `{text, html, sourceUrl, frameId}`. Never widen a selection.
- **`export/document-model.js`** (`FlashDocDocument`) – model v1, ordered blocks. Contract: `export/document.schema.json`.
- **`export/render-markdown.js`, `render-text.js`, `render-pdf.js`, `render-html.js`, `render-ai-context.js`, `json.js`** – one renderer per format. They know neither Chrome nor the UI.
- **`export/source.js`** (`FlashDocSource`), **`file-name.js`** (`FlashDocNames`) – source line and file name. The options preview and the download use the same function.
- **`service-worker.js`** (`FlashDoc`) – menus, `createBlob`, downloads, save states, retry, settings, privacy mode. No DOM, no `URL.createObjectURL` there: **`offscreen.js`** holds the file as a blob (`prepareDownloadUrl`) and is closed when nothing is being saved. Never use a `data:` address for a download, Chrome keeps it in its history. DOCX, TXT and labels still use the older `HtmlTokenizer` → `BlockBuilder` pipeline in this file.
- **`clipboard.js`** (`FlashDocClipboard`) – the only place that writes to the clipboard, injected on demand. `copy-md`, `copy-txt`, `copy-code`, `copy-source` and `copy-ai` go through `handleCopy`, never through a download.
- **`content.js`** (`FlashDocContent`) – buttons in the page. **`panel.js`** (`FlashDocPanel`) – the box used by **`failure-panel.js`**, **`expand-selection.js`** and **`ai-context.js`**, all injected on demand. `ai-context.js` only collects note and surroundings; the worker makes the text for count, copy and file (`runAiContext`). Expanding changes the page's selection only after the user accepts the preview.
- **`options.*`, `popup.*`, `sync-manager.js`** – settings, popup, sync and backup. A new setting also belongs in `SYNCED_KEYS`.
- **`i18n.js`, `_locales/`** – every visible text, all seven languages complete.
- **`detection-utils.js`** – format detection for worker and page.

Classic scripts, no build step, no dependencies in the ZIP except `lib/`.

`html` is marked source text unchanged, `html-document` the reading page. `json` is checked data, `json-document` the model.

`handleSave` never rejects. It returns `{success, state, message, error, code, reported, result}`; success only after Chrome has finished the file.

## Commands

```bash
node scripts/validate-extension.cjs          # package contents, texts, syntax
bash scripts/build-zip.sh                    # builds FlashDoc-v<version>.zip
bash scripts/install-test-deps.sh <dir>      # test readers, never shipped
FLASHDOC_TEST_DEPS=<dir>/node_modules node scripts/accept.mjs FlashDoc-v3.3.zip <new-report-dir>
```

`accept.mjs` is the full check: every suite, against the unpacked ZIP. A new suite must be listed there, otherwise it stops. A single suite takes the unpacked ZIP folder as its argument, for example `node scripts/pdf-contract-test.cjs <dir>`.

To try it by hand: `chrome://extensions`, Developer mode, "Load unpacked", this directory.

## Key Patterns

### Message Passing
```javascript
chrome.runtime.sendMessage({
  action: 'saveContent',
  selection,            // {text, html, sourceUrl, frameId}
  type: 'auto',         // or a format
  prefix: 'Research',   // optional, from a prefix shortcut
  source: true          // optional, asks for the source line
});
```

### Format Detection Priority
Detection order in `detection-utils.js:detectContentType()`:
1. URL → YAML → JSON → HTML → XML → TypeScript → JavaScript → Python → SQL → Shell → CSV → Markdown → CSS → txt

### HTML Detection Guards
TypeScript/JavaScript detection explicitly checks `hasHTMLStructure()` first to avoid misclassifying markup as code.

## Chrome APIs Used

- `chrome.downloads` - File saving
- `chrome.contextMenus` - Right-click menu
- `chrome.storage.sync/local` - Settings and stats
- `chrome.scripting` - Script injection on install/reload
- `chrome.commands` - Keyboard shortcuts
- `chrome.notifications` - Save confirmations
- `chrome.runtime.onMessage` - IPC between scripts

## Extension Settings (chrome.storage.sync)

Key settings: `folderPath`, `namingPattern`, `sourcePolicy` ('never'|'explicit'|'always'), `sourceInCode`, `organizeByType`, `showFloatingButton`, `showCornerBall`, `contextMenuFormats`, `favoriteAction` (first menu entry), `categoryShortcuts`, `privacyMode` ('off'|'on'|'smart'), `privacyPatterns` (URL glob array)


## Export Quality Implementation (2026-12-31)

For the export-quality work, read the [implementation order and acceptance criteria](docs/plans/2026-12-31-flashdoc-export-quality/FlashDoc-Claude-Code.md). The state of each iteration is in the [evidence log](docs/plans/2026-12-31-flashdoc-export-quality/evidence/PROTOKOLL.md). The [handoff index](docs/plans/2026-12-31-flashdoc-export-quality/README.md) contains the before/after PDF, selection fixture and four example outputs. Example outputs are design references, not runtime test evidence.
