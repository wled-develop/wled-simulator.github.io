# WLED Simulator

WLED-Effekte auf der eigenen LED-Anordnung im Browser ansehen. Die Effekte werden nicht nachgebaut: Der unveränderte Effektcode von WLED läuft als WebAssembly. Stack wie bei den anderen WLED-Werkzeugen: Vite + React 19 + TypeScript strict, Bootstrap 5.3, i18next (Vorlage `wled-tools-template`).

**Stand:** Zeichnen, Effekte und Übernahme in WLED funktionieren. Speichern, Teilen, Import einer `cfg.json`, mehrere Matrizen und Segmente innerhalb eines Streifens folgen.

## Aufbau

| Pfad               | Inhalt                                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `engine/`          | Engine-Quellen: Ersatzschicht für Arduino/ESP32 (`shim/`), Schnittstelle (`src/engine.cpp`), Auszüge aus gemischten WLED-Dateien (`extract.mjs`), feste WLED- und Compiler-Versionen (`versions.json`) |
| `src/engine/`      | TypeScript-Anbindung; `generated/` enthält die geladene oder gebaute Engine (nicht in Git)                                                                                                             |
| `src/core/`        | reine Logik ohne Oberfläche: Modell, Geometrie, Bearbeiten, LED-Verteilung, WLED-Konfiguration                                                                                                         |
| `src/render/`      | Lichtdarstellung auf dem Canvas                                                                                                                                                                        |
| `data/`            | LED-Typen, übernommen aus dem Calculator                                                                                                                                                               |
| `src/app/`         | Seite                                                                                                                                                                                                  |
| `src/shared/`      | gemeinsame Bausteine aus der Vorlage, hier nicht ändern                                                                                                                                                |
| `tests/reference/` | Fingerabdruck jedes Effekts je WLED-Version                                                                                                                                                            |
| `tools/esp32/`     | Vergleich aller Effekte mit einem echten ESP32, Ergebnis und Ablauf                                                                                                                                    |

## Befehle

Erst `npm ci`, dann `npm run engine:get`. Dieser Befehl lädt die Engine aus dem Release, das zu den Quellen in `engine/` gehört, oder baut sie (braucht Git und Python; Compiler und WLED landen in `.engine-cache/`).

```
npm run dev | check | test | build | e2e | lhci   # wie in allen Projekten
npm run engine:get         # Engine laden oder bauen
npm run engine:build       # Engine immer neu bauen
npm run sync-leds          # LED-Typen aus dem Calculator-Repo (Nachbarordner) übernehmen
npm run engine:reference   # Fingerabdrücke neu aufnehmen (nur nach geprüfter Änderung)
```

## Neue WLED-Version aufnehmen

1. Eintrag in `engine/versions.json` (Tag und Commit) und in `src/engine/versions.ts`.
2. `npm run engine:build -- <version>`. Fehlt eine erwartete Stelle im WLED-Code, bricht der Bau mit Hinweis ab.
3. Fingerabdrücke aufnehmen und Unterschiede zur vorigen Version ansehen.

## Lizenz

EUPL 1.2, siehe [LICENSE](LICENSE) und [NOTICE.md](NOTICE.md).
