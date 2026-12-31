## Release-Check für die mobile App

Vor der Freigabe prüfen wir **zwei Geräte**. Die Kriterien stehen im [Testleitfaden](https://example.org/leitfaden).

| Gerät | Version | Ergebnis |
| --- | --- | --- |
| Pixel 8 | 2.4.1 | Bestanden |
| iPhone 15 | 2.4.0 | Offen |

> Die Freigabe wartet auf den zweiten Test.

### Test wiederholen

3. Testgerät verbinden.
4. Prüflauf starten.

```
npm run test:mobile -- --device ios
```
