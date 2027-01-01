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

## I01 · Auswahl und genau eine Aktion

Tickets: [FLAS-6](https://dyai2026.atlassian.net/browse/FLAS-6), [FLAS-7](https://dyai2026.atlassian.net/browse/FLAS-7). ZIP-SHA-256 des letzten Laufs `9fbdc01670f501a57b1eccdaa935fb7c3c5885507107003bc2257a421af3a860`.

**Bereits korrekt, nur belegt:** fünf Wege, je eine Datei, identischer Inhalt für A und B. Ein `popup.js`-Verweis, Guard gegen Mehrfachinjektion.

**Vorher rot, jetzt grün** (`selection-e2e.mjs`, vorher am Baseline-ZIP ausgeführt):

| Befund an 33bbc50 | Korrektur |
|---|---|
| Tastatur und Popup nahmen eine alte Markierung im Hauptframe, obwohl der Unterframe aktiv war, und wichen bei leerer Auswahl auf Nachbarframes aus | Nur der aktive Frame zählt, bei Mehrdeutigkeit keine Ausgabe |
| Unsichtbarer und nicht auswählbarer Text gelangte ins HTML | Erfassung folgt der sichtbaren Markierung |
| Markierung innerhalb von `<pre>` verlor Codeumgebung und Leerzeilen | Codeumgebung bleibt |
| Teilmarkierte Liste ab 6 verlor Liste und Nummer | Startnummer der ersten markierten Position |
| Relative Links blieben relativ | Auflösung gegen die Seitenbasis, ohne Netzzugriff |
| Dreifachklick auf eine Zelle brachte eine leere Nachbarzelle mit | Randelemente ohne Text entfallen |
| Leere Auswahl speicherte Titel und URL bzw. den ganzen Seitenquelltext | Nichts wird gespeichert |
| Erneute Aktivierung auf aktiver Seite entfernte den schwebenden Button | Start nur, wenn die Seite blockiert war |
| Nach geschlossenem Nachrichtenkanal wurde der Speicherauftrag erneut gesendet | Keine Wiederholung nach möglicher Zustellung |

Drei Erfassungen (Content Script, Popup, Worker) sind durch eine in `selection-payload.js` ersetzt. Transportvertrag unverändert.

**Verhaltensänderung:** Popup „Code“ ohne Markierung speichert keinen Seitenquelltext mehr.

| Prüfung am ZIP | Exit | Ergebnis | Klasse |
|---|---|---|---|
| `selection-e2e.mjs` | 0 | 49/49 | real-boundary-smoke |
| `native-menu-e2e.mjs` | 0 | 4/4, echter Rechtsklick mit Betriebssystem-Tasten unter Xvfb | real-boundary-smoke |
| `e2e-smoke.mjs`, `flas-6-e2e.mjs` | 0 | grün | real-boundary-smoke |
| Node-Suiten | 0 | grün | unit-only |

Abnahme I01: PASS für Auswahl, Frames, leere Auswahl, Mehrfachaktivierung und nativen Rechtsklick. Worker-Neustart wird in I02 mitgeprüft. Rückweg: Commit zurücknehmen.

## I02 · Inhalte vor unbeabsichtigter Weitergabe schützen

Ticket: [FLAS-10](https://dyai2026.atlassian.net/browse/FLAS-10). Prüfung `privacy-e2e.mjs` mit eindeutigen Markern, vorher rot (5 von 11 Prüfungen, danach Abbruch), jetzt 16/16 am ZIP.

| Befund | Korrektur |
|---|---|
| `stats.lastAction.contentPreview` (100 Zeichen) und `stats.lastFile` in `storage.local` | entfernt, beim nächsten Start aus Altprofilen gelöscht, Zähler bleiben |
| Dateipfad, DOCX-Tokens, Kürzel und Presets in der Konsole | entfernt, Fehler nur noch mit Fehlertyp |
| Letzter Dateiname im Tooltip auf jeder besuchten Seite lesbar | entfernt |
| Berechtigung `tabs` | entfernt, alle Browserläufe bleiben grün |
| Ereignis-Listener erst nach asynchronem Start registriert | synchron registriert. Absicherung nach MV3-Regel, ein verlorenes Ereignis wurde nicht beobachtet |

**Gelöst am 01.01.2027, siehe Abschnitt „Nachtrag zu I02“.** Chrome speichert die Downloadadresse dauerhaft in `Default/History`. Sie war eine `data:`-URL mit dem **gesamten Exportinhalt**, schon an 33bbc50.

| Berechtigung | Wofür |
|---|---|
| `contextMenus` | Rechtsklickmenü |
| `downloads` | Datei speichern, Abschluss beobachten |
| `storage` | Einstellungen, Zähler |
| `notifications` | Rückmeldung außerhalb der Seite |
| `scripting` | Auswahl lesen, Oberfläche registrieren |
| `offscreen` | Versteckte Seite hält die Datei, bis Chrome sie gespeichert hat (seit 3.3) |
| `<all_urls>` | Schwebender Button auf Seiten im Modus „aus“. Optionaler Hostzugriff würde das heutige Standardverhalten ändern und bleibt offen |

Inkognito: Standardverhalten von Chrome, nur nach Freigabe durch den Nutzer. Zähler werden dann mit dem normalen Profil geteilt, Inhalte nicht.

Abnahme I02: Console, Storage, Sync, Netzwerk, Wiederholen, gesperrte Seite, Migration, Neustart PASS. Downloadliste PASS seit 3.3 (Nachtrag). Rückweg: keine entfernten Vorschauen wiederherstellen.

## CI-Blocker (OBSERVED, 2026-12-31)

GitHub Actions startet auf diesem Repository keinen Job: „The job was not started because your account is locked due to a billing issue.“ Betroffen sind `03f171e` auf `main` und alle Commits dieses Branches, jeweils mit 0 ausgeführten Schritten. Es gibt also **kein** CI-Ergebnis, weder grün noch rot. Behebung nur durch den Kontoinhaber. Bis dahin gelten ausschließlich lokale Läufe am gebauten und entpackten ZIP.

## I03 · Dokumentmodell v1

Tickets: [FLAS-27](https://dyai2026.atlassian.net/browse/FLAS-27), [FLAS-12](https://dyai2026.atlassian.net/browse/FLAS-12). ZIP-SHA-256 `35aeca6c8b566c76532d4a42a562d303372a9405e48428faaf921c4cee579efe`.

- Neues Modul `export/document-model.js`: eine reine Umwandlung `{text, html, sourceUrl}` → `{schemaVersion: 1, blocks}`. Keine DOM-, Chrome- oder Netzabhängigkeit. Renderer lesen nur das Modell. Abhängigkeitsrichtung: Erfassung → Modell → Renderer → Ausgabe.
- Unsichere Fälle: Enthält das HTML nicht jedes markierte Zeichen in Reihenfolge, gewinnt der reine Text. Weniger Struktur, kein Verlust, keine erfundene Überschrift.
- Nummernsprünge und absteigende Listen werden als getrennte Listenblöcke mit eigenem Start geführt. Verbundene Zellen werden als `complex` markiert.
- Unsichere Linkziele (`javascript:`, `data:`, ohne Basis relative) entfallen, der Linktext bleibt.

**Dabei gefundene Lücken der Erfassung**, zuerst rot im Browser (3 Fälle), jetzt grün: Fett und Kursiv per CSS (**Regression aus I01**), aneinanderklebende Block-Spans, fehlender Text aus Schaltflächen und SVG, exportierter Inhalt eingeklappter Bereiche.

| Prüfung am ZIP | Exit | Ergebnis | Klasse |
|---|---|---|---|
| `document-model-test.cjs` | 0 | 29/29 | unit-only |
| `selection-e2e.mjs` | 0 | 52/52 | real-boundary-smoke |
| `export-contract-test.cjs` | 0 | 9 grün, 9 bekannt rot (I04, I05) | integration |
| übrige Suiten | 0 | grün, TXT/DOCX/Code/Label unverändert | gemischt |

Abnahme I03: PASS für Modell und Fallback. Der erste Verbraucher folgt in I04.

## I04 · Markdown

Ticket: [FLAS-28](https://dyai2026.atlassian.net/browse/FLAS-28), [FLAS-26](https://dyai2026.atlassian.net/browse/FLAS-26).

- Ein zuständiger Renderer: `export/render-markdown.js`, liest nur das Modell. `HtmlToMarkdown`, `MarkdownRenderer` und das aufruferlose `createMdBlob` sind entfernt.
- Verbundene Zellen: GFM-Raster, jeder Wert einmal an seinem Platz, darunter ein benannter Hinweis (alle sieben Sprachen).
- Vorhandenes Markdown (Textfeld, `<pre>`, zeilenweise dargestellt) bleibt unverändert. Sonst werden Sonderzeichen maskiert.
- **Bewusst geänderte Alttests:** Zwei Erwartungen in `format-quality-test.cjs` verlangten erfundene Überschriften aus reinem Text. Das widerspricht FLAS-27/28 und prüft jetzt das Gegenteil. Die übrigen Fälle laufen unverändert gegen das produktive Modul.

Vorher rot: 33 von 41 Vertragsfällen und die sechs Fälle A/B aus I00. Der Zufallstest fand beim Bau vier weitere Fehler (Liste ab N direkt nach Text, `\|` in Tabellencode, einzelne Tilde, doppelter Umbruch), alle behoben.

| Prüfung am ZIP | Exit | Ergebnis | Klasse |
|---|---|---|---|
| `markdown-contract-test.cjs` (mdast + GFM) | 0 | 41/41 | integration |
| `markdown-roundtrip-contract-test.cjs`, fester Startwert | 0 | 1500/1500, einmalig 25000/25000 | integration |
| `selection-e2e.mjs`: fünf Wege, identische Datei für A und B | 0 | 52/52 | real-boundary-smoke |
| Zielansicht: gerendertes GFM in Chromium, Sichtprüfung A und D | – | Tabelle, Link, Start 3, Aufgabenstatus sichtbar | integration |

Abnahme I04: PASS. Offen: Ansicht in Obsidian oder auf github.com nicht geprüft. TXT und DOCX nutzen weiter den bisherigen Weg.

## I05 · PDF

Tickets: [FLAS-29](https://dyai2026.atlassian.net/browse/FLAS-29), [FLAS-26](https://dyai2026.atlassian.net/browse/FLAS-26). ZIP-SHA-256 `ee1c378a56f4d9302dbb8aa80e1fdcd09a304174878f1eabbbdffd14f602a0d8`.

- Neuer Renderer `export/render-pdf.js` auf dem Dokumentmodell. Alter PDF-Weg samt `sanitizeTextForPdf` (ASCII-Ersetzung), `PdfRenderer` und `PdfListContext` ist entfernt.
- Umbruch: Tabellenkopf auf jeder Seite, Zeilen bleiben zusammen, überhohe Zeilen laufen mit Markierung weiter, Überschriften nie allein am Seitenende, Seitenzahlen ab zwei Seiten. Umgebrochener Code trägt einen gezeichneten Haken am Rand, der beim Kopieren nicht mitkommt.
- Zu breite Tabellen erscheinen je Zeile als Liste „Spalte, Wert“.

**Zeichenabdeckung (geprüft):** Latein mit Umlauten, Griechisch, Kyrillisch, €, Pfeile, Häkchen, Mathematik, Rahmenzeichen, Hebräisch (von rechts nach links), Japanisch (5.560 von 6.879 JIS-Zeichen allein in der japanischen Schrift, Rest teilweise über andere), Emoji einfarbig.
**Nicht abgedeckt:** Arabisch, indische Schriften, Thai, Koreanisch und ein großer Teil des vereinfachten Chinesisch (2.849 von 6.763 GB2312-Zeichen vorhanden). Diese Zeichen stehen als `[U+XXXX]` im Text, oben im PDF steht ein Hinweis mit Verweis auf Markdown. Zusammengesetzte Emoji erscheinen als Einzelzeichen, Hauttöne entfallen.

| Schrift (lokal, `lib/fonts/`) | Lizenz | Bytes |
|---|---|---|
| Noto Sans (4 Schnitte), Noto Sans Mono (2) | OFL 1.1 | 1.553.380 |
| DejaVu Sans, Symbole und Hebräisch | Bitstream Vera | 234.848 |
| M PLUS 1p, Japanisch | OFL 1.1 | 1.306.848 |
| Noto Emoji | OFL 1.1 | 778.580 |

Lizenztexte in `lib/fonts/LICENSES.txt`, nachbaubar mit `scripts/build-fonts.py`. Paketgröße jetzt 2,75 MB, davon rund 2,3 MB Schriften. Laufzeit in Node: Fall A 0,1 s, 3.000 Tabellenzeilen 0,9 s.

Vorher rot: 31 von 39 Fällen. Der Zufallstest fand einen Absturz bei hebräischen Listenpunkten (behoben).

| Prüfung am ZIP | Exit | Ergebnis | Klasse |
|---|---|---|---|
| `pdf-contract-test.cjs` (pdf.js) | 0 | 43/43, einmalig 600 Zufallsdokumente | integration |
| `export-contract-test.cjs` | 0 | 18/18, kein bekannt roter Fall mehr | integration |
| Schreibrichtung gegen python-bidi 0.7.0 | 0 | 800/800 | integration |
| Sichtprüfung `i05/fall-a.png`, `i05/mehrseitig.png`, `i05/zeichen.png` | – | Zuordnung, Umbruch, Glyphen in Ordnung | integration |
| alle übrigen Suiten | 0 | grün | gemischt |

**Geänderte Alttests:** Suite 7 (`PdfListContext`) entfiel mit dem Modul, dieselben Regeln prüft `pdf-contract-test.cjs` an echten Dateien.

**Unterschiede zur Vorlage:** Noto Sans statt DM Sans/Inter, heller statt dunkler Codeblock (druckfreundlich), kein Zierstrich, keine Fußzeile bei einer Seite.

Abnahme I05: PASS. Offen: Ansicht in Acrobat und Drucker nicht geprüft.

## I06 · Speicherzustände

Tickets: [FLAS-23](https://dyai2026.atlassian.net/browse/FLAS-23), [FLAS-26](https://dyai2026.atlassian.net/browse/FLAS-26). Commit `a4bef20`, Nachbesserungen siehe unten.

**Vorher (im Browser reproduziert):** Chrome brach den Download ab, FlashDoc meldete trotzdem „created!“ und zählte ihn.

| Zustand | Auslöser im Test | Meldung | Zähler |
|---|---|---|---|
| complete | Datei liegt auf der Platte | gespeichert | +1 |
| accepted | Chrome meldet noch keinen Abschluss | angenommen, noch nicht bestätigt | +1 bei Abschluss, auch nach Worker-Neustart |
| cancelled | Speichern-Dialog abgebrochen | abgebrochen, kein Fehlerfeld | 0 |
| interrupted | echte volle Platte (tmpfs) | Fehlerfeld mit Erneut, Als Text kopieren, Schließen | 0 |
| rejected | unzulässiger Ordner, Darstellungsfehler (SIMULATED) | Fehlerfeld | 0 |

- Der markierte Text bleibt nur im Speicher des Fehlerfelds. Er verfällt bei Erfolg, Schließen, Tabwechsel und Seitenwechsel.
- Geänderte Alttests: Funktionsnamen in `flas-6-contract-test.cjs` und `v3-features-test.cjs`, die geprüften Regeln sind gleich.
- SIMULATED: Darstellungsfehler, verweigerte Zwischenablage, nicht speicherbarer Zähler. Real: volle Platte, unzulässiger Ordner, Dialoge, Worker-Stopp, Tabwechsel.
- Chrome macht aus einem nicht beschreibbaren Ordner einen Speichern-Dialog und meldet dessen Abbruch als Abbruch durch den Nutzer.

## Gegenprüfung der Lieferung A (I01–I06)

Vier unabhängige Prüfer und vier Gegenprüfer, 28 bestätigte Befunde, einer verworfen (Absturz erst ab über 100.000 Zeilen). Alle 28 sind behoben, jeder mit einem Test. Die Tests für Erfassung, Tabellen und Fehlerfeld liefen vorher rot.

| Bereich | Was falsch war |
|---|---|
| Erfassung | Teilmarkierte Tabellen verschoben Werte unter falsche Spalten; TXT/DOCX verloren sichtbaren Text in nicht markierbaren Bereichen; gestaltete Listenpunkte fielen aus der Liste; unsichtbare Kästchen und Bilder exportiert; Zeilen liefen zusammen; Initialen abgetrennt; falsche Nummern bei absteigenden Listen; Einrückung außerhalb von `<pre>` verloren; Formeln `1/2` wurden `12` |
| Markdown | Link nach „!“ wurde Bild; Adressen mit `~` oder `_(` bekamen Backslashes; leerer erster Unterpunkt erzeugte eine Überschrift; Datentabelle mit innerer Tabelle zerfiel |
| PDF | Überhohe Tabellenzeile im Listenpunkt verlor Text; Nummer auf jeder Seite wiederholt; verbundene Köpfe und Zeilen in breiten Tabellen falsch benannt; Vokalzeichen und Akzente versetzt; sehr tiefe Verschachtelung lief aus der Seite |
| Zustände | Kopieren auf http-Seiten gab den Text an Seitenskripte weiter; Fehlerfeld auf manchen Seiten unsichtbar oder unbedienbar; falscher Rat nach Worker-Stopp; Zählerfehler galt als Speicherfehler |

| Prüfung am ZIP | Exit | Ergebnis | Klasse |
|---|---|---|---|
| `capture-cases-e2e.mjs` (neu, echte Seite, Erfassung bis Markdown) | 0 | 33/33 | integration |
| `selection-e2e.mjs`, `privacy-e2e.mjs`, `flas-6-e2e.mjs`, `e2e-smoke.mjs` | 0 | 52, 16, grün, grün | real-boundary-smoke |
| `save-states-e2e.mjs` | 0 | 43/43 | real-boundary-smoke |
| `native-menu-e2e.mjs`, `tab-change-e2e.mjs` | 0 | 8/8, 3/3 | real-boundary-smoke |
| `document-model-test.cjs`, `markdown-contract-test.cjs`, Zufallstest | 0 | 33/33, 44/44, 1500/1500 | unit-only, integration |
| `pdf-contract-test.cjs`, `export-contract-test.cjs` | 0 | 49/49, 18/18 | integration |
| Vergleich mit dem Stand vor I00: 14 Formate außer PDF, 5 Eingaben | – | 70/70 identisch | integration |

**Bewusste Grenzen:** Eingerückter Text mit sichtbaren Leerzeichen wird als Codeblock gespeichert, weil Markdown Einrückung sonst nicht zeigt. Gesetzte Formeln erscheinen als TeX-Quelltext. Ein PDF mit hebräischen Vokalzeichen wird richtig dargestellt, manche Leser fügen beim Kopieren Leerzeichen ein.

Abnahme I06: PASS für Markdown und PDF. Offen: Fehlerfall „ungültiges JSON“ folgt in I08. CI: BLOCKED, GitHub Actions startet wegen einer Abrechnungssperre des Kontos keinen Job.

## I07 · HTML-Lesedokument und Quelltext getrennt

Ticket: [FLAS-30](https://dyai2026.atlassian.net/browse/FLAS-30). ZIP sha256 `93f8746b0a8f5013c7bc6e9449343b23fdf34af3093e2dbde653e9057061b5a3`

**Vorher:** „HTML“ speicherte nur den reinen Text der Auswahl mit der Endung `.html`. Der neue Browsertest lief rot (8 Fehler).

**Jetzt:** Zwei Aktionen. `html` bleibt der unveränderte Quelltext, `html-document` erzeugt eine Leseseite nur aus dem Modell (`export/render-html.js`).

| Kriterium | Ergebnis | Beleg |
|---|---|---|
| Vollständiges UTF-8-Dokument, Struktur aus FLAS-26 | PASS | gespeicherte Datei in frischem Browser geöffnet, DOM geprüft |
| Nur erlaubte Felder, nichts Aktives, null Netzanforderungen | PASS | Fall G, Netzprotokoll, CSP `default-src 'none'` |
| 320 und 1280 Pixel, Druck, Inhaltsverzeichnis ab vier Überschriften | PASS | Messung und Bilder in `i07/`, Druck-PDF mit allen Testwerten |
| Quelltext eigene Aktion, nie ausgeführt | PASS | Zeichenvergleich, auch beim automatischen Speichern |
| Kein geladener Fremdinhalt | PASS | Bilder erscheinen als Link mit Alternativtext |

- `html-document-e2e.mjs` 27/27, alle übrigen Suiten am selben ZIP Exit 0 (real-boundary-smoke).
- Sprache: Chrome erkennt sie lokal. Bei kurzen Texten gilt die Sprache der Oberfläche.
- Wer alle Formate im Menü hatte, sieht das neue Format einmalig zusätzlich. Eine eigene Auswahl bleibt unverändert.
- Umbenannt: „HTML (.html)“ heißt jetzt „HTML-Quelltext (.html)“, in allen sieben Sprachen.
- Nicht geprüft: Firefox, Safari, Drucker.

## I08 · JSON-Daten und JSON-Dokument getrennt

Tickets: [FLAS-31](https://dyai2026.atlassian.net/browse/FLAS-31), Fehlerfall für [FLAS-23](https://dyai2026.atlassian.net/browse/FLAS-23). ZIP sha256 `ba6861ecbbd5d5b0fa05fc87b8632054b1ea77cca84d28a50ab417a37bbc5a71`

**Vorher:** „JSON“ speicherte jeden beliebigen Text mit der Endung `.json`. Der neue Vertragstest lief rot (11 von 12).

**Jetzt:** `json` prüft und formatiert Daten, ohne sie einzulesen (`export/json.js`). `json-document` gibt das Modell aus, Schema: `export/document.schema.json` (liegt im ZIP).

| Kriterium | Ergebnis | Beleg |
|---|---|---|
| Nur Leerraum außerhalb von Strings ändert sich | PASS | Fall J zeichengenau, 20.000 Zufallseingaben gegen `JSON.parse` und Tokenvergleich |
| Skalare, leere Container, ungültige Eingaben | PASS | 32 ungültige Eingaben ohne Datei |
| Fehler mit Zeile und Spalte, Auswahl: Text, Dokument, Kopieren | PASS | echter Browser, 14/14 |
| Dokument nach Schema, FLAS-26-Struktur, keine Quelle, kein Seiten-HTML | PASS | ajv 8, streng |
| Leere Auswahl und abgebrochene Eingabe ohne Erfolg | PASS | Browser, Zähler unverändert |

- Alle übrigen Suiten am selben ZIP Exit 0. `export-contract-test.cjs` lief zuerst rot: Er erwartete „iPhone 15“ als JSON-Datei. Das widerspricht I08. Der Test prüft jetzt die Ablehnung und zusätzlich beide neuen Formate (20/20).
- Korrektur: Commit `de90953` enthielt diesen Test noch rot (19/20), das Protokoll nannte schon 20/20. Ursache war die Prüfung selbst: Das Pflichtfeld `schemaVersion` enthält das gesuchte Nachbarwort „Version“. Behoben im Folgecommit. Lehre: Commit nur nach grünem Lauf in derselben Befehlskette.
- Geändertes Verhalten für Bestandsnutzer: Automatisch erkanntes JSON wird jetzt eingerückt gespeichert. Ungültiges JSON ergibt keine `.json`-Datei mehr.
- `validate-extension.cjs` liefert jetzt den ganzen Ordner `export/` aus.

## I09 · Quelle, Namen, Bedienung

Tickets: [FLAS-18](https://dyai2026.atlassian.net/browse/FLAS-18), [FLAS-14](https://dyai2026.atlassian.net/browse/FLAS-14), [FLAS-15](https://dyai2026.atlassian.net/browse/FLAS-15). ZIP sha256 `8fe562f7f8412f85d9d8757aa76dfd0c5de680c8c0ad30a4a9921fb85bc8edb8`

**Vorher (rot belegt):** Namensregel 0 von 8 Fällen, Quelle 1 von 12, Sprachen 3 von 10. Vorschau und Download rechneten den Namen getrennt aus. Eine Quellenoption gab es im Code nicht, obwohl der Auftrag von einer vorhandenen spricht.

**Jetzt:** `file-name.js` liefert Vorschau und Download denselben Pfad. `export/source.js` erzeugt die Quelle für alle Formate. Alle 7 Sprachen haben dieselben 369 Texte.

| Kriterium | Ergebnis | Beleg |
|---|---|---|
| Quelle bei Neuinstallation aus, sonst „nur ausdrücklich“ oder „immer“ | PASS | Browser 36/36, ausgeschaltet Byte für Byte wie zuvor |
| Zugangsdaten, Parameter und Sprungmarken entfernt | PASS | Vertragstest 12/12 über alle Formate |
| JSON-Daten, CSV, HTML-Quelltext und Code unverändert | PASS | Meldung nennt die fehlende Quelle, Kommentar nur nach eigener Wahl |
| Titelmuster: ganz markierte Überschrift, Seitentitel nur bei erlaubter Quelle, sonst Zeit | PASS | Vertrag und Browser |
| Vorschau gleich angefordertem Pfad, alte Muster gleich | PASS | 6 Einstellungen im Browser, 10.000 Zufallseingaben |
| Dateikollision | PASS | Chrome nummeriert selbst: `name (1).md`, das zeigt die Vorschau nicht |
| Alle 7 Sprachen vollständig | PASS | `locale-contract-test.cjs` 10/10, vorher fehlten bis zu 214 Texte je Sprache |
| Fokus nach Escape zurück, Markierung bleibt | PASS | `ui-e2e.mjs` |
| Kontrast hell und dunkel, 200 % Zoom, weniger Bewegung, Hebräisch von rechts | PASS | axe 4.14.1 und eigene Bildmessung, 8 Browsersprachen |
| Mit dem Screenreader geprüft | OFFEN | Nur Rollen und Namen automatisch geprüft, kein echter Screenreader im Container |
| Übersetzungen von Muttersprachlern geprüft | OFFEN | es, fr, he, ja, zh_CN sind maschinell erstellt |

**Dabei gefundene ältere Fehler, behoben:** Die Einstellungsseite brach beim Laden mit einem ReferenceError ab, dadurch waren Synchronisation, Import, Export und Presets ohne Funktion. Der Modus „smart“ ließ sich nicht einrichten, weil die Musterverwaltung nie gestartet wurde. URL-Muster fehlten in Export und Import. Menüsymbole waren falsch kodiert. Hilfetexte im hellen Modus hatten nur 3,4:1 Kontrast, der Dateiname 1,3:1.

- Regression gegen den Ausgangsstand: 65 von 75 Dateien identisch. Abweichend wie beabsichtigt 5 PDFs (I05) und 5 abgelehnte ungültige JSON-Eingaben (I08).
- SIMULATED: Der Fall „Chrome lehnt den Namen ab“ schiebt einen ungültigen Pfad ein, die Ablehnung durch Chrome ist echt. Auslöser für echte Schreibfehler ist jetzt eine Datei am Ort des Ordners, weil `../x/` inzwischen repariert wird.
- Zwei Quelltextprüfungen in `v3-features-test.cjs` und `format-quality-test.cjs` suchten ersetzte Funktionsnamen und zeigen jetzt auf die gemeinsamen Funktionen.
- Geändertes Verhalten: Ungültige Ordner werden repariert statt abgelehnt, `%` wird `_`.
- Umgebung: Ohne UTF-8-Locale lehnt Chrome im Container alle Namen mit Umlauten ab. Die Tests setzen `C.UTF-8`.

## I10 · Kernlieferung absichern

Tickets: [FLAS-11](https://dyai2026.atlassian.net/browse/FLAS-11), [FLAS-13](https://dyai2026.atlassian.net/browse/FLAS-13), [FLAS-1](https://dyai2026.atlassian.net/browse/FLAS-1). Commits `f078cfa` (Abnahmelauf, CI) und `9728c02` (Befunde der zweiten Gegenprüfung).

**Vorher:** Die CI prüfte das Quellverzeichnis statt des Pakets. `detection-check.js` endete immer mit Erfolg.

**Jetzt:** `scripts/accept.mjs` entpackt ein fertiges ZIP, vergleicht es mit dem Repository und lässt alle Suiten dagegen laufen. Bericht: [i10/pruefbericht.md](i10/pruefbericht.md).

### Kandidatenmatrix

| | |
|---|---|
| Commit | `9728c0263a0cd21e3f8a93af281e68d7d69855ab` |
| Paketversion | 3.2, 46 Dateien, 2.817.745 Bytes |
| SHA-256 | `af7cb00d7c174ef3fcf66050f11509af6b27457ce797c19e20c1d4b0a5002b98` |
| Browser | Chromium 159.0.8154.112, linux x64 |
| Lokaler Prüflauf | 40 von 40 Läufen Exit 0 |
| CI-Lauf | **BLOCKED**: GitHub startet keinen Job, „account is locked due to a billing issue“ |
| Zuordnung zum Store-Stand 3.2 | **unbekannt**: kein Tag, kein Hash der veröffentlichten Fassung |
| Offen | CI-Lauf, Screenreader, Muttersprachler, Acrobat, Drucker. `offscreen` ist seit 3.3 entschieden |

### Kriterien

| Kriterium | Ergebnis | Beleg |
|---|---|---|
| Ein ZIP, ein Hash, leerer Ordner, alle Läufe dagegen | PASS lokal, CI BLOCKED | Prüfbericht |
| Fehlende, leere oder doppelte Ressourcen und fehlender Browser sperren | PASS | `package-probe-test.cjs`: jede der 46 Dateien einmal entfernt und einmal geleert |
| Gespeicherte Dateien aller Kernformate inhaltlich geprüft | PASS | Vertrags- und Browsersuiten |
| Handleraufruf und echte Menübedienung getrennt | PASS | Spalte „Evidence“ im Bericht |
| Kandidatenmatrix, Store-Zuordnung ausdrücklich unbekannt | PASS | oben |
| Keine Tags, keine Veröffentlichung, keine Branch-Regeln geändert | PASS | – |

### Laufzeit (V5)

Median, in Klammern der langsamste von 5 Läufen, in ms ab Klick: bis zur Annahme / bis zum Abschluss, danach Dateigröße. Gemessen mit `scripts/perf-measure.mjs` am Ausgangsstand und an `f078cfa`, nicht erneut an `9728c02`.

| Eingabe | Format | vorher | jetzt |
|---|---|---|---|
| kurze Notiz | PDF | 7 (12) / 14 (23), 4,1 KB | 57 (102) / 58 (105), 23,8 KB |
| | MD | 6 / 10 | 4 / 7 |
| | DOCX | 27 (81) / 38 (85), 7,6 KB | 25 (44) / 28 (44), 7,6 KB |
| | HTML-, JSON-Dokument | – | 7 / 12 und 5 / 8 |
| 100 Zeilen | PDF | 33 (42) / 46 (52), 146,8 KB | 61 (115) / 64 (126), 33,2 KB |
| | MD | 6 / 11 | 9 / 12 |
| | HTML-, JSON-Dokument | – | 12 / 15 und 22 / 26 |
| 1000 Zeilen | PDF | 220 (325) / 298 (424), 1443,5 KB | 198 (247) / 205 (253), 99,5 KB |
| | MD | 27 / 32 | 59 (75) / 64 (89) |
| | HTML-, JSON-Dokument | – | 98 / 105 und 123 (181) / 142 (215) |

Kurze PDFs brauchen rund 50 ms länger, weil die Schriften eingebettet werden.

### Zweite Gegenprüfung

Acht Prüfer, 35 bestätigte Befunde zu Oberfläche und Datenschutz sowie die Befunde zu Inhalt und Quelle. Behoben mit zwei neuen Suiten zu je 42 Prüfungen; gegen den Stand davor waren 37 und 36 davon rot. Die wichtigsten:

- „Immer an“ stoppte FlashDoc in schon offenen Tabs nicht. Auch der Import dieser Einstellung und Zurücksetzen erreichten sie nicht.
- Ohne Seitentitel landete die Adresse samt Parametern in Datei und Dateiname.
- Nach einem Adresswechsel ohne Neuladen wurde der alte Text als Text der neuen Adresse gespeichert.
- „Alles markieren“ speicherte die Beschriftungen von FlashDoc mit.
- Zweizeilige Tabellenköpfe, gedruckte Tabellen und lange Listennummern im HTML-Dokument waren falsch oder abgeschnitten.
- Ein fehlerhafter Einstellungsimport meldete einen Fehler, speicherte aber trotzdem.
- Eigene Regression: Die Empfehlungen in den Einstellungen luden nicht mehr.

Nicht behoben, sondern als Ticket erfasst: Schalter „Ton“ und „Automatisch ausblenden“ ohne Wirkung, Listen mit Buchstaben oder römischen Zahlen, Text in Shadow-DOM.

- Einschränkung: Drei der Prüfungen (Zähler bei schnellen Speicherungen, Zeit der letzten Synchronisation, „außer es ist gesperrt“) waren auch vorher grün. Sie belegen den Zustand, aber nicht die Behebung.
- Angepasste ältere Prüfungen: `ui-e2e.mjs` sucht die Importmeldung jetzt im Dialog statt dahinter und setzt die Zahlen im laufenden Worker statt nur im Speicher.
- Korrektur: Die Nachricht zu `9728c02` nennt 78 neue Prüfungen, es sind 84.
- Lehre: Ein Test, der direkt nach dem Klick nachsieht, übersieht Dinge, die kurz danach verschwinden. So war das Menü der Eckkugel zweimal grün, obwohl es nach 200 ms zuging.
- Regression gegen den Ausgangsstand: 65 von 75 Dateien identisch, die 10 Abweichungen sind die beabsichtigten aus I05 und I08.
- SIMULATED: keine neuen simulierten Fälle.

---

## I11 · Direktkopie und Favorit (FLAS-17, FLAS-32)

**Problem.** Kopieren ging nur als Ausweg nach einem Fehler und nur als bloßer Text. Das Rechtsklick-Menü zeigte 20 gleichrangige Einträge.

**Rot zuerst.** Gegen den Stand `f72bb35`: Menüvertrag 13 von 17 rot, `clipboard-e2e.mjs` 0 grün und 27 rot.

**Änderung.** Commit `94b6e19`. `handleCopy` und `renderCopy` im Worker nutzen dieselben Renderer wie die Dateien. `clipboard.js` ist die einzige Stelle, die in die Zwischenablage schreibt, auch für die Fehlermeldung. `export/render-text.js` erzeugt reinen Text aus dem Modell. `menuLayout` ordnet das Menü.

| Kriterium | Ergebnis | Beleg |
|---|---|---|
| Markdown aus der Zwischenablage gleich der Datei; Text behält Absätze, Code Einzüge und Leerzeilen; Quelle nach Wahl | PASS | `clipboard-e2e.mjs`, echtes Rücklesen auf drei Seiten |
| Genau ein Schreibvorgang, kein Download; Ablehnung zeigt eine Alternative | PASS, zweiter Kopierweg dafür SIMULATED abgeschaltet | `clipboard-e2e.mjs` |
| Favorit zuerst, keine doppelten Einträge, keine Umsortierung | PASS | `menu-contract-test.cjs`, echtes Menü in `native-menu-e2e.mjs` |
| Eine Auswahl, ein Befehl, ein Ergebnis; eindeutige Namen | PASS | beide Browsersuiten |
| Upgrade erhält Formatlisten, abgeschaltetes Menü, Kürzel, Ordner; ein Menübaum nach Neustart und Änderung; keine neue Berechtigung | PASS | `menu-contract-test.cjs`, `clipboard-e2e.mjs`; Manifest unverändert |
| Tastatur, DE/EN, echter Rechtsklick; Abgeschaltetes löst nichts aus | PASS | `native-menu-e2e.mjs` (12), Bildkontrolle Deutsch und Hebräisch |
| Alle vier Kopien über Menü und Schaltflächen gleich | PASS | `clipboard-e2e.mjs` |

**Abnahme.** Volle Abnahme grün, ZIP `55c7222d4551389293f27851d8bc8ff64393bb62670e85a6c572b0f593979235`. Die drei Prüfungen zu Neustart und Abschalten kamen danach dazu und liefen einzeln (49 von 49).

- ANNAHME: Neue Installationen beginnen mit „Speichern als Markdown“ als Favorit. Es gibt dazu keine Nutzungsdaten. Bestehende Installationen behalten ihren bisherigen ersten Eintrag.
- Wer früher einzelne Formate abgewählt hat, bekommt die Kopieraktionen nicht ungefragt. Sie lassen sich in den Einstellungen anhaken.
- Das Popup bietet keine Kopieraktionen an. Dort hat die Seite keinen Fokus.
- Beobachtung: Je nach Zeigerposition markiert Chrome beim Öffnen des Untermenüs per Tastatur den ersten Eintrag nicht. Das war mit der alten Version ebenso.
- CI: BLOCKED (Abrechnung des GitHub-Kontos).

Nächste Iteration: I12.

---

## I12 · Auswahl kontrolliert erweitern (FLAS-22)

**Rot zuerst.** `expand-e2e.mjs` gegen den Stand `94b6e19`: 1 grün, 9 rot. Grün war nur, dass Speichern allein nur die markierten Wörter nimmt.

**Änderung.** Commit `85f3a84`. `expand-selection.js` bestimmt die Ebenen und zeigt die Vorschau. `panel.js` ist der gemeinsame Kasten für Vorschau und Fehlermeldung. Eintrag „Auswahl erweitern …“ im Menü unter „Weitere Formate“ und Schaltfläche neben der Markierung.

| Kriterium | Ergebnis | Beleg |
|---|---|---|
| „iPhone 15“ bleibt „iPhone 15“; Tabelle erst nach Vorschau und Übernahme; Escape stellt die Auswahl wieder her | PASS | `expand-e2e.mjs`, gespeicherte Dateien verglichen |
| Absatz, Liste, Abschnitt, Codeblock, einzelne Zeile; bleibt im Frame | PASS | ebenda, auch verschachtelte Liste und eingebettete Seite |
| Geänderte Seite, unklare Grenze, zu großer Teil erweitern nie still | PASS | ebenda: Zeile nach der Vorschau eingefügt, Tabelle entfernt, 300.000 Zeichen |
| Standardaktion ändert die Auswahl nie | PASS | ebenda |

**Abnahme.** Volle Abnahme grün, ZIP `c82f53a2ffb54f0336aef0523fa2ca0f6bffd70899a1bf2c9ef775b0126795a4`.

- ANNAHME: Obergrenze 200.000 Zeichen je Ebene. Sie ist nicht aus Messungen abgeleitet.
- Grenze: Ein Abschnitt braucht eine echte Überschrift (h1 bis h6). Nur groß gesetzter Text zählt nicht. Shadow-DOM bleibt außen vor (FLAS-36).
- Lehre: Im Bild fiel auf, was der erste Testlauf nicht prüfte: Die Speicherleiste kam beim Klick in die Vorschau zurück. Jetzt gibt es dafür eine Prüfung.
- CI: BLOCKED (Abrechnung des GitHub-Kontos).

Nächste Iteration: I13.

---

## I13 · Lokaler Kontext für KI-Werkzeuge (FLAS-20)

**Rot zuerst.** Gegen den Stand `85f3a84`: Vertrag 11 von 12 rot, `ai-context-e2e.mjs` 3 grün und 12 rot.

**Änderung.** Commit `61c2eee`. „Für KI kopieren“ wirkt sofort. „KI-Kontext mit Notiz …“ öffnet einen Kasten mit Notiz, wählbarer Umgebung, Quelle und Zeichenzahl. `export/render-ai-context.js` erzeugt den Text für Zählung, Kopie und Datei.

| Kriterium | Ergebnis | Beleg |
|---|---|---|
| Auswahl, Umgebung, Notiz und Quelle getrennt; Format dokumentiert | PASS | `ai-context-contract-test.cjs`, das Beispiel im README wird mitgeprüft |
| Ohne ausdrückliche Wahl nur die Markierung; Umgebung vorher sichtbar | PASS | `ai-context-e2e.mjs` |
| Zeichenzahl stimmt, Token als Schätzung bezeichnet | PASS | ebenda |
| Code, Tabelle und Link bleiben; Anweisungen auf der Seite sind Zitat | PASS | beide Suiten |
| Kein Modellaufruf, keine Übertragung, nichts gespeichert | PASS | Netzwerkprotokoll von Chrome, Speicher durchsucht |
| Kopie und Datei gleich | PASS | `ai-context-e2e.mjs` |

**Abnahme.** Volle Abnahme grün, ZIP `c79d009bf6b021c9d0b5b209a8624cfb3745285952691148c4e6dbbab5f27867`.

- ANNAHMEN: Höchstens 20.000 Zeichen Umgebung. Token-Faustregel: 4 lateinische Zeichen, 2 Zeichen anderer Alphabete oder 1 chinesisches, japanisches oder koreanisches Zeichen je Token.
- Grenze: Die Notiz wird in der Seite getippt. Ein Skript der Seite könnte sie gezielt auslesen.
- Grenze: Das Zitieren sagt dem Modell, was Material ist. Ob es sich daran hält, kann FlashDoc nicht sicherstellen.
- Grenze: „Wiederholen“ im Popup nimmt nur die Markierung, ohne Notiz und Umgebung.
- SIMULATED: die Ablehnung durch die Zwischenablage und der späte Fehlschlag eines Downloads.

### Gegenprüfung I11 bis I13

Drei unabhängige Prüfer suchten Fehler im echten Browser, drei weitere versuchten, jeden Befund zu widerlegen. Von 20 Befunden sind 19 bestätigt und mit Commit `6603937` behoben, jeder mit einer Prüfung, die vorher rot war. Verworfen: Kopierter Text und Textdatei unterscheiden sich bei Listen und Tabellen. Das ist bekannt und im README genannt, denn TXT bleibt laut Auftrag geschützt.

| Bereich | Behoben |
|---|---|
| Auswahl erweitern | Abschnitt endete am ersten Hinweiskasten oder an der Quellenangabe eines Zitats; Dreifachklick übersprang die nächste Ebene; Skriptdaten zählten als Text; Escape löschte die Markierung im Textfeld; eine laufende Uhr verhinderte die Übernahme |
| Kasten in der Seite | lag in niedrigen Fenstern und hohen eingebetteten Seiten außer Sicht; Tasten, Einfügen und Fokus gingen an die Seite; Rahmen saß bei Seitenzoom falsch |
| KI-Kontext | verschwundene Umgebung fehlte ohne Hinweis; nach einem Update der Erweiterung ohne Meldung blockiert; später Fehlschlag wurde nicht gemeldet; Fokus ging verloren; sehr viele Codestellen brachen ab; Popup zeigte „.ai“ |
| Menü | Favorit einer Neuinstallation wechselte beim nächsten Update zu „Automatisch“; Einstellungen zeigten einen Favoriten, der nicht im Menü stand; Schaltflächen neben der Markierung wurden in schmalen Fenstern abgeschnitten |

- Weiter offen: Enthält ein Teil laufend wechselnde Wörter statt Zahlen, fragt die Vorschau jedes Mal neu. Skripte einer Seite, die den Fokus zeitgesteuert zurückholen, sind nicht abgedeckt.
- Lehre: Die eigenen Tests nutzten freundliche Seiten. Erst Seiten mit eigenen Tastenkürzeln, Fokusfallen und niedrigen Rahmen zeigten die Fehler. Sie gehören jetzt zu den Prüfseiten.

---

## I14 · Nutzwert nachweisen (FLAS-8, FLAS-34)

**Problem.** Die Einstellungen zeigten eine „Erkennungsgenauigkeit“. Der Worker zählte jede automatische Wahl zugleich als richtig, die Anzeige stand deshalb immer auf 100 %. Beim häufigsten Format waren über 100 % möglich, im Test 1000 %.

**Rot zuerst.** `counters-e2e.mjs`: 6 grün, 6 rot.

**Änderung.** Commit `000df45`. Gezählt wird nur noch, wie oft FlashDoc das Format einer fertigen Datei gewählt hat. Eine Quote gibt es nicht. Alte Werte für „richtig“ werden nicht angezeigt und beim nächsten Speichern entfernt. Zähler und Grenzen stehen im README.

| Kriterium | Ergebnis | Beleg |
|---|---|---|
| Gestartet, fertig, automatisch gewählt und bestätigt sind getrennt; keine unbelegte Aussage | PASS | `counters-e2e.mjs` mit Wiederholung, Abbruch (SIMULATED) und null Bestätigungen |
| Keine Inhalte oder Adressen in den Zählern | PASS | ebenda, Speicher durchsucht |
| Vier Aufgaben, Erfolgs- und Abbruchregeln vorab dokumentiert; alte und neue Dateien aus denselben Eingaben | PASS | [`nutzertest/`](../nutzertest/README.md) |
| Auswertung je Format, null Versuche ergeben „unbekannt“ | PASS | `node nutzertest/auswertung.mjs --selbsttest` |
| Beobachtete Tests, Fallzahlen, Entscheidung | **OFFEN** | null Versuche, Testpersonen fehlen |

**Abnahme.** Volle Abnahme grün mit allen Korrekturen, ZIP `b1abb8c108107e2d0d5e2999201d681a4bf963669da1dff899091049fd033511`. Am sauberen Commit `b69a342` neu gebaut und wiederholt: gleicher Hash, 46 Läufe, 0 Fehler, 2837 Prüfungen ([Bericht](i14/abnahmebericht.md)).

FLAS-34 bleibt offen. Nötig sind etwa 5 Personen und rund 15 Minuten je Person (ANNAHME). Die Entscheidungsregeln im Testplan sind ein Vorschlag und noch nicht bestätigt.

---

## I15 und I16 · Layoutvorlagen und Sammlungen (FLAS-33, FLAS-21)

**DEFERRED.** Beide setzen laut Auftrag einen belegten Bedarf voraus. Es gibt dazu keine Beobachtungen, deshalb wurde nichts gebaut. Der Nutzertest enthält zwei Schlussfragen, die genau das klären, samt Schwelle für den Beginn. Die Tickets bleiben im Backlog.

---

## Nachtrag zu I02 · Kein Dateiinhalt im Downloadverlauf (FLAS-10)

**Entscheidung des Eigentümers am 01.01.2027:** Berechtigung `offscreen` ergänzen.

**Vorher (VERIFIED, rot):** `Default/History` enthielt den markierten Text base64-kodiert, in jedem Format.

**Jetzt:** Der Worker gibt die Datei direkt an eine versteckte Seite (`offscreen.js`). Chrome bekommt nur `blob:chrome-extension://…`. Die Seite gibt jede Datei nach dem Speichern frei und schließt, wenn Chrome keine Datei von FlashDoc mehr speichert. Ein Rückfall auf `data:` ist ausgeschlossen: Ohne versteckte Seite gibt es eine Fehlermeldung.

| Prüfung | Ergebnis |
|---|---|
| Verlaufsdatei auf der Platte: Einträge da, Inhalt weder im Klartext noch kodiert | PASS |
| Fünf Speichervorgänge zugleich, Datei über 20 MB | PASS |
| Worker bei offenem echten Speicherdialog gestoppt | PASS, Datei vollständig, Seite geschlossen |
| Übrig gebliebene Seite nach gestopptem Worker | PASS, schließt beim nächsten Start |
| Neue Warnung beim Update | keine, `getPermissionWarningsByManifest` vorher und nachher gleich |
| Einstufung von js, sh, py, html, pdf, docx durch Chrome | unverändert „safe“ |
| Chrome verweigert die versteckte Seite | PASS (**SIMULATED**) |

**Befund der Gegenprüfung, behoben:** Stoppte Chrome den Worker zwischen Dateiende und eigenem Vermerk, blieb die Seite offen (1 von 60 erzwungenen Stopps). Jetzt fragt FlashDoc Chrome statt den Vermerk.

**Lehre:** Die Paketprüfung bemerkte eine fehlende `offscreen.html` nicht. Jede neue Art, eine Datei zu laden, gehört auch in `validate-extension.cjs`.

**Grenzen:** Alte Listeneinträge bleiben, bis der Nutzer die Liste leert. Beim Namensmuster „Erste Zeile der Auswahl“ steht der Anfang des Textes im Dateinamen und damit in der Liste. Ein Speichervorgang dauert etwa 25 ms länger (Einzelmessung). Mindestversion ist Chrome 109 laut Dokumentation, dort nicht ausgeführt.

## Version 3.3 · Kandidat für den Store (FLAS-10, FLAS-13, FLAS-24)

**Auftrag des Eigentümers am 01.01.2027:** live bringen, neue Bilder, Demovideo. Die Einreichung im Chrome-Dashboard macht der Eigentümer, hier gibt es dafür keinen Zugang.

| | |
|---|---|
| Version | 3.3, im Store ist 3.2 (gesehen am 01.01.2027) |
| Paket | `FlashDoc-v3.3.zip`, SHA-256 `dd1a50b1a918c009713f994a152771f4180229c344e8cd205f0388cd47fbc596` |
| Volle Abnahme | zweimal hintereinander grün: 47 Läufe, 0 Fehler, 2859 Prüfungen, Commit `b96a457` ([Bericht](v3.3/abnahmebericht.md)) |

Änderungen am Paket seit dem Nachtrag zu I02:

- **`activeTab` entfernt.** Google nennt die Berechtigung neben `<all_urls>` unnötig. Im Modus „Bei Klick“ speichern Menü und Tastenkürzel mit und ohne sie gleich (VERIFIED, `on-click-access-e2e.mjs`).
- **Tote Skriptadresse aus `lib/jspdf.umd.min.js` entfernt** (ein nie aufgerufener Zweig, 742 Zeichen). Google lehnt auch ungenutzte Verweise auf fremden Code ab. `validate-extension.cjs` prüft das jetzt, vorher rot.
- **Neue Kurzbeschreibung im Manifest,** ohne Zusagen, die das Produkt nicht hält.

**Store-Material** liegt in `store-assets/`. Ansichten der Erweiterung sind echte Aufnahmen, Weltraum und Musik sind berechnet. Die unabhängige Gegenprüfung fand unter anderem ein zu großes Versprechen für Word und CSV, das ist korrigiert: DOCX und TXT behalten Tabellen und Linkadressen noch nicht.

**Zwei Testfehler, behoben:** In den Läufen davor fiel je eine Suite aus (`privacy-e2e`, `ui-e2e`), weil der Test las, bevor die Seite fertig war. Das Produkt war nicht betroffen. Gegenprobe: Ohne Freigabe der Datei wird `privacy-e2e` weiterhin rot.

**Nicht geprüft:** Ablehnung oder Freigabe durch Google, Klang des Videos durch einen Menschen, und alles unter „Offen“ in I10.

**Nachtrag Datenschutzseite (01.01.2027):** Für den Store gilt jetzt https://dyai2025.github.io/FlashDoc/privacy/ (`privacy/index.html`, GitHub Pages). Der Quelltext von flashdoc.machinetool.site liegt nicht in den durchsuchten Repositories, dort steht weiter der Text von Dezember 2024. Ergänzt sind die Erklärung zu „Limited Use“, das Lesen beim Markieren, Zwischenablage, KI-Kontext, Chrome-Synchronisierung und die IP-Protokolle von GitHub. Das abgenommene Paket bleibt unverändert und enthält die kürzere Fassung dieser einen Datei. FlashDoc zeigt sie nirgends an.

**Nachtrag Einreichung im Chrome Web Store (01.01.2027):** Auf Bitte des Eigentümers über dessen angemeldetes Dashboard eingereicht.

- Hochgeladen ist die ZIP aus Commit `b96a457`, SHA-256 `746adb4897f171b39cfb827fd02157c6ff11b06a65d3adc374762fd658d7c866`. Ihre 54 Dateien sind gleich denen des abgenommenen Pakets, nur die Zeitstempel in der ZIP weichen ab.
- **Erste Einreichung: nach Sekunden abgelehnt,** „Yellow Argon“, überflüssige Keywords. Grund war eine Zeile der Beschreibung mit elf Dateiarten. Die Zeile ist ersetzt, die Aufzählung der Schriftsysteme gekürzt.
- **Zweite Einreichung:** Status „Überprüfung ausstehend“ (OBSERVED im Dashboard). Nach der Freigabe veröffentlicht Google 3.3 von selbst. Bis dahin bleibt 3.2 im Store.
- Vor der Einreichung zurückgelesen: Datenschutzangaben, sieben Bilder, Beschreibung in allen sieben Sprachen, Testanweisungen. Deutsch hat einen eigenen Text, die übrigen Sprachen zeigen den englischen.
- Offen: Entscheidung von Google. Ein Werbevideo gibt es auf Entscheidung des Eigentümers vorerst nicht, der Store verlangt keins.
