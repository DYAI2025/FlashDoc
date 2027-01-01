# Chrome Web Store listing for FlashDoc 3.3

Replaces the old `store-assets/STORE_LISTING_COPY.md` completely. Everything inside a code block is plain text, ready to paste. The dashboard steps are in `DASHBOARD_ANTWORTEN.md`.

Written on 1 January 2027 against the code of 3.3 (version 3.3). Limits that are stated in the text are real limits of the code. Please do not shorten them away.

## Rules read before writing

All pages opened on 1 January 2027. In brackets: the date Google shows on the page.

- https://developer.chrome.com/docs/webstore/best-listing (2024-08-02)
- https://developer.chrome.com/docs/webstore/cws-dashboard-listing (2020-12-07)
- https://developer.chrome.com/docs/webstore/cws-dashboard-privacy (2020-06-12)
- https://developer.chrome.com/docs/webstore/program-policies/policies (2025-05-22): keyword spam, single purpose, user data, minimum permissions, limited use
- https://developer.chrome.com/docs/webstore/program-policies/listing-requirements (2024-07-10)
- https://developer.chrome.com/docs/webstore/program-policies/limited-use (2022-11-01)
- https://developer.chrome.com/blog/cws-policy-updates-2026 (2026-07-01, in force since 2026-08-01)

What follows from them for this text: summary of 132 characters at most; no superlatives, no comparison with other extensions, no keyword lists, no quotes from users; limits and data handling stated openly; the same features in every language.

The first submission on 1 January 2027 was rejected within seconds ("Yellow Argon", redundant keywords): one bullet listed eleven file types. The list is gone. Do not put lists of formats, languages or scripts back into the description.

## Name

```
FlashDoc - Instant Document Creator
```

Unchanged. The name comes from `manifest.json`.

## Summary

This is the `description` in `manifest.json`. It cannot be edited in the dashboard, so it has to be in the package before the upload.

```
Save selected web text as a finished file: PDF and Markdown keep tables, links, lists and code. No account, no upload.
```

German version, only if the manifest is changed to `"description": "__MSG_extensionDescription__"` and the text goes into `_locales/de/messages.json`:

```
Markierten Webtext als fertige Datei sichern: PDF und Markdown behalten Tabellen, Links, Listen und Code. Ohne Konto und Upload.
```

## Category

Keep the current one: **Tools**. It is where the live listing stands today, and it fits.

## Detailed description, English

```
Mark text on a web page, choose a format, and you have a finished file: a PDF to hand on or Markdown to keep working with. Paste the same text into a plain text field and its tables lose their grid and its links their addresses; these files keep both.

HOW IT WORKS
1. Mark the text you need.
2. Use the button beside it, the right-click menu or a keyboard shortcut.
3. The file is in the "FlashDocs" folder in your Downloads, sorted by format. FlashDoc says "saved" only after Chrome has finished writing it.

WHAT YOU GET
- PDF, Markdown and HTML documents with headings, tables, links, list numbers, quotes and code blocks. The PDF is A4, its text can be selected and its links can be clicked.
- Word documents with headings, bold and italic text and lists.
- Plain text, JSON documents and small labels (89 × 28 mm, up to four lines).
- Code and data exactly as marked, saved with the matching file ending. Only JSON is checked and indented; if it is invalid, you are told where. A marked table is not converted into a spreadsheet file.
- Copy instead of save: as Markdown, as plain text or as a code block.

CONTEXT FOR AI TOOLS
Copy the marked text, clearly quoted from the page. Or add a note and the text around it; FlashDoc shows which part of the page is added before you copy. FlashDoc calls no AI service; you decide where to paste.

MADE FOR REPEATED WORK
- Put your favourite format first in the menu.
- Marked too little? Expand the selection to the paragraph, list, table or section, with a preview.
- Set the folder and the file name pattern, or create shortcuts whose file names start with a word of your choice.
- Add a source line with title, address and time to documents. It is off until you switch it on.

PRIVATE
- No account, no upload, no analytics. Your files are made on your computer.
- When you mark text, FlashDoc reads it in the page to suggest a format and show the button. It does not store it or send it anywhere. In privacy mode "always on", FlashDoc stays out of your pages until you activate it.
- Chrome says that FlashDoc can read and change data on all websites. It needs this access to show the button beside your text and to read the part you marked.
- Your settings are kept in Chrome's sync storage. If you use Chrome sync, Google carries them to your other devices. A count of your saved files stays on this computer.

GOOD TO KNOW
- In Word and plain text files, each table cell becomes a line of its own and link addresses are lost. Plain text files also lose list numbers and bullets, and in Word a second numbered list may continue the numbers of the first. PDF, Markdown, HTML and JSON documents keep all of this.
- Images are not placed in the file. If an image has a description, PDF, Markdown and HTML documents keep the description and a link to the image.
- The PDF prints very wide tables as lists of column and value. It cannot show every script: Arabic, Korean and many Chinese characters are among those missing. FlashDoc marks the gaps and tells you.
- Chrome does not let extensions run on some pages, such as its settings and the Web Store.

NEW IN 3.3
- The structure of the page now survives in PDF and Markdown.
- You can copy without making a file, prepare context for AI tools and expand a selection that was too small.
- If a save fails, a message in the page offers another way to keep your text.
- Chrome's download list no longer contains the content of your files. Entries from older versions stay until you clear the list.
- The menu and settings are available in seven languages.
- Needs Chrome 109 or newer.
```

## Ausführliche Beschreibung, Deutsch

```
Text auf einer Webseite markieren, Format wählen, fertig ist die Datei: ein PDF zum Weitergeben oder Markdown zum Weiterarbeiten. Fügst du denselben Text in ein einfaches Textfeld ein, verlieren Tabellen ihre Form und Links ihre Adresse; diese Dateien behalten beides.

SO GEHT ES
1. Markiere, was du brauchst.
2. Nimm den Button daneben, das Rechtsklick-Menü oder ein Tastenkürzel.
3. Die Datei liegt im Ordner „FlashDocs“ in deinen Downloads, nach Format sortiert. „Gespeichert“ meldet FlashDoc erst, wenn Chrome sie fertig geschrieben hat.

WAS DU BEKOMMST
- PDF, Markdown und HTML-Dokumente mit Überschriften, Tabellen, Links, Listennummern, Zitaten und Codeblöcken. Das PDF hat A4-Format, der Text lässt sich markieren, die Links lassen sich anklicken.
- Word-Dokumente mit Überschriften, fetter und kursiver Schrift und Listen.
- Reinen Text, JSON-Dokumente und kleine Etiketten (89 × 28 mm, höchstens vier Zeilen).
- Code und Daten genau wie markiert, mit der passenden Dateiendung. Nur JSON wird geprüft und eingerückt. Stimmt etwas nicht, erfährst du die Stelle. Eine markierte Tabelle wird nicht in eine Tabellendatei umgewandelt.
- Kopieren statt speichern: als Markdown, als reinen Text oder als Codeblock.

KONTEXT FÜR KI-WERKZEUGE
Kopiere den markierten Text, klar als Zitat von der Webseite gekennzeichnet. Oder ergänze eine Notiz und den Text drumherum. FlashDoc zeigt dir vorher, welcher Teil der Seite dazukommt. FlashDoc ruft keinen KI-Dienst auf. Wo du den Text einfügst, entscheidest du.

FÜR ALLES, WAS DU ÖFTER MACHST
- Dein Lieblingsformat steht im Menü ganz oben.
- Zu wenig markiert? Erweitere die Auswahl auf Absatz, Liste, Tabelle oder Abschnitt, mit Vorschau.
- Ordner und Namensmuster legst du selbst fest. Mit Shortcuts beginnt der Dateiname mit einem Wort deiner Wahl.
- Auf Wunsch steht die Quelle mit Titel, Adresse und Zeitpunkt im Dokument. Das ist aus, bis du es einschaltest.

PRIVAT
- Kein Konto, kein Upload, keine Analyse-Dienste. Deine Dateien entstehen auf deinem Rechner.
- Sobald du Text markierst, liest FlashDoc ihn in der Seite, um ein Format vorzuschlagen und den Button zu zeigen. Er wird dabei weder gespeichert noch verschickt. Im Datenschutzmodus „immer an“ läuft FlashDoc auf keiner Seite, bis du es aktivierst.
- Chrome meldet, dass FlashDoc Daten auf allen Websites lesen und ändern kann. Diesen Zugriff braucht FlashDoc, um den Button neben deinem Text zu zeigen und die markierte Stelle zu lesen.
- Deine Einstellungen liegen im Sync-Speicher von Chrome. Nutzt du die Chrome-Synchronisierung, überträgt Google sie auf deine anderen Geräte. Ein Zähler deiner gespeicherten Dateien bleibt auf diesem Rechner.

GUT ZU WISSEN
- In Word- und reinen Textdateien wird jede Tabellenzelle zu einer eigenen Zeile, und Linkadressen gehen verloren. In reinen Textdateien fehlen auch Listennummern und Aufzählungszeichen, in Word kann eine zweite nummerierte Liste die Zählung der ersten fortsetzen. PDF, Markdown, HTML- und JSON-Dokumente behalten das alles.
- Bilder kommen nicht in die Datei. Hat ein Bild eine Beschreibung, behalten PDF, Markdown und HTML-Dokumente die Beschreibung und einen Link zum Bild.
- Im PDF erscheinen sehr breite Tabellen als Liste aus Spalte und Wert. Nicht jede Schrift ist dabei: Es fehlen unter anderem Arabisch, Koreanisch und viele chinesische Zeichen. FlashDoc markiert die Lücken und sagt dir Bescheid.
- Auf manchen Seiten lässt Chrome keine Erweiterungen zu, etwa in den Einstellungen und im Web Store.

NEU IN 3.3
- Der Aufbau der Seite bleibt jetzt in PDF und Markdown erhalten.
- Du kannst kopieren, ohne eine Datei anzulegen, Kontext für KI-Werkzeuge zusammenstellen und eine zu kleine Auswahl erweitern.
- Klappt das Speichern nicht, bietet dir eine Meldung in der Seite einen anderen Weg für deinen Text an.
- Die Downloadliste von Chrome enthält nicht mehr den Inhalt deiner Dateien. Einträge älterer Versionen bleiben, bis du die Liste löschst.
- Menü und Einstellungen gibt es in sieben Sprachen.
- Ab Chrome 109.
```

## What's new in 3.3, short form

The store has no field of its own for this. The long form is the last part of the description above. This short form is for the website, a release or a post.

English:

```
FlashDoc 3.3: tables, links, list numbers, quotes and code blocks now survive in PDF and Markdown. You can copy without making a file, prepare context for AI tools and expand a selection that was too small. The content of your files no longer ends up in Chrome's download list. Needs Chrome 109 or newer.
```

Deutsch:

```
FlashDoc 3.3: Tabellen, Links, Listennummern, Zitate und Codeblöcke bleiben jetzt in PDF und Markdown erhalten. Du kannst kopieren, ohne eine Datei anzulegen, Kontext für KI-Werkzeuge zusammenstellen und eine zu kleine Auswahl erweitern. Der Inhalt deiner Dateien landet nicht mehr in der Downloadliste von Chrome. Ab Chrome 109.
```

## Five screenshots

The files are in `images/`, 1280 × 800 pixels. Texts for the alt fields:

English:

```
1. "Mark it. Click. Keep it." A marked passage on a web page with the FlashDoc button beside it, and the finished PDF with the same headings, table and list.
2. "Tables stay tables." The same table twice: pasted as plain text it has lost its grid, in the FlashDoc PDF it keeps its rows and columns.
3. "One right-click. Your format." The FlashDoc menu with Markdown, copy as Markdown and PDF, and all other formats under "More formats".
4. "Hand your AI tool the whole picture." The FlashDoc window for AI context with an optional note, the choice of text around the selection and a copy button, and beside it the text it makes.
5. "Your text stays in your orbit." A planet circled by file icons for PDF, Markdown, Word, HTML and JSON, with the words "No account", "No upload", "No tracking".
```

Deutsch:

```
1. „Mark it. Click. Keep it.“ Eine markierte Stelle auf einer Webseite mit dem FlashDoc-Button daneben und das fertige PDF mit denselben Überschriften, derselben Tabelle und Liste.
2. „Tables stay tables.“ Dieselbe Tabelle zweimal: Als reiner Text eingefügt hat sie ihre Form verloren, im PDF von FlashDoc behält sie ihre Zeilen und Spalten.
3. „One right-click. Your format.“ Das FlashDoc-Menü mit Markdown, als Markdown kopieren und PDF, alle anderen Formate unter „Weitere Formate“.
4. „Hand your AI tool the whole picture.“ Das FlashDoc-Fenster für KI-Kontext mit einer freiwilligen Notiz, der Wahl der Umgebung und einem Button zum Kopieren, daneben der fertige Text.
5. „Your text stays in your orbit.“ Ein Planet, um den Dateisymbole für PDF, Markdown, Word, HTML und JSON kreisen, dazu die Worte „No account“, „No upload“, „No tracking“.
```

## YouTube, 45 second demo

### English

Title:

```
FlashDoc: save marked web text as a PDF that keeps its tables
```

Description:

```
Mark text on a web page, choose a format, done. In 45 seconds you see how FlashDoc turns a selection into a finished PDF, why a table stays a table, and how to copy a passage as context for an AI tool.

FlashDoc is a Chrome extension. Your files are made on your computer: no account, no upload.

Good to know: PDF, Markdown and HTML documents keep tables and links. Word and plain text files do not yet. Images are not placed in the file.

Get FlashDoc in the Chrome Web Store:
https://chromewebstore.google.com/detail/flashdoc-instant-document/ddligppfpmmdkbpjfhddmajhcmoddoam

Privacy policy:
https://dyai2025.github.io/FlashDoc/privacy/
```

Tags:

```
FlashDoc, Chrome extension, save web text, web page to PDF, copy as Markdown, save selection, AI context
```

### Deutsch

Titel:

```
FlashDoc: markierten Webtext als PDF sichern, Tabellen bleiben erhalten
```

Beschreibung:

```
Text auf einer Webseite markieren, Format wählen, fertig. In 45 Sekunden siehst du, wie FlashDoc aus einer Markierung ein fertiges PDF macht, warum eine Tabelle eine Tabelle bleibt und wie du eine Stelle als Kontext für ein KI-Werkzeug kopierst.

FlashDoc ist eine Erweiterung für Chrome. Deine Dateien entstehen auf deinem Rechner: kein Konto, kein Upload.

Gut zu wissen: PDF, Markdown und HTML-Dokumente behalten Tabellen und Links. Word- und reine Textdateien noch nicht. Bilder kommen nicht in die Datei.

FlashDoc im Chrome Web Store:
https://chromewebstore.google.com/detail/flashdoc-instant-document/ddligppfpmmdkbpjfhddmajhcmoddoam

Datenschutzerklärung:
https://dyai2025.github.io/FlashDoc/privacy/
```

Tags:

```
FlashDoc, Chrome-Erweiterung, Webtext speichern, Webseite als PDF, als Markdown kopieren, Auswahl speichern, KI-Kontext
```

## Where each claim is proven

`PROTOKOLL.md` is `docs/plans/2026-12-31-flashdoc-export-quality/evidence/PROTOKOLL.md`.

| Claim | Proof |
|---|---|
| PDF and Markdown keep headings, tables, links, list numbers, quotes, code | `export/render-pdf.js`, `export/render-markdown.js`; contract tests in `PROTOKOLL.md`; own run of `createBlob` |
| HTML document keeps them too | `export/render-html.js`; own run |
| Word loses table structure, link addresses and the list start number | own run: no `<w:tbl>` and no hyperlink in the file; `HtmlTokenizer` and `BlockBuilder` in `service-worker.js` |
| Plain text file loses table structure and link addresses | own run of `createBlob(…, 'txt')` |
| JSON is checked, error with its place | `export/json.js`, `service-worker.js` |
| "Saved" only after Chrome has finished | `chrome.downloads.onChanged` in `service-worker.js` |
| AI context: preview, no service called | `ai-context.js`, `export/render-ai-context.js`, `scripts/ai-context-e2e.mjs` |
| Marked text is read when it is marked | `content.js`, listeners for `selectionchange` and `mouseup` |
| Privacy mode "always on" keeps FlashDoc out until activation | `service-worker.js` (registration of the content script), `PROTOKOLL.md` |
| No account, upload or analytics | no network address in the own code; requests recorded in `scripts/privacy-e2e.mjs` and `scripts/ai-context-e2e.mjs` |
| Settings in sync storage | `SYNCED_KEYS` in `sync-manager.js` |
| Download list without content | `prepareDownloadUrl` in `service-worker.js`, `offscreen.js`, `scripts/privacy-e2e.mjs` |
| Missing characters in the PDF are marked and reported | `export/render-pdf.js`, `missingCharacters` |
| Very wide tables become lists in the PDF | `export/render-pdf.js`, `PROTOKOLL.md` |
| Seven languages | `_locales/`; five of them are machine translated and not checked by native speakers |
