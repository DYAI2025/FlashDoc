# Umsetzungsprotokoll Exportqualität

Evidenzklassen: `unit-only`, `integration` (produktiver Worker in Node, chrome.* gestubbt), `real-boundary-smoke` (entpacktes ZIP in echtem Chromium), `user-confirmed`. Ein Node-Lauf ist kein Browsernachweis.

## I00 · Baseline und rote Regression

Tickets: [FLAS-11](https://dyai2026.atlassian.net/browse/FLAS-11), [FLAS-26](https://dyai2026.atlassian.net/browse/FLAS-26), [FLAS-1](https://dyai2026.atlassian.net/browse/FLAS-1)

| Angabe | Wert |
|---|---|
| Revision | `03f171e8c5ae9be396860a27e01e6963882e6c93` (Code identisch mit `33bbc50`, nur Dokumentation ergänzt) |
| Manifest | V3, Version 3.2 |
| ZIP-Baseline | 27 Dateien, SHA-256 `8cf295539a00092a791764ba97c244be1778ef2f59115688b1f246927ab4c1d7` |
| Umgebung | Node v22.24.0, Playwright 1.63.0, Chromium 1243 |

| Prüfung | Exit | Ergebnis | Klasse |
|---|---|---|---|
| `node scripts/validate-extension.cjs` | 0 | gültig, 27 Dateien. Vorhandene Locale-Lücken: es 100, fr 107, he 29, ja 107, zh_CN 107 | unit-only |
| `node scripts/detection-check.js` | 0 | grün | unit-only |
| `node scripts/flas-6-contract-test.cjs` | 0 | grün | unit-only |
| `node scripts/v3-features-test.cjs` | 0 | 72/72, überwiegend Quelltextmuster | unit-only |
| `node scripts/format-quality-test.cjs` | 0 | 140/140, prüft Bausteine, nicht die Datei | unit-only |
| `bash scripts/build-zip.sh` | 0 | siehe oben | integration |
| `e2e-smoke.mjs`, `flas-6-e2e.mjs` am entpackten ZIP | 0 | grün, Kontextmenü über Handleraufruf, kein nativer Rechtsklick | real-boundary-smoke |
| `node scripts/export-contract-test.cjs` | 0 | 9 grün, 9 reproduzierte Fehler, 0 unerwartet | integration |

**FLAS-26 ist am unveränderten Code reproduziert.** Ist-Ausgaben: [`I00-baseline/case-A.md`](I00-baseline/case-A.md), [`I00-baseline/case-A.pdf.txt`](I00-baseline/case-A.pdf.txt).

| Roter Fall | Ist | Soll | Behebung |
|---|---|---|---|
| A/md Tabelle | 9 Absätze | GFM-Tabelle 3 Spalten, 2 Datenzeilen | I04 |
| A/md Link | nur Linktext | `https://example.org/leitfaden` | I04 |
| A/md Liste | Start 1 | Start 3 | I04 |
| A/md Zitat | Absatz | Blockzitat | I04 |
| A/md Code | Inline-Code | eigener Codeblock | I04 |
| A/pdf Tabelle | 9 Absätze | zusammenhängende Zeilen | I05 |
| A/pdf Link | keine Annotation | klickbare Annotation | I05 |
| A/pdf Liste | 1., 2. | 3., 4. | I05 |
| B/md ohne HTML | `# iPhone 15` | `iPhone 15` | I03 |

Die roten Fälle tragen im Test eine Iterationsmarke. Sie halten den Hauptlauf nicht rot, der Lauf scheitert aber, sobald ein Fall grün wird und die Marke stehen bleibt.

Abnahme I00: **PASS**. Rückweg: neue Dateien unter `scripts/` und dieses Protokoll entfernen.
