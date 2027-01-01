# Nutzertest: Sind die Exporte ohne Nacharbeit brauchbar?

**Stand 31.12.2026: vorbereitet, noch nicht durchgeführt.** Es gibt null Versuche. Jede Erfolgsquote ist deshalb unbekannt. Gehört zu FLAS-34 (Iteration I14).

Die Frage: Kommen Menschen mit den Dateien der neuen Fassung ohne Nacharbeit ans Ziel, und besser als mit der alten? Automatische Prüfungen können das nicht beantworten.

## Was bereitliegt

- `material/blau` und `material/gruen`: echte Dateien aus zwei Fassungen von FlashDoc, im Browser erzeugt aus derselben Markierung, je in zwei gleichwertigen Varianten
- `ergebnisse.csv`: leere Tabelle für die Beobachtungen
- `auswertung.mjs`: rechnet die Quoten nach den Regeln unten

Alle Inhalte sind erfunden. Welche Farbe welche Fassung ist, steht am Ende und wird den Testpersonen nicht gesagt.

## Ablauf je Person

Freiwillig, nach mündlicher Zustimmung, jederzeit abbrechbar. Kein Ton, kein Video, kein Name.

1. Eine Testreihe vergeben: T1, T2 und so weiter.
2. Reihenfolge nach dieser Tabelle. So gleichen sich Übung und Variante aus.

| Testreihe | Zuerst | Danach |
|---|---|---|
| T1, T5, T9 | blau, Variante 1 | gruen, Variante 2 |
| T2, T6, T10 | gruen, Variante 1 | blau, Variante 2 |
| T3, T7, T11 | blau, Variante 2 | gruen, Variante 1 |
| T4, T8, T12 | gruen, Variante 2 | blau, Variante 1 |

3. Je Aufgabe den Satz vorlesen, Datei geben, Zeit nehmen. Nicht helfen.
4. Je Aufgabe eine Zeile in `ergebnisse.csv`. Mehr wird nicht notiert.

## Aufgaben

| Nr. | Format | Aufgabe | Richtig bei Variante 1 | Richtig bei Variante 2 |
|---|---|---|---|---|
| 1 | pdf | „Öffne `bericht.pdf`. Welche Version hat das Gerät, dessen Prüfung noch offen ist?“ | iPhone 15, Version 2.4.0 | Scanner Süd, Version 5.0.9 |
| 2 | md | „Übernimm die Tabelle aus `bericht.md` in dieses Feld, sodass sie dort als Tabelle erscheint.“ Feld: ein Kommentar bei GitHub in der Vorschau, nicht absenden | Tabelle mit 3 Spalten und 2 Datenzeilen | ebenso |
| 3 | html | „Schalte das WLAN aus, öffne `bericht.html` und lies vor, was als Erstes wiederholt werden soll.“ | „Testgerät verbinden.“ unter „Test wiederholen“ | „Scanner anschließen.“ unter „Prüfung wiederholen“ |
| 4a | json | „Lies `daten.json` mit deinem üblichen Werkzeug ein und nenne den Namen des zweiten Geräts.“ | iPhone 15 | Scanner Süd |
| 4b | json-dokument | „Hole aus `dokument.json` die zweite Datenzeile der Tabelle.“ | iPhone 15, 2.4.0, Offen | Scanner Süd, 5.0.9, Offen |

4a und 4b sind nur für Personen gedacht, die mit JSON arbeiten. Dokument-JSON gibt es nur in einer Fassung, ein Vergleich entfällt dort.

## Was wie zählt

| Ergebnis | Bedeutung |
|---|---|
| `erfolg` | Richtig, ohne Inhalt, Struktur oder Format zu reparieren |
| `nacharbeit` | Richtig, aber etwas musste repariert werden. In `korrektur` kurz nennen, was. Freiwilliges Verschönern zählt nicht |
| `fehlschlag` | Falsch, aufgegeben oder länger als 3 Minuten |
| `abbruch_produkt` | Datei fehlt, öffnet nicht oder ist beschädigt. Zählt als Misserfolg |
| `nicht_auswertbar` | Störung von außen oder Aufgabe falsch vorgelesen. Der Grund ist Pflicht |

Quote je Format und Fassung = `erfolg` geteilt durch alle auswertbaren Versuche. Nur der erste auswertbare Versuch je Person, Fassung und Aufgabe zählt. Ohne auswertbaren Versuch steht dort „unbekannt“, nie 0 % oder 100 %.

```bash
node docs/plans/2026-12-31-flashdoc-export-quality/nutzertest/auswertung.mjs
```

## Entscheidung, vorab festgelegt

Vorschlag, noch nicht von Ben bestätigt. Fünf Personen reichen für grobe Mängel, nicht für genaue Prozentwerte.

- **Erfolgssignal:** Bei 5 Personen gelingen Aufgabe 1 bis 3 mit der neuen Fassung je mindestens 4 von 5 Mal ohne Nacharbeit, und nie seltener als mit der alten.
- **Lernsignal:** Dieselbe Nacharbeit tritt bei 2 Personen auf. Dann ein Ticket mit genau diesem Fall.
- **Stoppsignal:** Bis 28.02.2027 liegt die neue Fassung in keinem Format vorn, oder es kamen keine 5 Tests zustande. Dann kein weiterer Ausbau der Formate.

## Zwei Fragen am Schluss

Sie entscheiden über FLAS-33 (Layoutvorlagen) und FLAS-21 (Sammlungen). Nur Strichliste, keine Zitate.

1. „Wofür hast du zuletzt etwas aus dem Web gespeichert?“ Layouts erst beginnen, wenn mindestens 2 von 5 zwei verschiedene Lesezwecke nennen, für die dieselbe Darstellung nicht passte.
2. „Wie viele Seiten waren es, und wie kamen sie zusammen?“ Sammlungen erst beginnen, wenn mindestens 2 von 5 das Zusammenführen mehrerer Seiten als wiederkehrende eigene Arbeit beschreiben.

## Nur für die Testleitung

<details><summary>Welche Farbe ist welche Fassung?</summary>

`blau` ist die Fassung vor dieser Arbeit (Referenzstand von I00). `gruen` ist die neue Fassung. Beide wurden am 31.12.2026 mit Chromium aus dem entpackten Paket erzeugt.

</details>
