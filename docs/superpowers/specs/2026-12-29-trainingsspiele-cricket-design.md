# Trainingsspiele und Cricket – Design

Stand: 29.12.2026 · für Andy

## Worum es geht

Andy will mehr als X01: Spiele ohne Checken, mit denen er besser wird, und etwas, das einfach Spaß macht.
Von ihm bestätigte Reihenfolge: **Around the Clock** und **Punkte-Training**, danach **Cricket**.

Nicht dabei: Bob's 27, 121er-Leiter, Shanghai, Verlaufskurven. Die Bausteine sind so geschnitten, dass sie später passen.

## Regeln

**Around the Clock** (allein)
- Ziel ist der Reihe nach die 1 bis 20. Ein Treffer rückt eine Zahl weiter, egal ob Single, Double oder Triple.
- Varianten: jedes Feld der Zahl zählt, nur Double, nur Triple.
- Ergebnis: Anzahl der Darts. Rekord = wenigste Darts, je Spieler und Variante.
- Eingabe: zwei große Tasten „Getroffen“ und „Daneben“, statt jedes Mal die Zahl zu suchen.

**Punkte-Training** (allein)
- 5, 10 oder 20 Aufnahmen auf Triple 20, 19 oder 18.
- Es zählen alle geworfenen Punkte (wie im echten Spiel), dazu die Trefferquote auf das Triple.
- Ergebnis: Punkte. Rekord = meiste Punkte, je Spieler, Ziel und Anzahl Aufnahmen.

**Cricket** (2 bis 4 Teilnehmer, mindestens ein Mensch, Bots möglich)
- Es zählen 15 bis 20 und Bull. Single = 1, Double = 2, Triple = 3 Treffer; 25 = 1, Bull = 2.
- Mit drei Treffern ist eine Zahl zu. Weitere Treffer bringen Punkte, solange sie bei mindestens einem Gegner offen ist.
- Gewonnen hat, wer alles zu hat und mindestens so viele Punkte wie jeder Gegner. Das Spiel endet sofort mit diesem Dart.
- Statistik: Treffer pro Aufnahme (MPR), zählende Treffer, Darts.

## Ansätze

| Ansatz | Bewertung |
|---|---|
| **Eigene Tabelle `games` neben `matches` (gewählt)** | X01-Spielstände werden nicht angefasst. Alle neuen Spiele sind Listen von Darts und teilen sich Speicherung, Rückgängig und Ablauf. |
| X01-Datensatz für alle Spiele erweitern | Müsste alle vorhandenen Spielstände migrieren, ohne Vorteil für Andy. |
| Eine Tabelle und ein Ablauf je Spiel | Dreifacher Code für dasselbe Verhalten. |

## Architektur

- `core/games`: Regeln je Spiel plus gemeinsame Hülle `Game` (Config, Spielerzahl, Darts). Zustand entsteht immer durch Abspielen der Darts.
- `core/cricketBot.ts`: Zielwahl für Cricket; das Streumodell (`throwAt`) ist dasselbe wie bei X01.
- `app/gameService.ts`: Starten, Werfen, Bot-Wurf, Rückgängig, Abbrechen, Fortsetzen, Rekord. Gespeichert wird vor jeder Erfolgsmeldung.
- `storage`: Dexie-Version 3 legt nur die Tabelle `games` an. Datensätze tragen `schemaVersion` und werden beim Lesen vollständig geprüft.
- `ui`: Eingabeschlange, Fehlermeldungen und Bot-Takt werden aus dem X01-Bildschirm herausgelöst und gemeinsam benutzt.

## Fehlerhandling

- Wie bei X01: nicht gespeicherte Würfe werden nicht gezählt und gemeldet, beschädigte Datensätze blockieren nichts.
- Können alte Ergebnisse nicht gelesen werden, sagt die Rekordanzeige, dass sie unvollständig sein kann.
