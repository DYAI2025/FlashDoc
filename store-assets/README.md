# Store-Material für FlashDoc 3.3

| Datei | Zweck |
|---|---|
| [`STORE_LISTING_COPY.md`](STORE_LISTING_COPY.md) | Texte für den Eintrag im Chrome Web Store und für YouTube, Englisch und Deutsch |
| [`DASHBOARD_ANTWORTEN.md`](DASHBOARD_ANTWORTEN.md) | Schritt für Schritt durch das Entwickler-Dashboard, mit allen Begründungen |
| `images/` | fünf Screenshots, kleine Kachel, große Kachel |
| `source/` | Quelltext für Bilder, Musik und Video |

Das Video (25 MB) und die Fassung der Datenschutzseite für machinetool.site (enthält eine Anschrift) liegen nicht im Repository, der Eigentümer hat beide Dateien. `source/make.sh` baut es neu, ebenso alle Bilder:

```bash
store-assets/source/make.sh <entpacktes-zip> <neuer-ordner>
```

Alle Ansichten der Erweiterung, das PDF und der KI-Kontext sind echte Ausgaben von FlashDoc. Die Webseite „Orbit Notes“ ist eine Beispielseite. Weltraum und Musik sind berechnet, ohne fremdes Material. Der KI-Text ist im Bild gekürzt.

`ASSET_GUIDELINES.md`, `promotional/`, `screenshots/` und `video/` beschreiben Version 3.1 und sind überholt.
