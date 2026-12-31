# FlashDoc – Exportqualität

Arbeitsauftrag für Claude Code, Fassung 1 vom 31.12.2026.

## Start

1. [FlashDoc-Claude-Code.md](FlashDoc-Claude-Code.md) vollständig lesen. Bei I00 beginnen, WIP = 1.
2. [FlashDoc-Vergleich.pdf](FlashDoc-Vergleich.pdf) ansehen. Die linke Seite zeigt die beobachtete alte PDF-Ausgabe, die rechte Seite den gewünschten Layoutentwurf. Seite 2 zeigt eine Menüskizze.
3. [Referenz-Eingabe](examples/input-selection.html) und die vier Zielmuster für eigene Regressionstests verwenden.

| Ausgabe | Referenz |
| --- | --- |
| PDF | [Release-Check.pdf](examples/Release-Check.pdf) |
| Markdown | [Release-Check.md](examples/Release-Check.md) |
| HTML | [Release-Check.html](examples/Release-Check.html) |
| JSON | [Release-Check.json](examples/Release-Check.json) |

Alle vier Zielmuster sind auch zusammen in [FlashDoc-Beispiele.zip](FlashDoc-Beispiele.zip) enthalten. Die ausgepackten Dateien sind byteidentisch mit ihren ZIP-Einträgen. Der Eingabeausschnitt stammt aus dem Implementierungsauftrag.

**Evidenzgrenze:** Die Zielmuster sind separat erstellte Gestaltungsvorschläge mit synthetischen Testdaten. Eigene Ausgaben aus dem Extension-Code sind für die Abnahme zu erzeugen. Der Vergleich dokumentiert den reproduzierten alten Export vom Referenzstand `33bbc50`. Die Browserabnahme steht aus. Keine Store-Veröffentlichung durch diesen Auftrag.

[Jira FLAS-16](https://dyai2026.atlassian.net/browse/FLAS-16) und [FLAS-26](https://dyai2026.atlassian.net/browse/FLAS-26) verknüpfen die Umsetzung und die gemeinsame Regression.
