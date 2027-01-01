// Test firmware: runs the unmodified WLED effects on a real ESP32 with the clock and random numbers of the
// simulator (engine/src/engine.cpp) and reports a checksum of every frame. Replaces wled_main.cpp; no WiFi,
// no file system, no LED output (the virtual network bus only stores the colours), no GPIO is touched.
// Licensed under the EUPL v. 1.2 or later.
#include "wled.h"
#include "esp32/rom/crc.h"

static uint32_t s_ms = 1000, s_random = 1;
static volatile uint32_t s_value;
extern "C" {
unsigned long __real_micros();
unsigned long __wrap_millis() { return s_ms; }
unsigned long __wrap_micros() { return s_ms * 1000UL; }
const volatile uint32_t *parity_rand() { // xorshift32 as in engine.cpp
  s_random ^= s_random << 13;
  s_random ^= s_random >> 17;
  s_random ^= s_random << 5;
  s_value = s_random;
  return &s_value;
}
}

static uint32_t pixels[1024];

static void run(JsonObject job) {
  // same steps as engine_configure()
  const uint32_t time0 = job["time"] | 0u;
  const unsigned count = job["len"] | 300u, size = job["matrix"] | 0u;
  const unsigned frames = job["frames"] | 1u, from = job["from"] | 0u, dump = job["dump"] | 0u;
  s_ms = 1000;
  s_random = job["seed"] | 1u;
  localTime = time0;
  NeoGammaWLEDMethod::calcGammaTable(gammaCorrectVal);
  busConfigs.clear();
  uint8_t pins[OUTPUT_MAX_PINS] = {0, 0, 0, 0, 0};
  busConfigs.emplace_back(TYPE_NET_DDP_RGB, pins, 0, count, COL_ORDER_GRB, false, 0, RGBW_MODE_MANUAL_ONLY);
  strip.panel.clear();
  if (size) {
    WS2812FX::Panel p;
    p.xOffset = p.yOffset = 0;
    p.width = p.height = size;
    p.bottomStart = p.rightStart = p.vertical = false;
    p.serpentine = true;
    strip.panel.push_back(p);
  }
  strip.isMatrix = size > 0;
  strip.finalizeInit();
  strip.makeAutoSegments(true);
  applyFinalBri();
  deserializeState(job["state"], CALL_MODE_NO_NOTIFY, 0);

  Serial.printf("BEGIN %u\n", BusManager::getNumBusses() ? BusManager::getBus(0)->getLength() : 0);
  uint32_t all = 0, busy = 0, worst = 0;
  for (unsigned f = 0; f < frames; f++) {
    const uint32_t t = __real_micros();
    for (int i = 0; i < 24; i++) {
      s_ms++;
      localTime = time0 + (s_ms - 1000) / 1000;
      handleTransitions();
      handleNightlight();
      strip.service();
    }
    const uint32_t used = __real_micros() - t;
    busy += used;
    if (used > worst) worst = used;
    for (unsigned i = 0; i < count; i++) pixels[i] = BusManager::getPixelColor(i) & 0xFFFFFF;
    const uint32_t crc = crc32_le(0, (const uint8_t *)pixels, count * 4);
    all = crc32_le(all, (const uint8_t *)&crc, 4);
    Serial.printf("%08x\n", crc);
    if (f >= from && f < from + dump) {
      Serial.print("P ");
      for (unsigned i = 0; i < count; i++) Serial.printf("%06x", pixels[i]);
      Serial.print('\n');
    }
  }
  Serial.printf("END %08x %u %u %u %u\n", all, busy / frames, worst, ESP.getFreeHeap(), errorFlag);
}

void setup() {
  Serial.setRxBufferSize(2048);
  Serial.begin(460800);
  Serial.print("\nREADY\n");
}

// one job per start, so that no state of another effect can leak in
void loop() {
  static String line;
  while (Serial.available()) {
    const char c = Serial.read();
    if (c != '\n') {
      line += c;
      continue;
    }
    static DynamicJsonDocument doc(4096);
    if (deserializeJson(doc, line)) Serial.print("BAD\n");
    else run(doc.as<JsonObject>());
    Serial.flush();
    ESP.restart();
  }
  delay(1);
}
