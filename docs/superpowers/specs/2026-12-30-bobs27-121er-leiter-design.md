# Bob's 27 und 121er-Leiter

Ziel: zwei Trainings für das Ausmachen. Bob's 27 übt Doppel unter Druck, die Leiter das Stellen und Checken hoher
Reste. Beide stehen unter „Training“ und nutzen Speicherung, Rückgängig, Fortsetzen, Rekorde und Trefferstatistik der
vorhandenen Trainings.

## Regeln

**Bob's 27** (`type: 'bobs27'`)
- Start mit 27 Punkten. Drei Darts je Doppel, D1 bis D20, dann Bull (nur die Mitte, 50).
- Jeder Treffer bringt den Wert des Doppels. Drei Fehlwürfe kosten ihn einmal.
- Fällt der Stand unter null, ist sofort Schluss (genau 0 ist nicht möglich: 27 ist ungerade, alle Werte sind gerade).
- Ergebnis: Punkte, beim Ausscheiden 0. Rekord: meiste Punkte (höchstens 1437).
- Eingabe: „Getroffen“ oder „Daneben“.

**121er-Leiter** (`type: 'ladder'`)
- 5, 10 oder 20 Versuche. Der erste beginnt bei 121, jeder hat neun Darts (drei Aufnahmen), Double-Out.
- Gecheckt: nächster Versuch einen Punkt höher. Nicht gecheckt: einen Punkt tiefer, aber nie unter 121.
- Überworfen wie bei X01: Die Aufnahme ist vorbei und zählt, der Rest ist wieder der vom Anfang der Aufnahme.
  „Bust“ oder „Gecheckt!“ steht bis zum nächsten Dart da; zu schnell getippte weitere Darts zählen nicht und werden
  gemeldet.
- Ergebnis: höchstes gechecktes Finish, 0 ohne Checkout. Rekord: das höchste, je Anzahl Versuche.
- Eingabe: Zahlentastatur wie bei X01, mit Checkout-Vorschlag (Lieblingsdoppel aus den Einstellungen).

## Entscheidungen

- Übliche Regeln, nachgelesen bei dartcounter.net und mydartpfeil.com. Bei der Leiter gibt es auch „zurück auf 121“ und
  Sicherungsstufen; gewählt ist „einen Punkt runter“, so wie es mit Andy besprochen ist.
- *Echte Felder statt „Gecheckt: ja/nein“ bei der Leiter*: mehr Tippen, aber nur so stimmen Dartscheibe, Prozente und
  Vorschlag.
- *Eigene kleine Abspielfunktion statt X01-Match je Versuch*: Ein X01-Match kennt weder die Startzahl 121 noch ein
  Dartlimit.

## Speicherung

Zwei weitere Werte von `config.type` in der Tabelle `games`. Alte Datensätze bleiben unverändert gültig, daher keine
Migration. Die Sicherungsdatei bekommt Formatversion 3, damit eine ältere App zum Aktualisieren auffordert; Dateien der
Versionen 1 und 2 bleiben lesbar.

## Statistik

Dartscheibe und Trefferanteile kommen aus den gespeicherten Darts. Für die Quote je Doppel zählen bei Bob's 27 alle
Darts, bei der Leiter wie bei X01 jeder Dart bei Rest 2 bis 40 (gerade) oder 50.

## Nicht enthalten

Bob's 27 ohne Ausscheiden, Sicherungsstufen, andere Startzahlen oder Dartlimits.
