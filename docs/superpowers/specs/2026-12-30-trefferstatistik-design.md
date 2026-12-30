# Trefferstatistik mit Dartscheibe

Ziel (Andy): nach jedem Spiel sehen, was man wie oft getroffen hat, als Anzahl und in Prozent, dazu eine Dartscheibe,
auf der häufig getroffene Felder heller sind. Dasselbe über alle Spiele, zusammen mit der Entwicklung über die Zeit.

## Was man sieht

**Nach jedem Spiel** (X01, Cricket, alle Trainings), je Teilnehmer: Dartscheibe, darunter die Treffer je Zahl (Single,
Double, Triple, gesamt, Anteil) und die Darts daneben. Antippen eines Feldes nennt Anzahl und Anteil.

**Statistik** (Startseite), je Spieler über alle beendeten Spiele:
- dieselbe Trefferansicht, wählbar für alle Spiele, X01, Cricket oder Training
- Verlauf von 3-Dart-Average und Checkout-Quote der letzten 30 X01-Spiele
- Bestwerte aus X01: höchste Aufnahme, höchstes Finish, bester Average, bestes Leg je Startpunktzahl, Anzahl 180,
  140–179, 100–139 und 60–99 (die höchste Aufnahme steht auch in der Übersicht nach jedem X01-Spiel)
- Trefferquote je Doppel
- Rekorde der Trainings

**Von überall**: Jeder Bildschirm (außer während ein Spiel lädt) hat einen Knopf „Statistik“, auch das laufende Spiel. Dort steht zuerst „Dieses Spiel“,
umschaltbar auf „Alle Spiele“. Der Bildschirm darunter bleibt samt Eingaben bestehen und ist nur verborgen; der Bot wartet.

**Ø bis 100**: beginnt im laufenden Spiel in jedem Leg neu. In der Übersicht stehen der Wert über alle Legs, der höchste
eines Legs und, ab zwei Legs, die Werte je Leg.

## Regeln

- Anteil = Treffer im Feld / alle Darts, deren Feld bekannt ist (Fehlwürfe eingeschlossen).
- Nur als Summe eingegebene Aufnahmen haben keine Felder. Sie fehlen in der Trefferansicht; ihre Darts werden genannt.
- „Daneben“ bei Übungen mit festem Ziel und bei Cricket heißt: Ziel verfehlt. Wo der Dart steckte, ist nicht bekannt;
  darauf weist die Ansicht hin.
- Around the Clock mit „Jedes Feld zählt“ speichert Treffer als Single; darauf weist die Ansicht hin.
- Die Helligkeit ist linear zum meistgetroffenen Feld. Ein getroffenes Feld hebt sich immer von einem leeren ab.
- Quote je Doppel: Doppel- und Check-in-Training, Around the Clock „Nur Double“ und X01 mit Double-Out. Dort gilt wie bei
  der Checkout-Quote jeder Dart bei Rest 2 bis 40 (gerade) oder 50 als Versuch auf das passende Doppel.
- Abgebrochene und laufende Spiele zählen nicht. Nicht lesbare Spiele werden gemeldet.

## Ansätze

- *Aus den gespeicherten Darts berechnen* (gewählt): Alle Darts sind schon gespeichert. Alte Spiele zählen sofort mit,
  das Speicherformat bleibt gleich, keine Migration.
- *Summen mitschreiben*: schneller bei sehr vielen Spielen, aber doppelte Daten, die auseinanderlaufen können.

## Aufbau

- `core/stats/hits.ts`: Darts je Spieler, Treffer je Feld. `core/stats/doubles.ts`: Versuche und Treffer je Doppel.
- `app/hitView.ts`: Anzeigewerte. `app/statsService.ts`: lädt beendete Spiele und fasst sie je Spieler zusammen.
- `ui/components/Dartboard.tsx`, `HitPanel.tsx`, `TrendChart.tsx`, `ui/screens/StatsScreen.tsx`.
