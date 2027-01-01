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

Der Vergleich hat einen echten Unterschied gefunden: Die Engine war mit `BOARD_HAS_PSRAM` gebaut und zeigte „Popcorn“ auf der Matrix mit 4 statt 7 Punkten je Spalte. Seitdem rechnet sie wie der übliche ESP32 ohne PSRAM (Entscheidung Inhaber 2027-01-01): 32 Segmente und 64 KB Effektdaten. Braucht ein Effekt auf einer sehr großen Matrix mehr, zeigt WLED nur eine Farbe (mit Standardreglern „Soap“ bei 128 × 128, nicht bei 64 × 64).

Nicht geprüft: andere Reglerstellungen und Paletten, Ton (ohne Audio-Usermod), RGBW und CCT, Übergänge, mehrere Segmente, ESP32-S3/C3/ESP8266, Aussehen echter LEDs.

## Ablauf

Den Port immer ausdrücklich angeben. Zuerst den ganzen Flash sichern und prüfen; die Sicherung enthält WLAN-Zugangsdaten und gehört nicht ins Repo (`.engine-cache/` ist ausgenommen). 921600 Baud war mit CH340 unzuverlässig.

1. `esptool --port <PORT> --baud 460800 --after no-reset read-flash 0 ALL backup.bin`, danach `verify-flash 0 backup.bin`.
2. WLED in der Version aus `engine/versions.json` nach `.engine-cache/esp32-src` klonen, `parity_main.cpp` über `wled00/wled_main.cpp` kopieren und `platformio_override.ini` anlegen:

   ```ini
   [env:parity]
   extends = env:esp32dev
   custom_usermods =
   build_flags = ${env:esp32dev.build_flags} -I "<repo>/tools/esp32" -include parity.h -Wl,--wrap=millis -Wl,--wrap=micros
   ```

3. Mit eigenem `PLATFORMIO_CORE_DIR` und eigenem, leerem `PLATFORMIO_BUILD_CACHE_DIR` bauen: `pio run -e parity`. Der Build-Cache bemerkt Änderungen an `parity.h` nicht.
4. `firmware.bin` in den aktiven App-Bereich schreiben (meist `0x10000`).
5. Beide Seiten aufnehmen und vergleichen:

   ```
   node tools/esp32/simulate.mjs strip300 2500 sim.json
   python tools/esp32/device.py <PORT> strip300 2500 esp.json 0,1,2
   python tools/esp32/compare.py esp.json sim.json
   ```

6. Sicherung zurückspielen: `write-flash 0 backup.bin`, danach `verify-flash`.
