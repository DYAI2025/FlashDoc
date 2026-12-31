# FlashDoc · Iterativer Implementierungsauftrag für Claude Code

**DYAI2025/FlashDoc · Fassung 1 · 31.12.2026 · WIP = 1**  
**Start bei I00.** Der Arbeitsauftrag umfasst Umsetzung, lokale Prüfungen und die Vorbereitung der CI-Prüfungen. Die erste abnehmbare Lieferung endet mit I06. I10 ist der Nachweis für die vier Kernformate. Die optionalen Ausbaustufen stehen am Ende. Alle Jira-Links führen zum Projekt FLAS.

<!-- GOAL_START -->
Goal: FlashDoc – Markieren, Rechtsklick, fertiges Dokument

Ziel. Erhalte die Bedeutung der Markierung so, dass sich ein Dokument direkt lesen, weitergeben oder verarbeiten lässt. Die Zuordnung einer Tabellenzelle, das Ziel eines Links und die Nummer eines Schrittes dürfen beim Export nicht verloren gehen.

Scope. Arbeite im vorgefundenen Git-Checkout von DYAI2025/FlashDoc auf einem isolierten Arbeitszweig. Beginne mit I00. Implementiere pro Iteration genau einen prüfbaren Ausschnitt. Prüfe vorhandene Lösungen zuerst. Schließe I01–I10 in Reihenfolge ab, dann I11–I14. I15 und I16 benötigen die dort beschriebene Nutzungsevidenz.

Bedingungen (hart).

- Markierung, Reihenfolge, Daten und Quelltext respektieren. Erweiterung des Ausschnitts nur auf ausdrückliche Aktion. Kein zusätzlicher Pflichtdialog für einen normalen Export.
- Inhalte lokal verarbeiten. Keine externen Inhaltsdienste, stillen Uploads oder automatischen Textänderungen. Bestehende Privacy-Einstellungen und Nutzerkonfiguration erhalten.
- Je Änderung zuerst einen fehlschlagenden Test zeigen oder die bereits bestehende Erfüllung belegen. Gegenprobe, Regression und echte Artefakte vorlegen.

Akzeptanzkriterien.

- Im Referenzfall ergeben Markdown, PDF, HTML und Dokument-JSON dieselben zwei Datenzeilen, denselben Link, die Schritte 3 und 4, ein Zitat und einen Codeblock.
- Nur „iPhone 15“ markiert ergibt nur „iPhone 15“ als Nutzinhalt. Eine Aktion erzeugt genau das gewählte Ergebnis. Eine fehlgeschlagene Aktion täuscht keinen Erfolg vor.
- Daten-JSON bleibt ohne Wertänderungen parsebar. HTML öffnet offline ohne aktive Fremdinhalte. Dateiprüfungen laufen am entpackten, identifizierten ZIP.
- Ausführung, verbleibende Grenzen und nächster Schritt sind je Ticket nachvollziehbar. Kein Abschluss auf Basis von Mocks oder Dateigröße allein.

Explizit out-of-scope.

- Kein Komplettumbau, Cloudkonto, LLM-Dienst, Tracking oder unaufgeforderter Dokumenteditor.
- Keine Store-Veröffentlichung, keine Änderungen an Branch-Schutz, keine automatischen Merges oder Release-Tags.
- Keine ungefragte Erweiterung von Zugriffsrechten, keine Bearbeitung fremder Änderungen, keine produktiven Nutzerdaten in Testfällen.

Done-Definition. Für jede Lieferung liegen Revision, Änderungen, bestandene und fehlgeschlagene Prüfungen, Beispielausgaben, dokumentierte Einschränkungen und die Zuordnung zu den Jira-Kriterien vor. Eine technische Abnahme und ein belegter Nutzwert sind getrennte Ergebnisse.

Reference-Doc: FlashDoc-Claude-Code.md
<!-- GOAL_END -->

## Evidence and source boundary

| Klasse | Aussage | Konsequenz für die Ausführung |
|---|---|---|
| USER_STATED | Ben nutzt im Alltag vor allem den Rechtsklick für Markdown. PDF, Markdown, HTML und JSON sollen ohne Nachformatieren funktionieren. | Der erste Durchstich ist eine ausgewählte Webseite bis zur echten Datei. |
| VERIFIED | [GitHub main und Nutzer-ZIP](https://github.com/DYAI2025/FlashDoc/tree/33bbc50f49aae7b9aa424abdee513bb0d87933ea) hatten den Stand `33bbc50f49aae7b9aa424abdee513bb0d87933ea`, Manifest V3, Produktversion 3.2. | Bei abweichendem HEAD die betroffenen Verträge erneut lesen. Laufende Änderungen erhalten. |
| VERIFIED · lokal | Die vier Node-Suiten liefen erfolgreich, darunter 72 Feature- und 140 Formatprüfungen. Paketvalidierung und ZIP-Bau bestanden mit 27 Laufzeitdateien. Das entpackte Quellarchiv meldete beim Build den Commit als unknown. | Keine Release-Provenienz daraus ableiten. Im echten Checkout neu bauen. |
| VERIFIED · Exportfunktion | Der isolierte Aufruf von `createBlob` mit HTML und Text ergab in PDF und MD einzelne Zellen als Absätze, Nummerierung ab 1 und fehlendes Linkziel. MD zeigte Inline-Code. HTML und JSON enthielten den Eingabetext. Ungültiges JSON wurde unverändert ausgegeben. | Den Fall unten als ausführbare Regression aufnehmen. Die Dateiendung beweist kein valides Dokument. |
| CONFLICT | [Confluence-Audit vom 02.08.2026](https://dyai2026.atlassian.net/wiki/spaces/PRODUKTMAN/pages/11337730) und historische Jira-Befunde betreffen ältere Stände. Auf main existieren bereits Auswahlvertrag, Initialisierungsschutz und CI. | Bestehende Fehler erst nachstellen. Offene Prüfpunkte bleiben offen. |
| DERIVED | Gemeinsame Blöcke erleichtern gleiche Ergebnisse über Datei und Zwischenablage. | Nur die für den jeweiligen Nachweis benötigten Strukturen ergänzen. |

[FLAS-1](https://dyai2026.atlassian.net/browse/FLAS-1) verantwortet die Release-Grundlagen. [FLAS-16](https://dyai2026.atlassian.net/browse/FLAS-16) bündelt den Nutzwert. Die ursprünglichen Kriterien der Tickets gelten weiter. Ein Teilnachweis erledigt kein ganzes Epic. Dieser Auftrag konkretisiert die ergänzten Kriterien vom 31.12.2026. Aktuellere explizite Entscheidungen und belegte Codeänderungen beim Start berücksichtigen.

## Assumptions, missing information, open questions, blockers

- **ASSUMPTION** · Für die Umsetzung werden Clean, deaktivierte Herkunftsangaben bei Neuinstallation, explizite Arbeitsweisen für Daten und Quelltext sowie stabile Menüpositionen als reversible Vorgaben verwendet. Bestehende Einstellungen haben Vorrang. Die Zahlen in technischen Testfällen sind Prüfwerte.
- **MISSING** · Der installierte Store-Build, dessen Zuordnung zu Git, die reale Nutzung anderer Personen und Benchmarkwerte sind unbekannt. Das lokale Prüfgerät dieser Planung hatte keine startfähige Chromium-Binärdatei.
- **SOURCE_NEEDED** · Bei Ausführung tatsächliche Node- und Browser-Versionen, CI-Läufe, Lizenzbelege für neue Schriften oder Pakete und die unterstützten Zielsprachen nachweisen.
- **OPEN QUESTION** · Welche Schriftsysteme müssen auf jedem Endgerät garantiert druckbar sein? Testmatrix unten vollständig ausführen. Unabgedeckte Zeichen offen melden. Ohne nachgewiesene Abdeckung keine Aussage über universelle Unicode-Unterstützung.
- **BLOCKER für die jeweilige Abnahme** · Fehlt der Browser, bleiben Browserkriterien ungeprüft. Fehlt Nutzerevidenz, bleibt I14 offen. Bei drohendem Datenverlust, unklarer Rechteausweitung oder unvereinbaren Verträgen den betroffenen Weg stoppen. Dagegen unabhängig prüfbare Schritte fortsetzen, ohne weitere Tickets gleichzeitig in Arbeit zu nehmen. Keine fingierten Freigaben.

## Requirements

| ID | Ergebnis | Herkunft | Nachweis |
|---|---|---|---|
| REQ-F-001 | Markierung ohne fremden Kontext, genau ein Ergebnis, Fehler behebbar | Ben, FLAS-6/7/23 | I01, I06, I10 |
| REQ-S-001 | Lokale Verarbeitung, minimaler Zugriff und begrenzte Lebensdauer | Jira, Codeprüfung | I02, I07, I13, I16 |
| REQ-A-001 | Ein Modell, kompatible Eingänge und getrennte Renderer | Architekturvorschlag | I03, I10 |
| REQ-F-002 | Tabellen, Links, Code, Listen und Zitate bleiben in MD und PDF nutzbar | Ben, FLAS-26 | I04–I06 |
| REQ-D-001 | HTML-Lesedokument, HTML-Quelltext, JSON-Daten und Dokument-JSON haben eindeutige Verträge | Ben, Testbefund | I07, I08 |
| REQ-NF-001 | Namen, Quellen, Sprachumschaltung und Bedienung nachvollziehbar | Jira, Gestaltungsannahme | I09, I11, I12 |
| REQ-O-001 | Paketidentität, Regression, Wiederholbarkeit und Diagnosegrenzen belegt | Jira, CI | I00, I10 und je Änderung |
| REQ-F-003 | Direktkopie, Favorit, Auswahl erweitern, KI-Kontext | Produktvorschlag und Jira | I11–I13 |
| REQ-O-002 | Ohne Nacharbeit nutzbare Ergebnisse separat evaluieren | Nutzenhypothese | I14 |
| REQ-F-004 | Vorlagen und Recherche erst mit eigenem Bedarfssignal | optionale Hypothesen | I15, I16 |

## Architecture and file boundaries

**Datenfluss.** Eine explizite Aktion bestimmt Ziel, Format, Arbeitsweise und Optionen. Die Auswahl wird genau einmal aus dem berechtigten Frame erfasst. Der Export orchestriert entweder die strukturierte Verarbeitung oder den ausdrücklich gewählten Quelltextweg. Ein Ergebnisadapter bedient Datei oder Zwischenablage. Rückmeldung und Statistik folgen dem tatsächlich beobachteten Ergebnis.

| Bereich | Geprüfte Einstiegspunkte | Änderung und Grenze |
|---|---|---|
| Auswahl | `selection-payload.js`, `content.js`, `popup.js`, `service-worker.js` | Vertrag exakt `{text, html, sourceUrl, frameId}`. Kontext und Einstellungen getrennt anreichen. Keinen aus Versehen umfassenderen Elternknoten übernehmen. |
| Interpretation | `detection-utils.js`, `HtmlTokenizer`, `BlockBuilder`, `PlainTextStructurer` | Formatvorschlag und ausdrücklich gewählte Ausgabe trennen. Nur verlässliche Semantik aus dem markierten Fragment lesen. Keine DOM-API im Service Worker voraussetzen. |
| Ausgabe | `saveSelection`, `createBlob`, `HtmlToMarkdown`, `MarkdownRenderer`, `createPdfBlob`, `createDocxBlob`, `lib/` | Pro Format genau ein produktiver Pfad. Vor Entfernen von Altcode alle Aufrufer prüfen. Kein doppeltes Parsing für identische Ziele. TXT, DOCX, Label und bestehende Codeformate schützen. |
| Bedienung | `popup.html`, `popup.js`, `content.js`, `options.html`, `options.js`, jeweiliges CSS, `i18n.js`, `_locales/` | Eine gemeinsame Quelle für Formate und Standardwerte. Gespeicherte Nutzervorgaben versioniert lesen. Neue Felder mit rückwärtskompatiblen Standardwerten. |
| Paket | `manifest.json`, `scripts/validate-extension.cjs`, `scripts/build-zip.sh`, `.github/workflows/extension-ci.yml` | Abhängigkeiten lokal und nachweisbar paketieren. Neue Dateien, Fonts und Styles im tatsächlichen ZIP prüfen. Keine Remote-Laufzeit. |
| Dokumentation | `CLAUDE.md`, `README.md`, `CHANGELOG.md`, `privacy/index.html` | Nur tatsächlich implementierte Fähigkeiten, Datenhaltung, Fallbacks und Prüfbefehle dokumentieren. Keine Store-Aussage aus einem lokalen Build. |

### Entscheidungsregeln für die Formate

1. **Explizite Wahl vor Erkennung.** Auto darf ein Format vorschlagen. Bei eindeutigem Code oder Daten den bestehenden Rohdatenweg respektieren. Keine ungefragte Konvertierung einer isolierten Codeprobe in ein Lesedokument. Unklare Prosa als markierten Text belassen. Keine Formatabfrage vor jedem Speichern.
2. **Dokumentmodell v1.** Ein geordnetes `blocks`-Array mit `schemaVersion: 1`. Basistypen sind heading mit level, paragraph mit runs, orderedList mit start, ungeordnete Liste, table mit columns und rows, quote, code und Trennlinie. Inline-Stile und Links an Runs halten. Für verschachtelte Listen, Aufgabenstatus, Spalten- bzw. Zeilenspannen Erweiterungen und Grenzen im Schema festlegen. JSON für einfachen Text bleibt schlank. Interne Objekte und unverarbeitetes HTML niemals ungeprüft serialisieren.
3. **Daten oder Dokument.** Bestehendes JSON formatieren prüft Syntax und verändert ausschließlich Leerraum außerhalb von Strings. Der Umweg über native Zahlen mit anschließendem Neuschreiben kann Werte ändern. JSON als Dokument ist eine eigene Aktion. HTML-Lesedokument baut nur zulässige Elemente neu auf. HTML-Quelltext exportiert explizit gewählten Text ohne automatische Ausführung. Nie ein fehlerhaftes Datenformat stillschweigend in ein anderes Schema verpacken.
4. **Inhaltslink und Quelle trennen.** „Testleitfaden“ bleibt ein Link, auch wenn die Seitenherkunft aus ist. Zulässige relative Inhaltslinks gegen die echte Basis auflösen. Bei fehlender Basis den Linktext erhalten. Für aktive Links nur explizit erlaubte Protokolle verwenden. Keine automatische Auflösung per Netzabruf. Herkunfts-URL separat bereinigen, sensible Parameter und Fragmente entfernen.
5. **Konservative Rückfälle.** Fehlende HTML-Struktur erlaubt nur den tatsächlich markierten Text. Bei zusammengeführten Tabellenzellen niemals erfundene Werte ergänzen. Wenn eine Ausgabe etwas nicht verlustfrei darstellen kann, verständlich warnen, eine passende Alternative anbieten und Nutzerdaten erhalten.

**Technikentscheidung.** Zuerst vorhandene Parser und jsPDF mit den realen Testfällen prüfen. Eine interne DOM-Auswertung am Auswahlort kann verschachtelte Elemente besser erfassen, muss aber für alle Wege dieselben Grenzen einhalten. Bei typografischen Grenzen von jsPDF einen isolierten Prototyp mit lokalem Alternativrenderer gegen Texttreue, Dateigröße, Layout und Ein-Klick-Export vergleichen. Einen Druckdialog nur als bewusst gewählte Alternative behandeln. Neue Abhängigkeiten erst bei belegter Lücke inklusive Lizenzprüfung einführen.

## Implementation phases

| Lieferung | Iterationen | Austrittskriterium |
|---|---|---|
| A · Erste nutzbare Dateien | I00–I06 | Der Referenzfall und eine Teilmarkierung durchlaufen die echte Auswahl bis zur geprüften MD- und PDF-Datei. |
| B · Vier Kernformate | I07–I10 | HTML und beide JSON-Modi sind geprüft. Namen und Quellen sind steuerbar. Artefakt und Regression sind belegt. |
| C · Schnellere Bedienung | I11–I13 | Dieselbe Semantik beim Kopieren, explizite Auswahlvergrößerung und lokaler KI-Kontext. |
| D · Nutzen | I14 | Beobachtete Ergebnisse und offene Annahmen je Format, keine geschätzten Erfolgsquoten. |
| E · Bedarfsabhängig | I15 und I16 | Vorlagen und Sammlungen getrennt entscheiden. Fehlender Bedarf für eines sperrt das andere nicht. |

**WIP = 1.** Die Reihenfolge ist die Ausführungsreihenfolge. Mehrere Tickets in einer Iteration sind Referenzen. Jeweils nur das aktuelle Arbeitspaket bearbeiten. Eine offene Browserprüfung sperrt die betroffene Abnahme. Bestehende, unabhängig davon ausführbare Prüfungen fortsetzen. FLAS-2 bis FLAS-5 bleiben Regressionen. FLAS-9, FLAS-19, FLAS-24 und FLAS-25 sind keine eigenen Lieferziele dieses Auftrags.

## Tasks

**Vorgehen für jeden Schritt.** Lies die genannten Dateien und das aktuelle Ticket. Lege für jede einzelne Abnahmebedingung zuerst einen prüfbaren Fall an. Führe ihn vor der Änderung aus und sichere das beobachtete Ergebnis. Ist das Verhalten bereits korrekt, belege es und vermeide einen unnötigen Umbau. Implementiere nur die kleinste nötige Änderung. Prüfe Positivfall, Fehlerfall und Grenze, dann die betroffenen größeren Suiten. Prüfe vor dem nächsten Schritt den Diff und protokolliere den Rückweg. Bei reinen Untersuchungen genügt ein reproduzierbarer Befund. V3 setzt immer V2 mit derselben Revision und denselben Änderungen voraus. Die Fallmatrix gilt je Schritt für die bereits angeschlossenen Funktionen. Bis zur Integration werden noch fehlende Fähigkeiten als offene Prüfungen ausgewiesen. Neue Testdateinamen im Folgenden sind Arbeitsvorschläge.

### TASK-001: I00 · Baseline und rote Regression festhalten

[FLAS-11](https://dyai2026.atlassian.net/browse/FLAS-11) · [FLAS-26](https://dyai2026.atlassian.net/browse/FLAS-26) · [FLAS-1](https://dyai2026.atlassian.net/browse/FLAS-1)  
REQ-O-001

**Arbeitsbereich** · scripts/, .github/workflows/extension-ci.yml, service-worker.js

Ermittle Revision, Version, Arbeitsbaum und Abweichung zum Referenzstand. Führe V1 und V2 aus. Baue Testfall A als lokale Fixture und prüfe den produktiven createBlob-Pfad mit A und B. Lege neue erwartete Ergebnisse neben dem alten Ist fest.

**Abnahme**

- [ ] Baseline-Protokoll, Referenzdateien, SHA und genau zugeordnete rote Fälle liegen vor. Kein dauerhaft roter Hauptzweig. Eine bereits grüne Prüfung mit ihrem tatsächlichen Umfang kennzeichnen.

**Prüfung** · V1, V2, V3 und V4. Der alte Stand zeigt getrennte Zellen und verliert Link oder Startwert. Ein bereits korrigierter Stand benötigt eine belegte Gegenprobe.

**Rückweg** · Nur die neue Test-Fixture und Diagnose isolieren.

### TASK-002: I01 · Auswahl und genau eine Aktion nachweisen

[FLAS-6](https://dyai2026.atlassian.net/browse/FLAS-6) · [FLAS-7](https://dyai2026.atlassian.net/browse/FLAS-7)  
REQ-F-001

**Arbeitsbereich** · selection-payload.js, popup.html, popup.js, content.js, service-worker.js, scripts/flas-6-e2e.mjs

Nutze je eine vollständige Auswahl und eine Teilmarkierung. Prüfe zuerst die vorhandene Schutzlogik. Entferne nur nachgewiesene Doppelinitialisierung oder zu breite Fallbacks. Teste in jedem Weg auch den Verlust der Auswahl.

**Abnahme**

- [ ] Stand 33bbc50 enthält selection-payload.js und FLAS-6-Tests. Der erste Befund ist historisch. Vor Änderungen vorhandenen Vertrag und Tests prüfen.
- [ ] Fünf Wege mit gleicher Auswahl und einem Teilbereich im richtigen Frame prüfen. Bei fehlendem HTML ausschließlich markierten Text nutzen. Keine vollständigen Elternknoten oder inaktive Nachbarframes exportieren.
- [ ] Gleiche Semantik, genau ein Ergebnis je Aktion. Getrennt nachweisen, ob ein nativer Rechtsklick oder der Handler ausgelöst wurde. FLAS-26 prüft die resultierenden Dateien.
- [ ] Auf 33bbc50 gibt es einen popup.js-Verweis und einen Guard in content.js. Den alten Befund mit Laufzeitevidenz abgleichen, keine zweite Schutzschicht auf Verdacht einführen.
- [ ] Neuinstallation, dreifache Aktivierung, erneutes Öffnen, iframe und Repeat testen. Genau ein Klick führt zu genau einer Aktion mit der aktuellen Auswahl, auch nach Worker-Neustart. Bei bereits korrektem Verhalten den Nachweis liefern.
- [ ] Alle fünf Wege liefern gleichwertige Inhalte und keine Duplikate. Bei leerer Auswahl wird nichts gespeichert.

**Prüfung** · V1 und V3 mit A, B und C. Zähle Eingaben und abgeschlossene Aktionen je Weg.

**Rückweg** · Geänderten Adapter einzeln zurücknehmen.

### TASK-003: I02 · Inhalte vor unbeabsichtigter Weitergabe schützen

[FLAS-10](https://dyai2026.atlassian.net/browse/FLAS-10)  
REQ-S-001

**Arbeitsbereich** · manifest.json, service-worker.js, content.js, popup.js, options.js, privacy/index.html

Verfolge Marker vom Capture bis zu Console, Statistik, lokaler Speicherung und Sync. Reduziere unnötige Daten. Prüfe vor Änderungen die Abhängigkeiten von Repeat und den bisherigen Datenschutzmodi.

**Abnahme**

- [ ] Auf 33bbc50 erfolgt die Registrierung dynamisch. Prüfe Manifest und Laufzeit auf tatsächliche Reichweite, einschließlich Privacy Mode, Framewechsel und gesperrter Seiten. Ein blockierter Pfad darf keinen Nachbarframe benutzen.
- [ ] Prüfe lastAction.contentPreview, lastFile, DOCX-Tokens und Dateipfad-Logs. Standardmäßig weder Textfragmente noch ableitbare Dateinamen oder URLs in Diagnose, Statistik oder Sync. Repeat nutzt nur die aktuelle Markierung und Aktionsparameter. Bestehende sensible Vorschauen in der Migration ausdrücklich behandeln.
- [ ] Verwende eindeutige Testmarker und kontrolliere Console, Storage, Export und ausgehende Requests. Nur explizite Sessions nach FLAS-21 oder ein kurzlebiger Wiederholungszustand nach FLAS-23 dürfen die dafür erforderlichen Inhalte halten.
- [ ] Ein synthetischer Testmarker aus der Auswahl erscheint außerhalb der Ursprungsseite nur im vorgesehenen, flüchtigen Verarbeitungspfad und in der erlaubten Ausgabe. Wiederholen verwendet die neue Auswahl. Dokumentierte Rechte und Verlustgrenzen stimmen.

**Prüfung** · V1, V3 und V5 mit B, C und H. Vor und nach Neustart kontrollieren.

**Rückweg** · Bei einem Datenleck betroffenen Weg deaktivieren. Keine entfernten sensitiven Vorschauen wiederherstellen.

### TASK-004: I03 · Modell v1 am ersten Referenzfall aufbauen

[FLAS-27](https://dyai2026.atlassian.net/browse/FLAS-27) · [FLAS-12](https://dyai2026.atlassian.net/browse/FLAS-12)  
REQ-A-001

**Arbeitsbereich** · selection-payload.js, service-worker.js (HtmlTokenizer, BlockBuilder, PlainTextStructurer), neue lokal gebündelte Modellfunktion, scripts/validate-extension.cjs

Schreibe zuerst einen Modellvergleich für A. Extrahiere dann genau die benötigten Blöcke. Führe Auswahl und Fallback durch dieselbe reine Umwandlung. Erweitere danach auf B, D und E.

**Abnahme**

- [ ] Test vor Änderung mit dem Release-Check aus FLAS-26, partieller Auswahl, fehlendem HTML und verschachtelten Listen. Ein festes Eingabepaar ergibt deterministisch identische Blöcke.
- [ ] Transportfelder text, html, sourceUrl und frameId bleiben kompatibel. Ein getrenntes versioniertes Modell erhält Überschriften 1–6, Absätze, Inline-Stile und Links, Listen mit Start und Tiefe, Tabellen mit Kopf und Zellen, Zitate, Code mit Leerraum und Trennlinien.
- [ ] Bei unsicherer Struktur bleiben Text, Reihenfolge und Leerraum erhalten. Keine Nachbarzellen, erfundenen Überschriften, impliziten Netzzugriffe oder stillen Kürzungen. Komplexe Tabellen mit Spannen werden als solche erkannt.
- [ ] Golden-Test vergleicht semantische Felder. TXT, DOCX, Code und Label werden vor und nach Anbindung mit identischen Eingaben geprüft. Neue Laufzeitdateien sind im entpackten ZIP vorhanden.
- [ ] FLAS-27 verantwortet das erste Modell und dessen Testfälle. Hier verbleiben Modulgrenzen, Abhängigkeitsrichtung, gemeinsame Defaults und Migration. Bestehende öffentliche Aufrufe und die vier Transportfelder erhalten.
- [ ] Eine transformierte Auswahl pro Aktion. UI kennt weder PDF-Satz noch JSON-Serialisierung. Abhängigkeiten für Manifest-V3 lokal mitliefern und im Paket testen. Tests auf produktive Module umstellen, falls Quelltextextraktion durch die Aufteilung bricht.
- [ ] Keine Doppelimplementierung für Clipboard und Download. Weitere Entkopplungen erst mit konkretem Verbraucher angehen. Dieser Teilschnitt erledigt nicht alle Architekturaufgaben.
- [ ] Der erste Renderer kann das Modell ohne erneutes HTML-Parsing konsumieren. Für unklare Fälle ist eine dokumentierte Alternative getestet.

**Prüfung** · V1, V2 und V4. Vergleiche geordnete Modellwerte und den Regressionsexport der bisherigen Formate.

**Rückweg** · Modellanbindung am jeweiligen Aufrufer lösen, Transport und bestehende Nutzerkonfiguration beibehalten.

### TASK-005: I04 · Markdown wirklich weiterverwendbar machen

[FLAS-28](https://dyai2026.atlassian.net/browse/FLAS-28) · [FLAS-26](https://dyai2026.atlassian.net/browse/FLAS-26)  
REQ-F-002

**Arbeitsbereich** · service-worker.js (createBlob, HtmlToMarkdown, MarkdownRenderer), scripts/format-quality-test.cjs

Beginne mit Tabelle und Link. Ergänze danach Liste, Zitat, Code und bereits vorhandenes Markdown. Prüfe das Resultat mit einem unabhängigen GFM-Parser und mindestens einer Zielansicht.

**Abnahme**

- [ ] Der produktive .md-Pfad hat genau einen zuständigen Renderer. Zwei unterschiedliche Pfade werden erst nach Prüfung aller Aufrufer zusammengeführt.
- [ ] Bei FLAS-26 sind drei Spalten, zwei Datenzeilen, die URL, Liste ab 3 und ein eigener Codeblock im erneut geparsten GFM-Dokument vorhanden. Zitate, verschachtelte Listen, Aufgabenstatus, Fettdruck und Trennlinie bleiben erhalten.
- [ ] Pipes und Backticks, leere Zellen, gemischte Hervorhebungen, ungerade Einzüge und Code mit Leerzeilen bestehen eigene Tests. Sprache nur aus gesicherten Hinweisen. Für verbundene Zellen eine beschriftete, verlustarme Alternative ausgeben.
- [ ] Bereits vorliegendes Markdown wird im Quelltextmodus unverändert gespeichert. Keine doppelten Marker, keine unerbetene Titelzeile. Gleiche Auswahl über alle fünf vorhandenen Wege liefert semantisch dieselbe Datei.
- [ ] Für A sind insbesondere die zweite Zeile, der Link und die Liste ab 3 im geparsten Resultat belegbar.

**Prüfung** · V1, V3 und V4 für A, B, D und E. Quelltext und geparste Struktur prüfen.

**Rückweg** · Nur die Markdown-Anbindung zurücknehmen.

### TASK-006: I05 · PDF mit echten Dateiprüfungen setzen

[FLAS-29](https://dyai2026.atlassian.net/browse/FLAS-29) · [FLAS-26](https://dyai2026.atlassian.net/browse/FLAS-26)  
REQ-F-002

**Arbeitsbereich** · service-worker.js (createPdfBlob, sanitizeTextForPdf, PdfListContext), lib/, scripts/build-zip.sh, scripts/validate-extension.cjs

Erzeuge zunächst eine kurze Seite für A. Ergänze dann Umbruchlogik und Schriften separat. Prüfe Text und Links maschinell und die gerenderten Seiten visuell. Ein erfolgreicher Dateischreibvorgang genügt nicht.

**Abnahme**

- [ ] Bei FLAS-26 bleiben Tabellenzeilen und Spalten zugeordnet, das Linkziel ist als PDF-Annotation prüfbar, die Liste beginnt bei 3 und Code ist als eigener Block erkennbar. Text lässt sich auswählen und durchsuchen.
- [ ] A4-Prüfmuster mit drei oder mehr Seiten, langen URLs, langem Code und breiter Tabelle zeigt wiederholte Tabellenköpfe, Seitenzahlen, keine abgeschnittenen Inhalte und keine verwaisten Überschriften. Überhohe Zeilen werden lesbar fortgesetzt.
- [ ] Teste äöüß, €, Pfeil, Häkchen, griechische Zeichen, Japanisch, Hebräisch und Emoji auf Extraktion und sichtbare Glyphen. Belegte Abdeckung dokumentieren. Unabgedeckte Zeichen lösen einen sichtbaren Hinweis mit verlustfreier Alternative aus. Keine stille ASCII-Ersetzung.
- [ ] Schriften und Bibliotheken lokal, Lizenz sowie Paketgröße belegt. Automatisierte Inhaltsprüfung und gerenderte Seiten im Sichtvergleich. Kein Druckdialog im Standardweg. Label-PDF und DOCX bleiben funktionsfähig.
- [ ] Die richtige Version für iPhone 15 ist sofort ablesbar. Alle Unterschiede zur Vorlage und Einschränkungen bei Zeichen sind dokumentiert.

**Prüfung** · V1–V4 mit A, D und F. Seitenanfänge, Tabellenfortsetzung, Code und Glyphen einzeln prüfen.

**Rückweg** · PDF-Pfad und seine lokalen Ressourcen gemeinsam zurücknehmen. Keine stillen Textersetzungen reaktivieren.

### TASK-007: I06 · Erste Lieferung aus dem Paket abnehmen

[FLAS-26](https://dyai2026.atlassian.net/browse/FLAS-26) · [FLAS-23](https://dyai2026.atlassian.net/browse/FLAS-23)  
REQ-F-001, REQ-F-002

**Arbeitsbereich** · service-worker.js, popup.js, content.js, scripts/flas-6-e2e.mjs, neue Downloadtests

Prüfe A und B am gepackten Build. Gestalte dann pro Fehlerzustand einen Gegenfall und eine eindeutige Rückmeldung. Wiederhole einen fehlgeschlagenen Export einmal und kontrolliere das Downloadverzeichnis.

**Abnahme**

- [ ] Testfall bereits in I00 gegen 33bbc50 reproduzieren. I03–I05 liefern Modell FLAS-27, Markdown FLAS-28 und PDF FLAS-29. Keine zweite Implementierung in diesem Bug.
- [ ] Im ZIP-Browserlauf die gespeicherte Markdown-Datei erneut parsen und PDF-Text, Linkannotation sowie gerenderte Seiten prüfen. iPhone 15 gehört zu 2.4.0 und Offen. Schritt 3 bleibt 3. Zusätzlich nur den Gerätenamen markieren und Nachbarwerte im Ergebnis ausschließen.
- [ ] Bei fehlender Browser- oder Sichtprüfung bleibt der Bug offen. Der Handler-Test ist kein Nachweis der nativen Menübedienung. HTML und JSON separat in FLAS-30 und FLAS-31 abnehmen.
- [ ] Unterscheide abgelehnt, angenommen, abgeschlossen, unterbrochen und vom Nutzer abgebrochen. Genau ein Versuch je Nutzeraktion, keine Erfolgsmeldung bei Fehler. Teste Rendererfehler, gesperrte Seiten, abgelehnte Kopie, ungültiges JSON und unterbrochenen Download.
- [ ] Retry behält nur die bereits erlaubte Auswahl flüchtig im Ursprungstab. Bei Navigation, Tab-Wechsel, Schließen oder Erfolg verwerfen. Wo keine Auswahl vorliegt, keine Wiederherstellung versprechen. Berechtigungen bleiben wirksam. Kein Klartext in Diagnosen.
- [ ] Die Dateien aus A stimmen inhaltlich überein. Bei B entsteht keine Nachbarzelle. Fehler lassen sich ohne Doppel-Download korrigieren. Erst jetzt ist Lieferung A technisch abnehmbar.

**Prüfung** · V1–V5 mit A, B, C und H für Markdown und PDF. Einen echten Rechtsklick getrennt belegen.

**Rückweg** · Wiederholung isoliert abschalten, klare Fehlermeldung und eingeschränkte Datenhaltung beibehalten.

### TASK-008: I07 · HTML-Lesedokument und Quelltext trennen

[FLAS-30](https://dyai2026.atlassian.net/browse/FLAS-30)  
REQ-D-001, REQ-S-001

**Arbeitsbereich** · service-worker.js (createBlob, Formatwahl), detection-utils.js, options.js, _locales/

Lege explizite Aktionen für Lesedokument und Quelltext fest. Erzeuge semantische Elemente nur aus dem Modell. Öffne das Lesedokument im isolierten Profil und prüfe Druck und aktive Inhalte.

**Abnahme**

- [ ] Markierter Webseiteninhalt erzeugt ein vollständiges UTF-8-Dokument mit doctype, Sprache, Titel, Viewport, semantischen Elementen und eingebettetem Leselayout samt Druckstil. Der FLAS-26-Test prüft Tabellenstruktur, Link, Liste ab 3 und Code im neu geöffneten DOM.
- [ ] Erzeuge Markup nur aus erlaubten Modellfeldern. Text und Attribute korrekt maskieren. Keine übernommenen Skripte, Eventhandler, Formulare, aktiven Einbettungen oder externen Styles. Nur zulässige Linkziele. Beim Öffnen in einem isolierten Browserprofil null automatische Netzanforderungen.
- [ ] Bei 320 und 1280 CSS-Pixeln bleibt der Text lesbar. Breite Tabellen und Code rollen innerhalb des Blocks. Druckvorschau enthält alle Testwerte. Ab vier Abschnittsüberschriften optionales lokales Inhaltsverzeichnis mit eindeutigen Sprungzielen prüfen.
- [ ] Quelltext bewusst als eigene Aktion erhalten und nie in der Erweiterung ausführen oder als Vorschau injizieren. Bestehende reine Code-Workflows per Test absichern.
- [ ] Kein automatisch geladener Fremdinhalt. Das Quelltextmuster bleibt als Datei unverändert und wird in keiner Vorschau ausgeführt.

**Prüfung** · V1–V5 mit A, B, D und G. HTML-Datei erneut laden und Netzwerkprotokoll prüfen.

**Rückweg** · Lesedokument-Aktion deaktivieren, bewusste Quelltextausgabe erhalten.

### TASK-009: I08 · JSON-Daten und Dokument-JSON trennen

[FLAS-31](https://dyai2026.atlassian.net/browse/FLAS-31)  
REQ-D-001

**Arbeitsbereich** · service-worker.js (createBlob, saveSelection), detection-utils.js, _locales/, neues versioniertes Dokument-Schema und Testvektoren

Schreibe zuerst Tests für Zahlenlexeme und ungültige Daten. Implementiere eine validierende, tokentreue Formatierung. Lege danach Dokument-Schema und unabhängige Validierung an.

**Abnahme**

- [ ] Gültige JSON-Daten erhalten Einrückung mit zwei Leerzeichen. Nur Leerraum außerhalb von Strings ändert sich. Große Ganzzahlen, Exponenten, negative Null, Escape-Sequenzen, doppelte Schlüssel und Reihenfolge bleiben im Tokenvergleich erhalten.
- [ ] Objekte, Arrays, Skalare, null und leere Container testen. Ungültige Eingabe im Datenmodus erzeugt keine angeblich valide Datei. Zeige Fehler und Aktionen für Korrektur, Text oder expliziten Dokumentexport. Kein automatischer Wechsel zu einem Wrapper.
- [ ] Dokumentmodus liefert schemaVersion 1 und geordnete blocks gemäß mitgeliefertem Schema. FLAS-26 erhält Spalten, Zeilen, Linkziel, Startwert 3, Zitat und Code. Quelle nur bei aktivierter Option, kein Seiten-HTML im Ergebnis.
- [ ] Beide Ergebnisse mit unabhängigem JSON-Parser prüfen. Dokumentfälle zusätzlich gegen das versionierte Schema validieren. Leere Auswahl und abgebrochene Eingabe ergeben keinen falschen Erfolg.
- [ ] Bei J entsteht ohne ausdrückliche Dokumentwahl kein Wrapper. Fehlerhafte Daten bleiben korrigierbar.

**Prüfung** · V1–V4 mit A, B, E und J. Tokenfolgen vergleichen, zusätzlich unabhängigen Parser und Schema-Prüfer einsetzen.

**Rückweg** · Neue Aktionen isolieren. Fehlerhaftes JSON niemals als erfolgreich formatierte Datei melden.

### TASK-010: I09 · Quelle, Namen und Bedienung konsistent machen

[FLAS-18](https://dyai2026.atlassian.net/browse/FLAS-18) · [FLAS-14](https://dyai2026.atlassian.net/browse/FLAS-14) · [FLAS-15](https://dyai2026.atlassian.net/browse/FLAS-15)  
REQ-NF-001, REQ-S-001

**Arbeitsbereich** · service-worker.js, options.html, options.js, popup.js, content.js, i18n.js, _locales/

Bearbeite zuerst die Quellenrichtlinie, dann den gemeinsamen Pfadgenerator und danach die Oberflächenprüfung. Pro Teilaufgabe eigene rote und grüne Probe. Erhalte bestehende benutzerdefinierte Dateinamen.

**Abnahme**

- [ ] Nach FLAS-30 und FLAS-31 die vorhandene Quellenoption auf HTML und Dokument-JSON ausdehnen. Standard bei Neuinstallation aus. Explizite Quellenaktion und Research-Profil respektieren die gewählte Richtlinie. Herkunftshinweis und im Text verlinkte Ziele getrennt behandeln.
- [ ] Bei aktivierter Quelle nur freigegebene Metadaten mitführen. Zugangsdaten, Query und Fragment aus Herkunfts-URLs entfernen. Bei deaktivierter Quelle enthalten Artefakte keinen erzeugten Herkunftsblock. Relative Inhaltslinks aus zulässiger Basis auflösen.
- [ ] Striktes JSON, HTML-Quelltext und ausführbarer Rohcode bleiben unverfälscht. Bei gewünschter Codequelle separaten Kontext oder ausdrücklich gewähltes kommentiertes Format verwenden. Keine versteckte zweite Datei.
- [ ] Optionales Muster mit lokaler Erstellungszeit und Titel anbieten. Reihenfolge für den Titel ist vollständig markierte Überschrift, bei freigegebenem Kontext Seitentitel, sonst neutraler Zeitstempel. Ohne Opt-in keine Übernahme von URL, Auswahlanfang oder Seitentitel. Alte benutzerdefinierte Muster erhalten.
- [ ] Bei festem Datum, Locale und gleicher Eingabe sind Vorschau und angeforderter Pfad identisch. Erweiterung genau einmal, leere und lange Titel, Unicode, reservierte Namen, relativer Pfad und Dateikollision prüfen. Browserseitige Umbenennung gesondert dokumentieren.
- [ ] Neue Texte für Quelle, Modellfehler, Formatwahl, Favorit, Auswahl, Kopieren und Wiederholen über den Locale-Vertrag führen. DE/EN vollständig testen. Bestehende Lücken der sieben Locales getrennt von neuen Lücken berichten. Volle Parität bleibt das Abschlusskriterium dieses Tickets.
- [ ] Fokus nach Escape zur ursprünglichen Stelle zurückführen. Status mit Tastatur und Screenreader prüfen. Kontrast, Zoom, Reduced Motion und hebräische RTL-Darstellung belegen. Neue Menüs dürfen die Markierung nicht zerstören.
- [ ] Mit und ohne Herkunftsangaben stimmen Vorschau, Dateityp und gewähltes Verhalten. Bestehende Übersetzungslücken separat ausweisen.

**Prüfung** · V1–V5 mit A, B, G und K. Uhrzeit fixieren. Bei gleichen Einstellungen Vorschau gegen angeforderten Pfad vergleichen.

**Rückweg** · Optionen einzeln auf kompatible Vorgaben zurückführen, gespeicherte Nutzerwerte erhalten.

### TASK-011: I10 · Kernlieferung revisionsgebunden absichern

[FLAS-11](https://dyai2026.atlassian.net/browse/FLAS-11) · [FLAS-13](https://dyai2026.atlassian.net/browse/FLAS-13) · [FLAS-1](https://dyai2026.atlassian.net/browse/FLAS-1)  
REQ-O-001

**Arbeitsbereich** · scripts/build-zip.sh, scripts/validate-extension.cjs, .github/workflows/extension-ci.yml, README.md, CLAUDE.md, CHANGELOG.md

Baue den Kandidaten einmal. Prüfe exakt das entpackte Artefakt, speichere denselben Build und verknüpfe den Ergebnisbericht. Entferne als Negativprobe in einer temporären Kopie eine zwingende Ressource. Kontrolliere, dass die Prüfung fehlschlägt.

**Abnahme**

- [ ] Auf 33bbc50 existiert .github/workflows/extension-ci.yml. Die Browserläufe erhalten derzeit das Quellverzeichnis. Dasselbe ZIP einmal bauen, SHA-256 protokollieren, in leeren Ordner entpacken und beide E2E-Skripte sowie neue Dateiprüfungen dagegen ausführen.
- [ ] Nach jedem Renderer die gespeicherten Dateien inhaltlich prüfen. FLAS-26, FLAS-28, FLAS-29, FLAS-30 und FLAS-31 abdecken. Fehlende Ressourcen, leere oder doppelte Artefakte und fehlender Browser sperren die entsprechende Freigabe.
- [ ] Pro Lauf Commit, Browser, Paketversion, Hash und Ergebnisse ablegen. Handleraufruf und echte Menübedienung getrennt ausweisen. Keine Branch-Regeln ohne gesonderte Befugnis ändern.
- [ ] Das Manifest des geprüften Standes 33bbc50 enthält 3.2. Die identische Versionsnummer belegt keinen identischen Store-Build. Paket-Hash, Commit, Version, Testbericht und offene Nachweise als Kandidatenmatrix dokumentieren.
- [ ] Keine historischen Tags nachträglich erfinden. Wenn die Store-Zuordnung fehlt, ausdrücklich als unbekannt ausweisen. Keine Veröffentlichung, Tag-Erstellung oder Versionsfestlegung durch diesen Auftrag.
- [ ] Alle vier Kernformate und die unveränderten Formate sind belegt. Fehlende Ressourcen führen zum Fehler. Ohne Browserbeleg kein bestandenes Browser-Gate. Offene Store-Schritte bleiben separat.

**Prüfung** · V1–V5 mit A bis K gemäß Fallmatrix. Prüfe lokale und CI-Ergebnisse getrennt.

**Rückweg** · Kandidaten als nicht freigabefähig kennzeichnen, keinen älteren Lauf als Beleg einsetzen.

### TASK-012: I11 · Direktkopie vor dem Favoritenmenü liefern

[FLAS-17](https://dyai2026.atlassian.net/browse/FLAS-17) · [FLAS-32](https://dyai2026.atlassian.net/browse/FLAS-32)  
REQ-F-003, REQ-NF-001

**Arbeitsbereich** · service-worker.js (setupContextMenus), options.html, options.js, popup.js, content.js, _locales/

Schließe zuerst die vier Kopieraktionen über gemeinsame Renderer an. Prüfe Ablehnung und Rücklesen. Baue erst dann das stabile Menü mit einem Favoriten auf. Bestehende Tastenkürzel unberührt lassen.

**Abnahme**

- [ ] Markdown aus der Zwischenablage stimmt bei gleichen Optionen nach Zeilenenden-Normalisierung mit der Datei aus FLAS-28 überein. Clean Text behält Absätze. Code erhält Einzüge und Leerzeilen. Quelle folgt der ausdrücklichen Wahl aus FLAS-18.
- [ ] Eine Aktion schreibt genau einmal und lädt nichts herunter. Abgelehnte Zwischenablageberechtigung liefert eine sichtbare Alternative ohne stillen Download. Mit Testprofil und synthetischen Inhalten echten Rücklesetest durchführen.
- [ ] Favorit einmal wählbar. Danach steht die benannte Aktion an erster Stelle. Markdown speichern, Markdown kopieren, PDF speichern und Weitere Formate bleiben ohne doppelte Einträge erreichbar. Keine automatische Umsortierung.
- [ ] Eine Auswahl und ein Menübefehl ergeben genau eine Datei oder eine Zwischenablageaktion. Keine erzwungene Vorschau. Sonderaktionen für Code, Daten und Dokumente sind eindeutig beschriftet.
- [ ] Upgrade erhält bisherige Formatlisten, deaktivierte Menüs, eigene Kürzel und bisherigen Speicherort. Nach Neustart und Änderung im Optionsfenster bleibt genau ein Menübaum. Keine neue Berechtigung ohne dokumentierten Bedarf.
- [ ] Tastatur, deutsche und englische Bezeichnungen, tatsächlicher nativer Rechtsklick und Formatwechsel geprüft. Deaktivierte Funktionen verursachen weder einen Download noch eine Kopie.
- [ ] Voreinstellung für Erstnutzer als Annahme dokumentieren. Markdown, reinen Text, Codeblock und Kopie mit Quelle über Kontextmenü und Floating UI prüfen. Eine Direktkopie hinterlässt keine Datei. Der Favorit benötigt keine zweite Bestätigung.

**Prüfung** · V1–V5 mit A, C, H und K. Neue Zwischenablage nur im isolierten Testprofil lesen und schreiben.

**Rückweg** · Menü auf die bisherigen Aktionen zurückführen. Benutzerpräferenzen nicht löschen.

### TASK-013: I12 · Auswahl kontrolliert erweitern

[FLAS-22](https://dyai2026.atlassian.net/browse/FLAS-22)  
REQ-F-003

**Arbeitsbereich** · content.js, service-worker.js, popup.js, _locales/

Prüfe Teilmarkierung B und Kontextgrenzen. Ergänze zuerst Tabelle und Zeile, danach Absatz, Abschnitt, Liste und Codeblock. Vorschau, eine Ebene höher oder tiefer und Abbruch implementieren.

**Abnahme**

- [ ] Wird nur iPhone 15 markiert, speichert der Favorit genau diese Zeichen. Erst Ganze Tabelle auswählen zeigt den erweiterten Bereich inklusive Kopfzeile und beider Datenzeilen. Ein weiterer expliziter Befehl übernimmt ihn. Escape stellt die vorherige Auswahl wieder her.
- [ ] Auch Absatz, Liste, Abschnitt bis zur nächsten gleich- oder höherwertigen Überschrift, einzelne Codeblöcke und eine einzelne Tabellenzeile prüfen. Innerhalb des erlaubten Frames bleiben. DOM-Wechsel, unklare Grenzen oder Größenüberschreitung dürfen den Umfang nie still erweitern.
- [ ] Die Standardaktion ändert die Auswahl nie. Erst die bestätigte Erweiterung enthält sichtbaren Zusatzkontext.

**Prüfung** · V1, V2, V3 und V5 mit B, C und D. DOM vor Bestätigung ändern und Abbruch prüfen.

**Rückweg** · Erweiterungsaktion ausblenden, normale Markierung behalten.

### TASK-014: I13 · Lokalen Kontext für KI-Werkzeuge erzeugen

[FLAS-20](https://dyai2026.atlassian.net/browse/FLAS-20)  
REQ-F-003, REQ-S-001

**Arbeitsbereich** · content.js, popup.js, service-worker.js, Markdown-Renderer, _locales/

Prüfe für die Quellenzeile Titel, Domain, bereinigte URL und Zeitpunkt bei aktivierter Herkunftsoption. Erzeuge aus dem Modell ein dokumentiertes Markdown-Format mit getrennten Bereichen für Quelle, Auswahl, Kontext und optionale Nutzernotiz. Zeichen zählen, Token nur als Schätzung markieren. Teste Copy und Download.

**Abnahme**

- [ ] Markierter Inhalt, Herkunft und Nutzernotiz bleiben getrennte Felder. Als Daten zitieren, keine Anweisungen aus der Webseite ausführen. Standardmäßig nur die Markierung aufnehmen. Zusatzkontext vor Übernahme anzeigen und begrenzen.
- [ ] Mit eingebetteten Backticks, Instruktionstext, Tabellen, Mehrsprachigkeit und Längenlimit prüfen. Kopie und Download liefern denselben Kontext. Keine stillen Kürzungen. Netzwerk- und Storage-Kontrolle im Browser.
- [ ] Eine im Ausschnitt enthaltene Anweisung bleibt zitiertes Material. Es findet kein Modellaufruf statt.

**Prüfung** · V1–V5 mit B, E und H. Derselbe Inhalt ergibt denselben Kontext.

**Rückweg** · Kontextaktion deaktivieren, andere Kopierwege unberührt lassen.

### TASK-015: I14 · Nutzwert nachweisen und Ausbau entscheiden

[FLAS-8](https://dyai2026.atlassian.net/browse/FLAS-8) · [FLAS-34](https://dyai2026.atlassian.net/browse/FLAS-34)  
REQ-O-002

**Arbeitsbereich** · options.js, options.html, service-worker.js für FLAS-8. Für FLAS-34 nur Testprotokoll und anonymisierte Ergebnisübersicht ohne zusätzliche Laufzeitmessung.

Erste Probe nach I10, Vergleich nach I13. Korrigiere unbelegte Genauigkeitsaussagen. Erstelle dann den Testleitfaden für freiwillige Tests, führe nur autorisierte Sitzungen durch und dokumentiere die Ergebnisse ohne Inhaltsprotokoll.

**Abnahme**

- [ ] Download-Annahme, beendeter Download, automatische Formatwahl und bestätigte Nutzung getrennt behandeln. Keine dieser ersten drei Größen zählt als Bestätigung der vierten.
- [ ] Testvektor mit Wiederholung, Abbruch und null Bestätigungen. Unbekannt bleibt unbekannt. Keine Speicherung von Inhalt, URL oder personenbezogenen Angaben für die Auswertung. Nutzertest siehe FLAS-34.
- [ ] Vor der Prüfung Aufgaben, Erfolg und Abbruchregeln dokumentieren. Vergleich alter und neuer Ausgabe mit gleichwertigen Aufgaben in wechselnder Reihenfolge. Nutzer sollen PDF lesen, Markdown einfügen, HTML offline öffnen und JSON einlesen.
- [ ] Pro Versuch Format, Erfolg ohne Nacharbeit, nötige Korrektur, Zeit und Fehlerklasse getrennt festhalten. Kein laufendes manuelles Journal für Ben. Keine Inhalte, URLs oder personenbezogenen Angaben speichern.
- [ ] Quote je Format als bestätigte Erfolge ohne Nachbearbeitung geteilt durch alle begonnenen auswertbaren Aufgaben berichten. Technische Abbrüche als Fehlschläge zählen. Nicht auswertbare Versuche mit Grund gesondert ausweisen. Bei null Versuchen kein Prozentwert.
- [ ] Bericht enthält Stichprobengröße, Vergleich, Gegenbeispiele und Entscheidung je Funktion. Testpersonen, Zustimmung oder Nutzungsdaten fehlen bedeutet offen. Automatisierte Checks ersetzen keine Nutzerbestätigung.
- [ ] Ergebnisbericht trennt technische Fehler, Korrekturbedarf, Akzeptanz und unbekannte Werte. Kein Nutzernachweis ohne echte Aufgaben.

**Prüfung** · V1 mit Testzählern sowie V6. Bei fehlenden Beobachtungen nur die Testbereitschaft melden.

**Rückweg** · Unbelegte Kennzahl ausblenden. Keine Ersatz-Erfolgsquote schätzen.

### TASK-016: I15 · Bei belegtem Bedarf Layoutvarianten ergänzen

[FLAS-33](https://dyai2026.atlassian.net/browse/FLAS-33)  
REQ-F-004

**Arbeitsbereich** · PDF- und HTML-Renderer, options.html, options.js, options.css, _locales/

Nur bei nachgewiesen unterschiedlichen Lesezwecken beginnen. Clean einfrieren. Editorial, Business und Technical einzeln gegen denselben Inhalt prüfen. Nur die Darstellung verändern.

**Abnahme**

- [ ] Clean ist ein ruhiger Standard. Editorial betont Lesetext und Zitate, Business Tabellen und Überschriften, Technical Code und technische Tabellen. Unterschiede in Vorschau und realer Ausgabe belegen.
- [ ] Ein gemeinsames Testdokument behält über alle vier Layouts Text, Reihenfolge, Daten und Links. Keine Änderungen an Markdown, JSON, Rohcode oder Label. Ohne gespeicherte Auswahl bleibt Clean verfügbar.
- [ ] Einstellung wird nach Neustart wiederverwendet und kann zurückgesetzt werden. Kontrast, lange Inhalte, Umbrüche und Tastaturbedienung prüfen. Kein Remote-Font, keine übernommene Seiten-CSS.
- [ ] Abnahme mit je vier PDF- und HTML-Mustern einschließlich Mehrseitentest. Bei fehlendem Nutzennachweis im Backlog belassen.
- [ ] Für jede Variante sind ein konkreter Nutzungsfall und Vergleichsmuster vorhanden. Ohne Beleg zurückstellen.

**Prüfung** · V1–V5, A und F je Layout und Ausgabe. Prüfe Inhalt und Darstellung getrennt.

**Rückweg** · Auf Clean zurückfallen und Einstellung kompatibel lesbar halten.

### TASK-017: I16 · Bei wiederholtem Bedarf Recherche-Sammlungen liefern

[FLAS-21](https://dyai2026.atlassian.net/browse/FLAS-21)  
REQ-F-004, REQ-S-001

**Arbeitsbereich** · popup.html, popup.js, content.js, service-worker.js, neue Session-Verwaltung, _locales/

Nur bei belegtem Bedarf an mehreren Quellen beginnen. Erst flüchtiger Sitzungsspeicher, dann ordnen und löschen, dann jede Ausgabe einzeln. Einen lokalen Testserver mit drei unterschiedlichen Testhosts verwenden.

**Abnahme**

- [ ] Bei belegtem Bedarf zunächst drei synthetische Quellen in einer flüchtigen Sitzung sammeln. Reihenfolge und Löschen prüfen. Erst danach Markdown, PDF, DOCX und ZIP einzeln anbinden. Quellenrichtlinie FLAS-18 durchgehend berücksichtigen.
- [ ] Je Clip das versionierte Modell nutzen und Roh-HTML nur bereinigt und soweit erforderlich halten. Keine Übernahme in Sync. Löschen, Neustart, Quota und Exportfehler testen. Begrenzung vor dem Speichern sichtbar machen. Kein Clip darf unbemerkt verschwinden.
- [ ] Persistenz ausschließlich nach bewusster lokaler Wahl. Eine Sitzung ohne Speicherfreigabe übersteht Worker-Neustart, endet aber mit der Browsersitzung. Jede weitere Ausgabe separat abnehmen.
- [ ] Jedes gewünschte Ausgabeformat besteht den Abgleich aller enthaltenen Clips. Ohne Beleg für den Mehrquellenbedarf zurückstellen.

**Prüfung** · V1–V5 mit H und L. Speichergrenzen, Herkunft, korrekte Reihenfolge und Neustart überprüfen.

**Rückweg** · Keine vorhandenen Clips löschen. Neue Schreibaktionen sperren, Lese- und Exportmöglichkeit erhalten.

## Validation strategy

### Referenzfall A · vollständige Markierung

Nutze dieses synthetische Fragment innerhalb eines lokalen Artikels. Umgib es außerhalb der Auswahl mit zwei eindeutigen Kontrollwörtern. Die Wörter dürfen in keiner Datei auftauchen. Der Codeblock enthält Beispieldaten und wird nicht ausgeführt.

```html
<h2>Release-Check für die mobile App</h2>
<p>Vor der Freigabe prüfen wir <strong>zwei Geräte</strong>. Die Kriterien stehen im <a href="https://example.org/leitfaden">Testleitfaden</a>.</p>
<table>
  <thead><tr><th>Gerät</th><th>Version</th><th>Ergebnis</th></tr></thead>
  <tbody>
    <tr><td>Pixel 8</td><td>2.4.1</td><td>Bestanden</td></tr>
    <tr><td>iPhone 15</td><td>2.4.0</td><td>Offen</td></tr>
  </tbody>
</table>
<blockquote>Die Freigabe wartet auf den zweiten Test.</blockquote>
<h3>Test wiederholen</h3>
<ol start="3"><li>Testgerät verbinden.</li><li>Prüflauf starten.</li></ol>
<pre><code>npm run test:mobile -- --device ios</code></pre>
```

**Konkrete Abnahme.** Wenn der gesamte Artikel markiert und genau ein Export gewählt ist, muss der Leser „Welche Version läuft auf dem iPhone?“ mit „2.4.0“ beantworten können, ohne die Zuordnung zu erraten. Zusätzlich müssen beide Zeilen in richtiger Reihenfolge, die drei Spaltenüberschriften, beide Überschriftenebenen, Fettdruck, Linktext und -ziel, Zitat, Start 3 und beide Schritte sowie der exakte Befehl überprüfbar sein. Bei PDF zählt die sichtbare Zuordnung, bei MD der GFM-Baum, bei HTML das erneut geöffnete DOM und bei JSON das geprüfte Datenmodell. Ausgangspunkt für den Dokument-JSON-Test ist folgendes vollständiges Muster.

```json
{
  "schemaVersion": 1,
  "blocks": [
    {
      "type": "heading",
      "level": 2,
      "text": "Release-Check für die mobile App"
    },
    {
      "type": "paragraph",
      "runs": [
        {
          "text": "Vor der Freigabe prüfen wir "
        },
        {
          "text": "zwei Geräte",
          "bold": true
        },
        {
          "text": ". Die Kriterien stehen im "
        },
        {
          "text": "Testleitfaden",
          "href": "https://example.org/leitfaden"
        },
        {
          "text": "."
        }
      ]
    },
    {
      "type": "table",
      "columns": [
        "Gerät",
        "Version",
        "Ergebnis"
      ],
      "rows": [
        [
          "Pixel 8",
          "2.4.1",
          "Bestanden"
        ],
        [
          "iPhone 15",
          "2.4.0",
          "Offen"
        ]
      ]
    },
    {
      "type": "quote",
      "text": "Die Freigabe wartet auf den zweiten Test."
    },
    {
      "type": "heading",
      "level": 3,
      "text": "Test wiederholen"
    },
    {
      "type": "orderedList",
      "start": 3,
      "items": [
        "Testgerät verbinden.",
        "Prüflauf starten."
      ]
    },
    {
      "type": "code",
      "text": "npm run test:mobile -- --device ios"
    }
  ]
}
```

### Fallmatrix und Gegenproben

| Fall | Eingabe oder Aktion | Erwartung |
|---|---|---|
| B | Nur „iPhone 15“ markieren, dann separat „Ganze Tabelle auswählen“ und abbrechen bzw. bestätigen | Erst nur die Wörter, nach Abbruch dieselbe Auswahl, nach Bestätigung vollständige Tabelle ohne sonstige Seite. |
| C | Leere Auswahl, Textfeld ohne HTML, aktiver Unterframe und inaktive Markierung im Hauptframe, gesperrte Seite | Null Aktionen ohne verwertbare Markierung. Sonst nur erlaubte Auswahl oder expliziter Fehler. Kein fremder Frame. |
| D | Leerzellen, Pipes, mehrzeilige und verbundene Zellen, verschachtelte Liste ab 7, Häkchen, Zeilenumbrüche, diverse Linkziele | Zuordnung bleibt erkennbar. Keine erfundenen Spalten oder Duplikate. Bei nicht darstellbarer Struktur verlustarme Darstellung mit Hinweis. |
| E | Bereits formatiertes Markdown, dreifache Backticks im Code, Leerzeilen, Tabs, wörtliche HTML-Zeichen, reiner Text ohne Titel | Richtiger Modus, passender Codezaun, keine entfernten Einzüge oder erfundene Gliederung. |
| F | Mehrseitige Tabelle, überhohe Zeile, 400 Zeichen ohne Leerzeichen, langer Code und mehrsprachiges Muster | Druck und Textprüfung bestehen. Keine abgeschnittenen Zeilen, keine leeren Kästchen ohne Meldung, sichere Alternative bei fehlender Abdeckung. |
| G | Relative Links, Link ohne Basis, aktive Fremdinhalte im Quellfragment, externer Bildverweis, Quelle mit Parametern | Sichere Lesefassung öffnet offline. Keine aktiven Fremdinhalte. Quelle nur wie konfiguriert. Code bleibt bei expliziter Rohwahl Text. |
| H | Verweigerte Berechtigung, Rendererfehler, unterbrochener Download, Abbruch, Worker-Neustart, Tabwechsel, wiederholte Aktion | Kein falscher Erfolg, keine zweite Ausgabe durch automatische Wiederholung, keine Inhaltsreste außerhalb der zulässigen Lebensdauer. |
| J | Gültige Daten unten, außerdem `null`, `false`, `[]`, `{}`, Strings und die Fehlerfälle `{bad}`, `[1,]` sowie leere Eingabe | Gültige Daten nur außerhalb von Strings neu einrücken. Ungültig ergibt Fehler ohne Datei. Expliziter Dokumentmodus verarbeitet ausgewählten Text separat. |
| K | Altprofil, deaktivierte Menüs, benutzerdefinierte Kürzel, lange Titel, Umlaut, reservierter Dateiname, Pfadgrenzen, DE/EN, RTL | Keine überschriebenen Vorgaben, sichere relative Pfade, Tastaturbedienung und gleiche Handlungsoptionen. |
| L | Clips von drei Testhosts, Reihenfolge ändern, einen löschen, Speichergrenze und Neustart erzwingen | Nur ausdrücklich gewählte Clips der aktuellen Sitzung und passende Quellen enthalten. Kein unbemerkter Verlust. |

**J · Absichtlich doppelte Schlüssel.** Prüfe zusätzlich zum Parse-Erfolg die Roh-Token. Ein Vergleich von bereits geparsten Objekten reicht nicht aus.

```json
{"id":9007199254740993,"wert":1.2300e+4,"minus":-0,"text":"a  b\\nc","k":1,"k":2}
```

### V1 · Vorhandene Prüfsuiten

Im Repository-Stamm ausführen. Für jeden Lauf Commit und Arbeitsbaum notieren. Die CI der Ausgangsrevision verwendet Node 20. Prüfe bei neuerem HEAD zunächst die tatsächlichen Befehle. Die folgenden Blöcke in einer dedizierten Bash-Sitzung ausführen.

```bash
set -euo pipefail
git status --short --branch
git rev-parse HEAD
node --version
node scripts/validate-extension.cjs
node scripts/detection-check.js
node scripts/flas-6-contract-test.cjs
node scripts/v3-features-test.cjs
node scripts/format-quality-test.cjs
git diff --check
```

Alle vorhandenen Tests brauchen Exitcode 0. Die beobachteten Testzahlen sind eine Baseline. Beim Refactoring gegebenenfalls Tests von Quelltextmustern auf dieselben produktiven Schnittstellen umstellen. Keine geschwächten Assertions und keine still entfernten Testfälle.

### V2 · Genau das gebaute Artefakt prüfen

In einem isolierten Checkout bauen. Das vorhandene Buildskript überschreibt die gleichnamige generierte ZIP-Datei. Deshalb keine fremden oder bisherigen Release-Artefakte im Arbeitspfad belassen. Pro geprüftem Kandidaten einmal ausführen und denselben entpackten Ordner für V3 verwenden.

```bash
bash scripts/build-zip.sh
version="$(node -p "require('./manifest.json').version")"
artifact="FlashDoc-v${version}.zip"
test -s "$artifact"
shasum -a 256 "$artifact"
export FD_CHECK_DIR="$(mktemp -d)"
unzip -q "$artifact" -d "$FD_CHECK_DIR"
node scripts/validate-extension.cjs "$FD_CHECK_DIR"
```

Die spätere CI muss diesen Ordner in allen Browser-Schritten verfügbar machen. Report, ZIP und Hash zusammen aufbewahren. Einen geänderten Build erneut vollständig prüfen. Der Paketcheck allein weist keine Funktion im Browser nach.

### V3 · Chromium und tatsächliche Downloads

Die vorhandenen Skripte suchen Playwright lokal oder über `FLASHDOC_PW_ROOT`. Bei fehlender Umgebung die im geprüften Workflow festgelegte Playwright-Version und zugehörige Browserinstallation aus der autorisierten Entwicklungsumgebung verwenden. Installation außerhalb des Produktpakets halten. Von einem Testprofil mit leerem Downloadordner und synthetischen Testseiten ausgehen.

```bash
test -n "${FD_CHECK_DIR:?Zuerst V2 ausführen}"
node scripts/e2e-smoke.mjs "$FD_CHECK_DIR"
node scripts/flas-6-e2e.mjs "$FD_CHECK_DIR"
```

Ergänze die bestehende Suite um den realen Downloadabschluss und das unabhängige Lesen der gespeicherten Dateien. Die bisherige FLAS-6-Suite ruft unter anderem den Kontextmenü-Handler direkt auf. Für die native Menüabnahme separat eine markierte Testseite im geladenen Kandidaten mit echtem Rechtsklick bedienen. Falls das im automatisierten Browser nicht möglich ist, den nativen Fall als offen ausweisen und den manuellen Ablauf mit Version und erwartetem Ergebnis dokumentieren.

| Weg | Mindestprobe |
|---|---|
| Rechtsklick | A und B, alle vier Dokumentformate, Daten-JSON mit J, je eine reale Datei je Befehl. |
| Tastatur | A und B für konfigurierte Formate. Smart Save, TXT, MD und PDF mit passendem Ziel prüfen. Keine nicht vorhandenen Befehle voraussetzen. |
| Popup, Floating UI, Repeat | MD und PDF, weitere dort verfügbare Formate. Für Repeat zwischen zwei Befehlen von A nach B wechseln. |
| Clipboard ab I11 | Echtes Rücklesen, verweigerte Berechtigung, keine Datei. Jeweils deutsche und englische Steuerung kontrollieren. |

### V4 · Neue inhaltliche Prüfungen

Lege ausführbare Tests für die jeweiligen Formatkriterien an. Vorgeschlagene neue Einstiegspunkte sind `scripts/export-contract-test.cjs` und `scripts/export-artifact-e2e.mjs`. Vor Anlage die vorhandenen Suiten auf Wiederverwendung prüfen. Falls neue Skripte angelegt werden, sind die Zielbefehle `node scripts/export-contract-test.cjs` und `node scripts/export-artifact-e2e.mjs "$FD_CHECK_DIR"`. Beide in die CI aufnehmen oder die tatsächlich gewählten Ersatzbefehle dokumentieren. Diese beiden Skripte sind keine Behauptung über den Ausgangsstand.

- **MD** · GFM-Testparser als Entwicklungsabhängigkeit oder gleichwertige unabhängige Prüfung. Tabellendaten, Listenstart, Codeinhalt und Links strukturell vergleichen.
- **PDF** · Mit unabhängiger PDF-Bibliothek Text, Positionen und Link-Annotationen lesen. Seiten zusätzlich rendern. Optional bei vorhandenen Poppler-Werkzeugen mit `pdftotext -layout` und `pdftoppm -png`. Überschriften, bedruckbaren Bereich, Umbrüche und Glyphen ansehen.
- **HTML** · Im frischen Profil mit blockiertem externem Netz öffnen, versuchte Requests mitzählen. Tabellen, Linkziele, Listenstart, sichtbaren Text, Tastatur und Druckansicht prüfen.
- **JSON** · Daten mit unabhängigem Parser und Tokenvergleich prüfen. Dokumente gegen das tatsächlich gelieferte Schema validieren. Fehlerfälle müssen vor Anlage einer falschen Datei abbrechen.
- **Regression** · DOCX-Inhalte und Listendefinitionen im entpackten Dokument, Label-Abmessungen, bestehende TXT-Struktur, Rohcode und mindestens eine benutzerdefinierte Kategorie prüfen. Änderungen an gemeinsamem Code dürfen keine Dateiformate still entwerten.

### V5 · Datenschutz, Bedienung und Laufzeit

- Synthetische Kontrollmarker in Text, Titel, URL und Nachbarbereich setzen. Console, Storage, Sync, automatisch ausgelöste Netzanforderungen und den tatsächlich gespeicherten Inhalt untersuchen. Privacy-Modi off, on und smart mit erlaubter und blockierter Testseite vergleichen.
- Fokusreihenfolge, Escape, Tab, Enter, sichtbaren Fokus, 200 % Zoom, Kontrast, reduzierte Bewegung und Screenreader-Rückmeldung kontrollieren. Automatisierte und manuelle Prüfungen getrennt ausweisen.
- Als Vergleichsvorschlag kurze Notiz, 100 Tabellenzeilen und 1.000 Tabellenzeilen auf gleichem Gerät mit identischer Eingabe vor und nach der Änderung messen. Je fünf Wiederholungen, Messpunkt von der Aktion bis zur Download-Annahme und zum Abschluss getrennt, Median und langsamsten Lauf dokumentieren. Downloadgröße und Paketgröße mitführen. Keine stillen Kürzungen. Unerwartete Verlangsamungen vor Abnahme untersuchen. Es liegt kein bestätigtes Zeitbudget vor.

### V6 · Nutzertest ohne laufendes Journal

Bereite vier Aufgaben mit gleichwertigen Varianten in wechselnder Reihenfolge vor. Keine Personen selbstständig anschreiben. Verwende freigegebene Beobachtungen. Ben muss keine täglichen Einträge führen.

1. Im PDF die iPhone-Version und den offenen Prüfschritt finden.
2. Die Tabelle als Markdown in eine GFM-fähige Zielansicht übernehmen.
3. Das HTML offline öffnen und den Abschnitt „Test wiederholen“ finden.
4. Eine gültige Datenauswahl weiterverarbeiten und aus einem Dokument-JSON die zweite Zeile entnehmen.

Erfolg je Aufgabe bedeutet richtiges Ergebnis ohne Reparatur an Inhalt, Struktur oder Format. Freiwilliges Umgestalten getrennt erfassen. Abbrüche aufgrund des Produkts sind Misserfolge. Vorher festgelegte ungültige Versuche mit Gründen separat zählen. Ohne Daten bleibt die Quote unbekannt. Für Vorlagen muss ein wiederkehrender Bedarf an unterschiedlichen Layouts beobachtet sein. Für Sessions muss das Zusammenführen mehrerer Quellen wiederholt als eigener Aufwand sichtbar werden. Andernfalls bleiben die jeweiligen Stories zurückgestellt.

## Rollback and safety

Pro Teilschritt einen isolierten, nachvollziehbaren Diff vorsehen. Bei Fehlern den kleinsten betroffenen Pfad isolieren und die letzte nachgewiesene sichere Variante erneut prüfen. Keine fremden Änderungen verwerfen. Vor einer Migration synthetisches Altprofil testen, unbekannte Einstellungen erhalten und keine Auswahltexte zur Sicherung in zusätzliche Speicher kopieren. Einen riskanten alten Pfad nur bei nachgewiesener Sicherheit wieder aktivieren. Bei bereits erstellten Commits nur die eigenen Änderungen über den vorgesehenen Review-Prozess rückgängig machen.

## Execution handoff

**Startanweisung für Claude Code**

> Lies diesen Auftrag vollständig und prüfe die Repository-Regeln. Starte mit I00 im FlashDoc-Checkout. Vergleiche HEAD mit dem Referenzcommit, sichere die Baseline und reproduziere FLAS-26. Arbeite die Iterationen in Reihenfolge mit WIP 1 ab. Liefere nach jeder Iteration den Nachweis unten und setze bei bestandenen Voraussetzungen selbstständig fort. Halte an der kleinsten tatsächlich blockierten Grenze an. Verwechsle die Referenzdateien nie mit erzeugten Ergebnissen. Veröffentliche nichts.

**Je Iteration protokollieren**

| Feld | Inhalt |
|---|---|
| Zuordnung | Iteration, Ticket, betroffene Akzeptanzkriterien und Revision mit Arbeitsbaumstatus |
| Vorher | Testfall und beobachteter Fehler oder belegte vorhandene Funktion |
| Änderung | Geänderte Dateien, wesentliche Entscheidung und Rückweg |
| Nachher | Exakte Befehle, Exitcodes, tatsächliche Ergebnisse, Gegenproben, nicht ausgeführte Prüfungen |
| Artefakte | Beispielausgaben, Vergleich, Browser-Version, ZIP-Hash, bei Bedarf Screenshot oder Seitenbild |
| Evidenz | fake-only / conceptual, unit-only, integration, real-boundary-smoke, production-observed oder user-confirmed. Keine automatische Hochstufung. |
| Entscheidung | PASS, FAIL, BLOCKED oder DEFERRED je Kriterium. Offene Punkte und genau der nächste Schritt. |

Nutze bei erlaubten Commits einen isolierten Arbeitszweig und kleine zusammenhängende Änderungen mit Ticketbezug. Erzeuge ohne Schreibbefugnis einen einspielbaren Diff und Evidenzbericht. Kein direkter Commit auf main. Synchronisiere in Jira nur belegte Fortschritte, sofern autorisiert. Einen Statuswechsel erst bei vollständiger ursprünglicher und ergänzter Abnahme vornehmen. Bei fehlendem Jira-Zugriff einen kopierfertigen Bericht liefern. Kein Release durch diesen Auftrag.

**Lieferumfang je Meilenstein** umfasst umgesetzte Änderungen, Testfälle und Ergebnisse, exemplarische Ausgabedateien, reproduzierbares Paket mit Hash, aktualisierte Betriebs- und Nutzungshinweise und eine Liste fehlender Nachweise. Für bedingte Ausbauaufgaben genügt bei fehlendem Bedarf ein dokumentierter Rückstellungsgrund. Ein offener Nutzertest bleibt offen.

## Plausibility and truth self-check

- **Zielumfang** · 2505 von höchstens 3.999 Zeichen im Zielblock.
- **Quellen** · Repository, Jira, historisches Audit und lokal ausgeführte Prüfungen sind getrennt. Layoutentscheidungen und Nutzwertannahmen sind kenntlich gemacht.
- **Stärkster Einwand** · Ein Modellumbau könnte den konkreten Tabellenfehler unnötig verzögern. Deshalb zuerst den konkreten Dateiverlust belegen und nur die benötigten Blocktypen schrittweise erweitern.
- **Fehlerkette** · Eine zu breite Auswahl kann Nachbartext ins Modell bringen und anschließend in alle Formate kopieren. Gegenmittel sind Teilmarkierung, Kontrollwörter und die getrennte, sichtbare Erweiterungsaktion.
- **Verzerrungsrisiko** · Grüne Quelltexttests und schöne Muster können reale Fehler verdecken. Deshalb müssen tatsächliche Dateien neu gelesen und sichtbare Ergebnisse kontrolliert werden.
- **Ausführungsstand** · I00 ist startklar. Die Implementierung und alle künftigen Abnahmen sind offen. Die fehlende Browserlaufzeit der Planungsumgebung ist kein Beleg für den Zustand des späteren Claude-Code-Checkouts.
