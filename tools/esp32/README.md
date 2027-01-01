# Vergleich mit einem echten ESP32

Die Test-Firmware rechnet die unveränderten WLED-Effekte auf dem ESP32, aber mit Uhr und Zufallszahlen des Simulators. Beide Seiten bilden je Bild eine Prüfsumme über alle Pixel. Es werden keine LEDs und kein WLAN gebraucht, Ausgänge werden nicht geschaltet.

## Ergebnis für WLED 16.1.0 (2027-01-01, ESP32-D0WD-V3 ohne PSRAM)

218 Effekte mit Standardreglern, je 2.500 Bilder (60 s), Aufbau wie in `tests/unit/engine-runs.ts`:

| Aufbau         | Engine wie ausgeliefert | mit gleichen Startwerten |
| -------------- | ----------------------- | ------------------------ |
| Streifen 300   | 217 gleich              | 218 gleich               |
| Matrix 16 × 16 | 215 gleich              | 218 gleich               |

Die übrigen Effekte unterscheiden sich nur im zufälligen Startwert, der am Gerät jedes Mal anders ist. Belegt mit einer angepassten Engine:

- **Stream 2, PS Ghost Rider:** Zufallswerte, die vor dem Programmstart gezogen werden (`prng`, `_randomPalette`), hängen von der Reihenfolge der Dateien beim Linken ab.
- **PS Fuzzy Noise:** Startwert aus `rand()` der jeweiligen C-Bibliothek.

Der Vergleich hat einen echten Unterschied gefunden: Die Engine war mit `BOARD_HAS_PSRAM` gebaut und zeigte „Popcorn“ auf der Matrix mit 4 statt 7 Punkten je Spalte. Seitdem gelten die Segmentgrenzen des üblichen ESP32 ohne PSRAM (Entscheidung Inhaber 2027-01-01): 32 Segmente und zusammen 64 KB Effektdaten. Das ändert auch „Fireworks Starburst“ und „Fireworks 1D“ auf langen Streifen.

**Einordnung:** Auf dem Streifen zeigen 61 Effekte ein stehendes Bild, meist weil 2D-Effekte dort nur eine Farbe ausgeben. 210 Effekte sind in mindestens einem Aufbau mit bewegtem Bild verglichen; die übrigen 8 (z. B. „Solid“, „Spots“, „Hiphotic“) stehen mit Standardreglern auch am Gerät.

**Nicht nachgebildet:** die Grenze für LED-Puffer (`MAX_LED_MEMORY`, 85 KB). Die Engine zeigt bis 16.384 Pixel, ein ESP32 schafft weniger.

**Nicht geprüft:** andere Reglerstellungen und Paletten, Ton (ohne Audio-Usermod), RGBW und CCT, Übergänge, mehrere Segmente, ESP32-S3/C3/ESP8266, Aussehen echter LEDs.

## Ablauf

Alles im Hauptordner des Repos ausführen. Gebraucht werden `esptool` ab Version 5, `platformio` und `pyserial`, am besten in einer eigenen Python-Umgebung. Den Port immer ausdrücklich angeben. Alle Dateien gehören nach `.engine-cache/` (nicht in Git), denn **die Sicherung enthält WLAN-Zugangsdaten**.

1. Ganzen Flash sichern und prüfen. Erst weitermachen, wenn die Prüfung gelingt. 921600 Baud war mit CH340 unzuverlässig; bei Lesefehlern in kleineren Blöcken lesen. `--after no-reset` verhindert, dass WLED dazwischen startet und seinen Speicher ändert.

   ```
   mkdir -p .engine-cache/esp32-backup
   esptool --port <PORT> --baud 460800 --after no-reset read-flash 0 0x400000 .engine-cache/esp32-backup/backup.bin
   esptool --port <PORT> --baud 460800 --after no-reset verify-flash 0 .engine-cache/esp32-backup/backup.bin
   ```

2. WLED in der Version aus `engine/versions.json` nach `.engine-cache/esp32-src` klonen, `parity_main.cpp` über `wled00/wled_main.cpp` kopieren und `platformio_override.ini` anlegen:

   ```ini
   [env:parity]
   extends = env:esp32dev
   custom_usermods =
   build_flags = ${env:esp32dev.build_flags} -I "<repo>/tools/esp32" -include parity.h -Wl,--wrap=millis -Wl,--wrap=micros
   ```

3. Mit eigenem `PLATFORMIO_CORE_DIR` und eigenem, leerem `PLATFORMIO_BUILD_CACHE_DIR` bauen: `pio run -d .engine-cache/esp32-src -e parity`. Der Build-Cache bemerkt Änderungen an `parity.h` nicht.
4. In den aktiven App-Bereich schreiben. Nach einer Installation per USB ist das `0x10000`, nach einem Update über die WLED-Seite womöglich der zweite (`app1` in der Partitionstabelle). Meldet sich die Test-Firmware nicht mit `READY`, war es der andere.

   ```
   esptool --port <PORT> --baud 460800 write-flash 0x10000 .engine-cache/esp32-src/.pio/build/parity/firmware.bin
   ```

5. Beide Seiten aufnehmen und vergleichen, ebenso mit `matrix16` (je Aufbau etwa 15 Minuten am Gerät):

   ```
   node tools/esp32/simulate.mjs strip300 2500 .engine-cache/sim.json
   python tools/esp32/device.py <PORT> .engine-cache/sim.json .engine-cache/esp.json
   python tools/esp32/compare.py .engine-cache/esp.json .engine-cache/sim.json
   ```

6. Sicherung zurückspielen und wie in Schritt 1 prüfen: `esptool --port <PORT> --baud 460800 write-flash 0 .engine-cache/esp32-backup/backup.bin`.
