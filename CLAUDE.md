# Dart Trainer – Projektregeln

Persönliche, offline lauffähige Dart-App (Web-App/PWA für iPhone und iPad). TypeScript, React, Vite, Dexie. Spezifikation: `docs/superpowers/specs/2026-12-21-dart-app-design.md`.

## Projektregeln

1. **Saubere Architektur mit klaren Schichten.** Domänenlogik ist getrennt von UI und Speicherung.
2. **Test first (TDD).** Zuerst der fehlschlagende Test, dann die Implementierung.
3. **Sehr gutes Fehlerhandling.** Keine stillen Fehler, verständliche Meldungen, keine Datenverluste.
4. **Kommunikation mit Andy auf Deutsch.** Alle UI-Texte sind ebenfalls Deutsch.

## Qualitätsregeln

1. Strenges TypeScript: kein `any`, kein `@ts-ignore`/`@ts-expect-error`/`eslint-disable` (ESLint erzwingt das).
2. Kein Test wird übersprungen oder abgeschwächt (`.skip`, `.only`, `.todo` sind verboten).
3. Coverage für `src/core/**` mindestens 95 % (Lines, Branches, Functions, Statements).
4. Jeder Commit ist grün: `npm run check` läuft vorher fehlerfrei durch.
5. Jeder größere Abschnitt bekommt ein Code-Review durch einen zweiten Agenten.
6. Der Kern (`src/core`) ist abhängigkeitsfrei.
7. Änderungen am Speicherformat nur mit getesteter Migration; Datensätze tragen `schemaVersion`.

## Schichten

- `src/core`: reines TypeScript (Regeln, Checkouts, Bot, Statistik). Importiert nichts außerhalb von `src/core` (ESLint `no-restricted-imports`).
- `src/app`: Anwendungsfälle und Ports (Interfaces für Speicher). Importiert nie `react`, `dexie`, `ui` oder `storage` (pfadbewusste Regel in `eslint-rules/layer-imports.js`, inkl. Subpfaden).
- `src/storage`: implementiert die Ports mit Dexie/IndexedDB. Importiert nie `ui`, `react` oder `react-dom` (ESLint-Regel).
- `src/ui`: React; spricht nur mit `src/app`.
- Richtung: `ui → app → core`, `storage → app (Ports) + core`.
- Fehler im Kern sind Werte (`Result<T, E>` aus `src/core/result.ts`), keine Exceptions. Exceptions nur für Programmierfehler.
- Jedes Ereignis wird gespeichert, bevor die UI es als übernommen anzeigt; Speicherfehler werden sichtbar gemeldet.

## Befehle

- `npm run dev`: Entwicklungsserver
- `npm run build`: Typprüfung und Produktions-Build
- `npm test`: Tests (Vitest)
- `npm run lint`: ESLint (Warnungen gelten als Fehler)
- `npm run typecheck`: `tsc --noEmit`
- `npm run check`: Typprüfung, Lint und Tests mit Coverage; vor jedem Commit ausführen
