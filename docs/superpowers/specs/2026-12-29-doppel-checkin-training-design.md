# Doppel-Training und Check-in-Training

Ziel: gezielt Doppel üben, zum Ausmachen und für Double-In. Beide Übungen stehen unter „Training“ und nutzen
Eingabe, Speicherung, Rekorde und Fortsetzen der vorhandenen Trainingsspiele
(`2026-12-29-trainingsspiele-cricket-design.md`).

## Regeln

**Doppel-Training** (`type: 'doubles'`)
- D1 bis D20 und Bull, „der Reihe nach“ oder „zufällig“, mit 3, 6 oder 9 Darts pro Doppel.
- Die Dartzahl ist fest: Auch nach einem Treffer wird weiter auf dasselbe Doppel geworfen.
- Ergebnis: Treffer insgesamt, am Ende dazu die Treffer je Doppel. Rekord: meiste Treffer.

**Check-in-Training** (`type: 'checkIn'`)
- Ein Doppel (D1 bis D20 oder Bull), 10, 20 oder 30 Versuche.
- Ein Versuch hat bis zu drei Darts und endet mit dem ersten Treffer.
- Ergebnis: Versuche mit Treffer, dazu Treffer mit dem ersten Dart. Rekord: meiste Check-ins.

Eingabe bei beiden: „Getroffen“ oder „Daneben“. Das Ziel bestimmt der Dienst aus dem gespeicherten Stand.

## Ansätze

- *Neue Spielarten in der Tabelle `games`* (gewählt): ein weiterer Wert von `config.type`. Alte Datensätze bleiben
  unverändert gültig, daher keine Migration und keine neue Datenbankversion.
- *Eigene Tabelle für Trainings*: mehr Code und eine Migration ohne Nutzen.

Die ausgeloste Reihenfolge steht als `sequence` in der Konfiguration. Nur so ergibt das Abspielen der Darts nach dem
Neuladen denselben Stand. Der Dienst lost bei jedem Start neu; für den Rekordvergleich zählt die Auslosung nicht.
Beim Lesen wird geprüft, dass jedes Doppel genau einmal vorkommt.

## Nicht enthalten

Bob's 27, 121er-Leiter, Shanghai, Kurven über die Zeit.
