# Antworten für das Entwickler-Dashboard, FlashDoc 3.3

Stand: 1. Januar 2027. Alles in einem Codeblock ist zum Einfügen, auf Englisch, weil die Prüfung bei Google international arbeitet. Die Reihenfolge folgt den Reitern im Dashboard: Package, Store Listing, Privacy, Distribution, Test instructions. Das Dashboard selbst war für diesen Text nicht einsehbar. Beschriftungen können abweichen.

Dashboard: https://chrome.google.com/webstore/devconsole

## Gelesene Regeln

Alle Seiten am 1. Januar 2027 geöffnet, in Klammern der Stand laut Google.

- https://developer.chrome.com/docs/webstore/cws-dashboard-listing (2020-12-07)
- https://developer.chrome.com/docs/webstore/cws-dashboard-privacy (2020-06-12)
- https://developer.chrome.com/docs/webstore/program-policies/policies (2025-05-22)
- https://developer.chrome.com/docs/webstore/program-policies/limited-use (2022-11-01)
- https://developer.chrome.com/docs/webstore/program-policies/user-data-faq
- https://developer.chrome.com/blog/cws-policy-updates-2026 (2026-07-01, gilt seit 2026-08-01)
- https://developer.chrome.com/docs/webstore/troubleshooting
- https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code
- https://developer.chrome.com/docs/extensions/reference/permissions-list
- https://developer.chrome.com/docs/webstore/update (2020-12-03) und https://developer.chrome.com/docs/webstore/review-process (2021-12-10)

## Vor dem Hochladen

1. **Nur die ZIP hochladen, deren Prüfsumme im Protokoll steht** (`PROTOKOLL.md`, Abschnitt „Version 3.3“). Die neue Kurzbeschreibung ist darin. Eine tote Skriptadresse in der PDF-Bibliothek und die unnötige Berechtigung `activeTab` sind entfernt, beides waren mögliche Ablehnungsgründe.
2. **Datenschutzseite kurz öffnen:** https://dyai2025.github.io/FlashDoc/privacy/ . Dort muss der Abschnitt „Chrome Web Store rules“ stehen. Google vergleicht Formular, Datenschutzseite und Verhalten der Erweiterung. Die Seite kommt aus `privacy/index.html` und wird mit jedem Merge in `main` von GitHub Pages veröffentlicht.
3. **Alte Seite, kein Hindernis für das Hochladen:** `https://flashdoc.machinetool.site/privacy/` zeigt noch den Text vom Dezember 2024. Sobald der Zugang zum Vercel-Projekt da ist, dort `datenschutz-website.html` einsetzen oder auf die neue Adresse weiterleiten.

## 1. Reiter „Package“

„Upload new package“ wählen und die ZIP-Datei von 3.3 hochladen. Die Versionsnummer muss höher sein als 3.2. Das ist sie.

Was sich gegenüber der veröffentlichten 3.2 ändert (verglichen mit dem Paket aus dem Store):

| | 3.2 | 3.3 |
|---|---|---|
| Berechtigungen | contextMenus, downloads, storage, notifications, scripting, **activeTab**, **tabs** | contextMenus, downloads, storage, notifications, scripting, **offscreen** |
| Zugriff auf Websites | `<all_urls>` | `<all_urls>` |
| Mindestversion | keine | Chrome 109 |
| Sprachen im Paket | keine | 7 |

## 2. Reiter „Store Listing“

Alle Texte stehen in `STORE_LISTING_COPY.md`.

| Feld | Eintrag |
|---|---|
| Title, Summary | kommen aus dem Paket, hier nur kontrollieren |
| Language | English als Standard |
| Description, English | „Detailed description, English“ |
| Description, Deutsch | in der Sprachliste oben „German“ wählen, dann „Ausführliche Beschreibung, Deutsch“. Die Auswahl gibt es erst nach dem Hochladen, weil 3.3 erstmals Sprachordner mitbringt |
| Weitere Sprachen | es, fr, he, ja, zh_CN: keine eigene Beschreibung eintragen. Es gibt noch keinen geprüften Text |
| Category | Tools (wie bisher) |
| Store icon | 128 × 128 Pixel |
| Screenshots | fünf Stück, 1280 × 800 Pixel. Die alten entfernen, sie zeigen Version 3.2 oder älter |
| Promo video | YouTube-Adresse des Demovideos, dieselbe für beide Einträge (das Video ist englisch, ohne Sprecher) |
| Small promo tile | 440 × 280 Pixel |
| Marquee promo tile | 1400 × 560 Pixel, freiwillig |
| Official URL | machinetool.site (wie bisher bestätigt) |
| Homepage URL | `https://flashdoc.machinetool.site/` |
| Support URL | `https://github.com/DYAI2025/FlashDoc/issues`, sofern du dort antworten willst |
| Mature content | nein |

## 3. Reiter „Privacy“

### Single purpose

```
FlashDoc turns the text a user has marked on a web page into a file, or a copy on the clipboard, in the format the user chooses. All functions serve this purpose: choosing the format, adjusting the selection, naming the file and adding an optional source line or note.
```

### Begründung je Berechtigung

**contextMenus**

```
Adds the FlashDoc entries to the right-click menu. They appear only when text is marked. They are one of the main ways to choose a format or a copy action.
```

**downloads**

```
Saves the file the user asked for to the Downloads folder. FlashDoc also follows the state of its own downloads, so that it reports "saved" only after Chrome has finished the file, and can offer another way if the save fails. It asks Chrome which downloads are still running, to know when its hidden page can be closed. Downloads that FlashDoc did not start are ignored and not stored.
```

**storage**

```
Stores the user's settings (folder, file name pattern, menu entries, shortcuts, privacy mode and the address patterns the user enters for it) in chrome.storage.sync. Stores counts of saved files and formats, and the time, format and shortcut word of the last action in chrome.storage.local. Marked text, file contents and the addresses of visited pages are not stored.
```

**notifications**

```
Shows a short message after a save or copy, for example that the file is ready or why it failed. The user can switch these messages off in the settings.
```

**scripting**

```
Registers the script that reads marked text as soon as it is marked, to suggest a format and show the save button beside it. Also used to read the marked text again when the user starts an action, and to open FlashDoc's small panels (failed save, expand selection, context for AI tools) and the clipboard helper only when they are needed. All scripts are part of the package.
```

**offscreen**

```
A service worker cannot create a blob address. FlashDoc therefore holds a new file in its own hidden page (reason: BLOBS) until Chrome has saved it, and then closes the page. Without this, the whole content of each file would appear as a data address in Chrome's download list. The page has no access to websites and shows nothing.
```

**Host permissions (`<all_urls>`)**

```
Users mark text on any website, so FlashDoc cannot name the sites in advance. The access is needed to show the save button beside the marked text and to read that text with its structure (headings, tables, links), also inside frames. Text around the selection is read only when the user asks for it with "Expand selection" or "AI context". Nothing is sent to a server. In privacy mode "always on", FlashDoc does not run on pages until the user activates it; in "smart" mode the user excludes websites by pattern.
```

### Remote code

Antwort: **No, I am not using remote code.**

Falls ein Textfeld erscheint:

```
All code is in the package. The only requests made by FlashDoc's own code load fonts from the package itself.
```

Geprüft: kein `eval` im eigenen Code, `importScripts` nur mit Dateien aus dem Paket, einziges `fetch` auf die mitgelieferten Schriften, kein Skript von fremden Adressen. Die tote Adresse in `lib/jspdf.umd.min.js` ist entfernt, `scripts/validate-extension.cjs` prüft das.

### Data usage, Kästchen

„Collect“ klingt nach Übertragung. Google verlangt Offenheit aber auch dann, wenn Daten nur auf dem Gerät verarbeitet werden. Deshalb mein Vorschlag: **nur „Website content“ ankreuzen.**

| Kästchen | Ankreuzen | Grund aus dem Code |
|---|---|---|
| Personally identifiable information | nein | FlashDoc fragt keine Namen oder Adressen ab |
| Health information | nein | wird nicht gezielt verarbeitet |
| Financial and payment information | nein | wird nicht gezielt verarbeitet |
| Authentication information | nein | keine Anmeldung; Zugangsdaten werden aus der Quellenadresse entfernt |
| Personal communications | nein | FlashDoc ist nicht auf E-Mails oder Chats ausgerichtet; markiert der Nutzer dort etwas, ist das Website-Inhalt |
| Location | nein | wird nicht gelesen |
| Web history | nein | es gibt keine Liste besuchter Seiten. Titel und Adresse einer Seite kommen nur auf Wunsch in die Datei des Nutzers |
| User activity | nein | keine Aufzeichnung von Klicks oder Tasten. Gezählt werden nur gespeicherte Dateien und Formate, nur auf dem Gerät |
| **Website content** | **ja** | FlashDoc liest den markierten Text, sobald er markiert ist, um den Button mit passendem Format zu zeigen, und verarbeitet ihn zur Datei |

Folge: Im Store steht heute, dass FlashDoc keine Daten erhebt oder nutzt. Mit dem Kreuz ändert sich dieser Hinweis und nennt Website-Inhalte. Das ist die vorsichtige, offene Antwort. Entscheiden musst du.

Darunter **alle drei Erklärungen** ankreuzen. Sie stimmen mit dem Code überein, weil FlashDoc nichts überträgt:

- I do not sell user data to third parties
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

Wortlaut nach dem Bild in der Anleitung von Google. Im Dashboard kann er leicht abweichen.

### Privacy policy URL

```
https://dyai2025.github.io/FlashDoc/privacy/
```

Das ersetzt die bisherige Adresse auf machinetool.site. Die Erklärung zu „Limited Use“, die Google auf einer Website der Erweiterung verlangt, steht auf der neuen Seite.

## 4. Reiter „Distribution“

Nichts ändern: kostenlos, öffentlich, Regionen wie bisher. Die Händlerangaben (Name, Anschrift, E-Mail, Telefon) sind im Store sichtbar. Prüfe, ob sie noch stimmen.

## 5. Reiter „Test instructions“

Der Reiter ist für Zugangsdaten gedacht. FlashDoc braucht keine. Ein kurzer Ablauf hilft trotzdem:

```
No account is needed.
1. Open any article page with a table and a few links. Mark a part that contains both.
2. Use the button beside the selection, or right-click > FlashDoc > Save as Markdown or PDF. The file appears in Downloads/FlashDocs/md or Downloads/FlashDocs/pdf.
3. Right-click > FlashDoc > More formats > AI context with note: shows which part of the page is added. Nothing is sent; the result goes to the clipboard or a file.
4. offscreen: after a save, open chrome://downloads. The entry has a blob address and not the content of the file.
5. Options > Privacy mode: with "always on", FlashDoc shows no button until it is activated in the popup.
```

## 6. Absenden

1. Jeden Reiter speichern, bis das Dashboard keine fehlenden Angaben mehr meldet.
2. „Submit for review“ wählen.
3. Im Fenster entscheiden, ob die Version nach der Prüfung von selbst erscheint. Ohne Haken bleibt sie liegen, und du veröffentlichst sie innerhalb von 30 Tagen selbst. Das passt, wenn Video, Website und Ankündigung am selben Tag erscheinen sollen.
4. Bestätigen.

## 7. Was danach passiert

- **Bis zur Freigabe bleibt 3.2 im Store.** Eine Ablehnung ändert daran normalerweise nichts. Findet Google denselben Verstoß aber auch in 3.2, kann auch die veröffentlichte Version geprüft und entfernt werden.
- **Dauer:** nach Angaben von Google meist wenige Tage, manchmal einige Wochen. Zugriff auf alle Websites und viel geänderter Code verlängern die Prüfung. Beides trifft hier zu. Nach drei Wochen ohne Antwort kannst du den Support anschreiben.
- **Ablehnung:** kommt per E-Mail mit Grund und Kennwort, zum Beispiel „Blue Argon“ für nachgeladenen Code oder „Purple Potassium“ für zu viele Berechtigungen. Du kannst nachbessern und neu einreichen oder Widerspruch einlegen.
- **Zurückziehen:** solange geprüft wird, über „Cancel review“.
- **Nutzer mit 3.2:** Chrome aktualisiert von selbst. Chrome schaltet eine Erweiterung nur dann bis zur Zustimmung ab, wenn eine neue Berechtigung eine neue Warnung auslöst. `offscreen` hat keine Warnung, der Zugriff auf alle Websites bestand schon, und `tabs` fällt weg. Es ist also keine Nachfrage zu erwarten.
- **Nutzer mit Chrome 108 oder älter** bekommen das Update nicht und behalten 3.2, ohne Hinweis von Chrome.
- **Nach der Freigabe:** Eintrag in Englisch und Deutsch ansehen, 3.3 aus dem Store in einem frischen Profil installieren, einmal als PDF speichern.
- **Fehler nach der Freigabe:** Das Dashboard bietet ein Zurücksetzen auf die vorige Version an. 3.2 erscheint dann unter einer neuen, höheren Versionsnummer, ohne neue Prüfung. Die nächste eigene Version braucht eine noch höhere Nummer.
