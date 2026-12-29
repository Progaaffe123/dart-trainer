# Sicherung – Design

Stand: 29.12.2026 · Teil von Phase 3 aus `2026-12-21-dart-app-design.md`

## Ziel

Andy sichert alle Daten als eine Datei und spielt sie wieder ein, auf iPhone und iPad aus der App vom Home-Bildschirm. Beim Einspielen geht nichts verloren, was schon auf dem Gerät ist. Keine Cloud, keine automatische Sicherung, keine Erinnerung (eigener Schritt, bräuchte ein neues Speicherfeld).

## Ansätze

| Ansatz | Bewertung |
|---|---|
| **Zusammenführen (gewählt)** | Löscht nie etwas, taugt auch, um iPhone und iPad zusammenzubringen |
| Alles ersetzen | Einfach, aber neuere Spiele auf dem Gerät wären weg |
| Bei jedem Konflikt fragen | Sicher, aber mühsam bei vielen Spielen |

## Datei

JSON: `format: "andys-darts-backup"`, `formatVersion: 1`, `createdAt`, dazu die Abschnitte `players`, `matches`, `games`, `settings`. Datensätze stehen so in der Datei wie im Speicher und tragen ihre eigene `schemaVersion`; beim Lesen laufen dieselben Prüfungen und Migrationen (`validateStoredMatch`, `validateStoredGame` …). Neue Spielarten in `games` sind dadurch ohne Änderung dabei. Eine neue Datenart braucht einen Abschnitt in `DataSet`, `backupFile.ts` und `backupMerge.ts` und eine höhere `formatVersion`.

- Kein JSON, fremde Datei, fehlende Abschnitte, neuere `formatVersion` oder unbekannte Abschnitte: ganze Datei abgelehnt, nichts geändert.
- Einzelne unlesbare Datensätze: werden ausgelassen und vor dem Einspielen gezählt angezeigt, der Rest bleibt rettbar.
- Beim Sichern werden unlesbare Datensätze des Geräts ebenfalls gezählt gemeldet.

## Zusammenführen

- Spiel noch nicht da: kommt dazu. Schon da: Der Stand mit dem neueren `updatedAt` gilt, bei Gleichstand der des Geräts.
- Spieler mit bekannter id bleibt. Gleicher Name mit anderer id (iPhone und iPad haben je einen „Andy“): Die Spiele werden dem vorhandenen Spieler zugeordnet, damit Rekorde und Statistik zusammenpassen.
- Einstellungen nur, wenn auf dem Gerät noch keine gespeichert sind.
- Vorschau zeigt die Zahlen, erst nach „Einspielen“ wird geschrieben. Der Plan wird in derselben Transaktion neu berechnet und geschrieben: alles oder nichts.

## Bedienung

Startseite → „Sicherung“. Sichern öffnet das Teilen-Menü („In Dateien sichern“), weil Downloads in Home-Bildschirm-Apps auf iOS unzuverlässig sind (WebKit-Bugs 209407, 231892); ohne Teilen-Funktion wird heruntergeladen. Verfällt der Fingertipp, bevor das Menü aufgeht, bleibt die Datei bereit und ein zweiter Tipp öffnet es.
