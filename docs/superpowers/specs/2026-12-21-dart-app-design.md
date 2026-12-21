# Dart-App – Design

Stand: 21.12.2026 · für Andy

## Worum es geht

Eine Dart-App nur für Andy, auf iPhone und iPad, die komplett offline läuft. Er will damit:

1. normal spielen, gegen 1 bis 3 Bots oder mit Freunden am selben Gerät,
2. gezielt trainieren (Doppel, Check-in, Checkouts usw.),
3. über Statistiken pro Spiel und im Verlauf sehen, wie er sich verbessert.

Der Verlauf über die Zeit ist der Kern: Jede geworfene Aufnahme ist wertvoll und darf nie verloren gehen.

## Ziele

- Spielen: X01 (301/501/701), Double-Out / Single-Out / Master-Out, optional Double-In, Legs und Sets (Best-of / First-to), 1 bis 4 Spieler, Menschen und Bots gemischt.
- Bots mit einstellbarer Stärke (Ziel-Average von etwa 30 bis 100), die realistisch streuen und Checkouts nach Wegen spielen.
- Checkout-Vorschläge für 2 bis 170.
- Eingabe pro Dart (Board-Tastenfeld: Single/Double/Triple + Zahl, Bull, Miss) oder schnell als Summe pro Aufnahme. Rückgängig-Funktion für jede Eingabe.
- Training (Version 1):
  - Doppel-Training: alle Doppel der Reihe nach oder zufällig, feste Dartanzahl pro Doppel
  - Bob's 27
  - Checkout-Training: 121er-Leiter und zufällige Finishes
  - Check-in-Training (Double-In treffen)
  - Around the Clock (Single, Double oder Triple)
  - Scoring-Training: festgelegte Zahl Aufnahmen auf T20
- Statistik:
  - pro Spiel: 3-Dart-Average, First-9-Average, Checkout-Quote, 60+/100+/140+/180er, höchstes Finish, Darts pro Leg, bestes Leg
  - Verlauf: Kurven über die Zeit (Average, Checkout-Quote, Trainingsergebnisse), Trefferquote pro Doppelfeld, persönliche Rekorde
- Spielerprofile (Andy plus Freunde), damit Statistiken pro Person laufen.
- Backup: Export und Import aller Daten als Datei.

## Nicht-Ziele (vorerst)

- Kein Online-Spiel, keine Konten, keine Cloud.
- Kein Cricket und keine weiteren Partyspiele in Version 1 (gut erweiterbar, kommt danach).
- Keine Kamera-Erkennung der Pfeile.

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

- Statistiken gehen verloren (App-Update, Absturz, Speicher voll).
- Fehler passieren still: Eingabe verschwindet, ein Wert wird falsch gezählt, ohne dass Andy es merkt.
- Die Eingabe am Board ist zu langsam oder zu fummelig, sodass man lieber auf Papier schreibt.

## Rahmenbedingungen

- Nur iPhone und iPad, Safari als „Zum Home-Bildschirm“-App.
- Muss nach dem ersten Öffnen ohne Netz funktionieren.
- Projektregeln: saubere Architektur, test-first (TDD), sehr gutes Fehlerhandling.
- Später soll eine native Swift-App möglich sein.

## Ansätze

| Ansatz | Vorteile | Nachteile |
|---|---|---|
| **Web-App für den Home-Bildschirm (gewählt)** | Kein Xcode, kein Apple-Account, läuft dauerhaft offline, Updates einfach | Daten liegen im Browser-Speicher der App, daher Backup als Datei nötig; muss einmal über eine HTTPS-Adresse geladen werden |
| Native iOS-App (Swift) | Echtes App-Gefühl | Braucht Xcode; ohne bezahlten Apple-Entwickler-Account läuft die App nach 7 Tagen ab |
| Flutter | Eine Codebasis für mehr Plattformen | Braucht für iOS ebenfalls Xcode und Account, kein Vorteil für „nur iPhone/iPad“ |

Andy hat sich für die Web-App entschieden.

## Architektur

Drei klar getrennte Schichten, Abhängigkeiten zeigen nur nach innen:

```
ui/          Bildschirme und Bedienung (React)
  ↓
app/         Anwendungsfälle: Spiel starten, Wurf eingeben, Training beenden,
             Statistik laden; verbindet Kern und Speicher
  ↓
core/        reine Domänenlogik ohne Abhängigkeiten:
             Regeln X01, Trainingsmodi, Checkout-Wege, Bot-Modell,
             Statistik-Berechnung
storage/     Speicherung (IndexedDB), Backup-Export/-Import;
             implementiert Schnittstellen, die app/ vorgibt
```

- `core/` kennt weder Browser noch Speicher noch UI. Es ist reines TypeScript und zu 100 % per Unit-Test abgedeckt. Für eine spätere Swift-App ist es die exakte Vorlage: Die Tests dienen dann als Spezifikation, die 1:1 nach Swift portiert wird.
- Spielzustand entsteht aus einer Liste von Ereignissen (Würfe). Rückgängig heißt: letztes Ereignis entfernen und neu berechnen. Das macht Statistik und Undo einfach und zuverlässig.
- Zufall (Bots, zufällige Doppel) wird als Parameter hereingegeben, damit Tests deterministisch sind.

## Fehlerhandling

- Ungültige Eingaben (z. B. Triple-25, Bust, Double-In nicht getroffen) sind kein Absturz, sondern ein klar benanntes Ergebnis aus dem Kern, das die UI verständlich anzeigt.
- Jede Aufnahme wird sofort gespeichert. Ein laufendes Spiel überlebt das Schließen der App und wird beim nächsten Öffnen angeboten.
- Speicherfehler (voll, nicht verfügbar) werden sichtbar gemeldet, mit Hinweis auf das Backup. Nichts wird still verworfen.
- Gespeicherte Daten haben eine Versionsnummer; Änderungen am Format laufen über getestete Migrationen.
- Backup-Import prüft die Datei vollständig, bevor etwas überschrieben wird.
- Die App fordert beim Browser dauerhaften Speicher an und erinnert regelmäßig an ein Backup.

## Technik (meine Wahl)

- TypeScript, Vite, React, Vitest für Tests, Playwright für ein paar End-to-End-Abläufe.
- IndexedDB über eine dünne Bibliothek (Dexie).
- Service Worker (vite-plugin-pwa) für Offline-Betrieb.
- Hosting: einmalig über eine kostenlose HTTPS-Adresse (z. B. GitHub Pages oder Cloudflare Pages). Danach läuft alles offline. Die genaue Wahl klären wir vor dem Veröffentlichen.

## Bedienung (Skizze)

```
┌─────────────────────────────┐
│ Andy  301   Ø 58.4   ◀ Leg 2│  ← aktiver Spieler groß
│ Bot(60) 245   Ø 61.0        │
│ Vorschlag: T20 S1 D20       │
├─────────────────────────────┤
│ [S] [D] [T]   Dart 1 2 3    │
│ 1  2  3  4  5  6  7         │
│ 8  9 10 11 12 13 14         │
│15 16 17 18 19 20 25         │
│ [Miss]   [Summe]   [↶]      │
└─────────────────────────────┘
```

Auf dem iPad im Querformat mit Platz für Statistik daneben.

## Dem Umsetzenden überlassen

- Genaues Bot-Streumodell (Ziel: Average über viele simulierte Legs liegt nahe am eingestellten Wert, per Test geprüft).
- Konkrete Checkout-Wege (Standard-Tabelle mit Vorlieben, per Test geprüft).
- Farben und Design im Detail.
- Reihenfolge der Trainingsmodi innerhalb von Version 1.
