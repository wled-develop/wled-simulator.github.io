# Notices

Full licence texts: [public/licenses.txt](public/licenses.txt), linked on the page and attached to every engine release.

The effect engine (`src/engine/generated/`, release assets `engine-*`) is compiled from unmodified sources of [WLED](https://github.com/wled/WLED). Tag and commit: `engine/versions.json`. What is replaced or left out: `engine/shim/`, `engine/src/`, `engine/extract.mjs`.

- **WLED**, Copyright (c) 2016-present Christian Schwinne and individual WLED contributors, EUPL v. 1.2 or later
- **WS2812FX** (part of WLED), Copyright (c) 2016 Harm Aldick, MIT
- **FastLED** excerpts in `fastled_slim` (part of WLED), Copyright (c) 2013 FastLED, modified by @dedehai, MIT
- **ArduinoJson** (part of WLED), Copyright Benoit Blanchon, MIT
- **Time** library (part of WLED), Copyright (c) Michael Margolis 2009-2014, LGPL 2.1 or later; source in `wled00/src/dependencies/time/` of the WLED commit above, rebuildable with `npm run engine:build`
- **Toki** (part of WLED), Copyright (c) Christian Schwinne, MIT
- **Emscripten** runtime, MIT / University of Illinois/NCSA
- **musl** (MIT) and **libc++**, **libc++abi**, **compiler-rt** (Apache 2.0 with LLVM exceptions)

The WLED sources are not changed. The compiler is told to convert floats to integers like the ESP32 does (`engine/esp32-floats.mjs`), because WLED relies on it.
