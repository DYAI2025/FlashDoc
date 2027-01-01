#!/usr/bin/env node
/**
 * Wertet die Beobachtungen des Nutzertests aus (FLAS-34).
 * Aufruf: node auswertung.mjs [ergebnisse.csv]      Selbsttest: node auswertung.mjs --selbsttest
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const SPALTEN = ['testreihe', 'fassung', 'variante', 'aufgabe', 'format', 'ergebnis', 'korrektur', 'dauer_s', 'fehlerklasse', 'grund'];
const ERGEBNISSE = ['erfolg', 'nacharbeit', 'fehlschlag', 'abbruch_produkt', 'nicht_auswertbar'];

export function lesen(csv) {
  const [kopf, ...zeilen] = csv.replace(/^\ufeff/, '').split(/\r?\n/).filter((zeile) => zeile.trim() && !zeile.startsWith('#'));
  assert.equal(kopf, SPALTEN.join(';'), 'Die Kopfzeile wurde verändert.');
  return zeilen.map((zeile, i) => {
    const versuch = Object.fromEntries(zeile.split(';').map((wert, spalte) => [SPALTEN[spalte], wert.trim()]));
    const ort = `Zeile ${i + 2}: `;
    assert.ok(ERGEBNISSE.includes(versuch.ergebnis), ort + 'unbekanntes Ergebnis ' + versuch.ergebnis);
    assert.ok(['blau', 'gruen'].includes(versuch.fassung), ort + 'Fassung ist blau oder gruen');
    assert.ok(/^T\d+$/.test(versuch.testreihe), ort + 'Testreihe nur als T1, T2, … eintragen, keine Namen');
    if (versuch.ergebnis === 'nicht_auswertbar') assert.ok(versuch.grund, ort + 'Grund fehlt');
    return versuch;
  });
}

export function auswerten(versuche) {
  const gruppen = {};
  const gesehen = new Set();
  for (const v of versuche) {
    const g = gruppen[`${v.format} · ${v.fassung}`] ??= { auswertbar: 0, erfolg: 0, nacharbeit: 0, fehlschlag: 0, abbruch_produkt: 0, nicht_auswertbar: 0, wiederholung: 0, dauer: [] };
    // Nur der erste auswertbare Versuch je Testreihe, Fassung und Aufgabe zählt.
    const schluessel = [v.testreihe, v.fassung, v.aufgabe].join();
    if (v.ergebnis === 'nicht_auswertbar') { g.nicht_auswertbar++; continue; }
    if (gesehen.has(schluessel)) { g.wiederholung++; continue; }
    gesehen.add(schluessel);
    g.auswertbar++; g[v.ergebnis]++;
    if (v.ergebnis === 'erfolg' && Number(v.dauer_s) > 0) g.dauer.push(Number(v.dauer_s));
  }
  for (const g of Object.values(gruppen)) g.quote = g.auswertbar ? `${g.erfolg} von ${g.auswertbar} (${Math.round(g.erfolg / g.auswertbar * 100)} %)` : 'unbekannt';
  return gruppen;
}

function bericht(versuche) {
  if (!versuche.length) return 'Keine Versuche. Quote: unbekannt.';
  const mitte = (werte) => (werte.length ? werte.sort((a, b) => a - b)[Math.floor(werte.length / 2)] + ' s' : 'unbekannt');
  return [`Testreihen: ${new Set(versuche.map((v) => v.testreihe)).size}, Versuche: ${versuche.length}`, '',
    '| Format · Fassung | Erfolg ohne Nacharbeit | Nacharbeit | Fehlschlag | Abbruch durch das Produkt | Nicht auswertbar | Wiederholung | Mittlere Dauer bei Erfolg |', '|---|---|---|---|---|---|---|---|',
    ...Object.entries(auswerten(versuche)).sort(([a], [b]) => a.localeCompare(b)).map(([name, g]) => `| ${name} | ${g.quote} | ${g.nacharbeit} | ${g.fehlschlag} | ${g.abbruch_produkt} | ${g.nicht_auswertbar} | ${g.wiederholung} | ${mitte(g.dauer)} |`), '',
    'Nicht auswertbar:', ...versuche.filter((v) => v.ergebnis === 'nicht_auswertbar').map((v) => `- ${v.testreihe}, Aufgabe ${v.aufgabe}: ${v.grund}`)].join('\n');
}

if (process.argv[2] === '--selbsttest') {
  const kopf = SPALTEN.join(';') + '\n';
  const probe = (zeilen) => auswerten(lesen(kopf + zeilen.join('\n')));
  assert.deepEqual(probe([]), {});
  assert.equal(probe(['T1;blau;1;1;pdf;nicht_auswertbar;;;;Störung im Raum'])['pdf · blau'].quote, 'unbekannt');
  const g = probe(['T1;blau;1;1;pdf;fehlschlag;;80;falsche Version;', 'T1;blau;1;1;pdf;erfolg;;20;;', 'T2;blau;2;1;pdf;erfolg;;30;;', 'T3;blau;1;1;pdf;abbruch_produkt;;;Datei fehlt;', 'T4;blau;1;1;pdf;nacharbeit;Zeile ergänzt;90;;'])['pdf · blau'];
  assert.deepEqual([g.quote, g.wiederholung, g.abbruch_produkt, g.nacharbeit], ['1 von 4 (25 %)', 1, 1, 1]);
  assert.throws(() => probe(['Anna;blau;1;1;pdf;erfolg;;1;;']), /keine Namen/);
  assert.throws(() => probe(['T1;blau;1;1;pdf;nicht_auswertbar;;;;']), /Grund fehlt/);
  console.log('Selbsttest bestanden (leer, null auswertbar, Wiederholung, Abbruch, Namen, fehlender Grund)');
} else {
  console.log(bericht(lesen(fs.readFileSync(process.argv[2] || new URL('./ergebnisse.csv', import.meta.url), 'utf8'))));
}
