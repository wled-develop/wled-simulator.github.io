// Browser side of the WLED engine: a virtual LED output and a small C interface.
// Licensed under the EUPL v. 1.2 or later. Effects, palettes, segments and state handling are the
// unmodified WLED sources; everything that needs hardware, network or files is empty here.
#include <emscripten.h>
#include <string>

// ---- time and random numbers are driven from outside, so every run can be repeated exactly
static uint32_t g_ms = 1000;
static uint32_t g_time = 0; // local time in seconds at g_ms = 1000
static uint32_t g_random = 1;
extern "C" uint32_t sim_millis() { return g_ms; }
extern "C" uint32_t sim_rand32() { // xorshift32 instead of the hardware random register
  g_random ^= g_random << 13;
  g_random ^= g_random >> 17;
  g_random ^= g_random << 5;
  return g_random;
}

// ---- parts of WLED that have no meaning in the browser
SimFS WLED_FS;
JsonDocument *pDoc = nullptr;
void enumerateLedmaps() {}
void handleOverlayDraw() {}
void updateFSInfo() {}
void exitRealtime() {}
void notify(byte, bool) {}
void realtimeLock(uint32_t, byte) {}
void sendSysInfoUDP() {}
void sendDataWs(AsyncWebSocketClient *) {}
void setTimeFromAPI(uint32_t) {}
bool handleSet(AsyncWebServerRequest *, const String &, bool) { return false; }
bool requestJSONBufferLock(uint8_t, bool) { return false; }
void releaseJSONBufferLock() {}
bool readObjectFromFile(const char *, const char *, JsonDocument *, const JsonDocument *) { return false; }
bool readObjectFromFileUsingId(const char *, uint16_t, JsonDocument *, const JsonDocument *) { return false; }
bool writeObjectToFileUsingId(const char *, uint16_t, const JsonDocument *) { return false; }

namespace UsermodManager {
bool getUMData(um_data_t **, uint8_t) { return false; } // no audio yet: effects fall back to WLED's simulated sound
void addToJsonState(JsonObject &) {}
void readFromJsonState(JsonObject &) {}
void onStateChange(uint8_t) {}
}

// ---- memory
extern "C" {
void *d_malloc(size_t n) { return malloc(n); }
void *d_calloc(size_t n, size_t s) { return calloc(n, s); }
void *d_realloc_malloc(void *p, size_t n) {
  void *q = realloc(p, n);
  if (!q) free(p);
  return q;
}
void *p_malloc(size_t n) { return d_malloc(n); }
void *p_calloc(size_t n, size_t s) { return d_calloc(n, s); }
void *p_realloc_malloc(void *p, size_t n) { return d_realloc_malloc(p, n); }
}
void *allocate_buffer(size_t n, uint32_t type) { return (type & BFRALLOC_CLEAR) ? calloc(1, n) : malloc(n); }

// ---- virtual LED output: keeps the colour of every pixel as WLED would send it (0xWWRRGGBB)
static std::vector<uint32_t> g_pixels;

class SimBus : public Bus {
public:
  SimBus(const BusConfig &c) : Bus(c.type, c.start, c.autoWhite, c.count, c.reversed, false) {
    _hasRgb = Bus::hasRGB(c.type);
    _hasWhite = Bus::hasWhite(c.type);
    _hasCCT = Bus::hasCCT(c.type);
    _valid = true;
    if (g_pixels.size() < size_t(_start + _len)) g_pixels.resize(_start + _len);
  }
  void show() override {}
  void setPixelColor(unsigned pix, uint32_t c) override {
    if (pix >= _len) return;
    uint8_t ww, cw;
    if (_hasWhite) c = autoWhiteCalc(c, ww, cw);
    g_pixels[_start + (_reversed ? _len - pix - 1 : pix)] = c;
  }
  uint32_t getPixelColor(unsigned pix) const override {
    return pix < _len ? g_pixels[_start + (_reversed ? _len - pix - 1 : pix)] : 0;
  }
};

uint8_t Bus::_gAWM = 255;
int16_t Bus::_cct = -1;
int8_t Bus::_cctBlend = 0;
size_t BusConfig::memUsage() const { return 0; }

namespace BusManager {
std::vector<std::unique_ptr<Bus>> busses;
uint16_t _gMilliAmpsUsed = 0;
uint16_t _gMilliAmpsMax = 0;
bool _useABL = false;
void initializeABL() {}
void applyABL() {}
void show() {}
bool canAllShow() { return true; }
uint8_t getI(uint8_t, const uint8_t *, uint8_t) { return 1; }
void removeAll() {
  busses.clear();
  g_pixels.clear();
}
int add(const BusConfig &c, bool) {
  busses.push_back(std::make_unique<SimBus>(c));
  return busses.size() - 1;
}
void setPixelColor(unsigned pix, uint32_t c) {
  for (auto &b : busses) {
    if (b->containsPixel(pix)) {
      b->setPixelColor(pix - b->getStart(), c);
      return;
    }
  }
}
uint32_t getPixelColor(unsigned pix) {
  for (auto &b : busses) {
    if (b->containsPixel(pix)) return b->getPixelColor(pix - b->getStart());
  }
  return 0;
}
}

// ---- interface
#define API extern "C" EMSCRIPTEN_KEEPALIVE
static DynamicJsonDocument g_doc(256 * 1024);
static std::string g_text;

/**
 * Set up outputs and matrix. JSON: {"seed":1,"leds":[{"type":22,"start":0,"len":300,"rgbwm":0}],
 * "panels":[{"x":0,"y":0,"w":16,"h":16,"b":false,"r":false,"v":false,"s":true}],"time":0}, field names as in
 * cfg.json; time = local time in seconds since 1970 for clock effects. Brightness and WLED's own random sequence
 * survive a second call: load a new engine for a run that must be repeatable.
 * Returns the number of pixels, or -1 for unusable input.
 */
API int engine_configure(const char *json) {
  g_doc.clear();
  if (deserializeJson(g_doc, json)) return -1;
  JsonArray leds = g_doc["leds"];
  if (leds.isNull() || leds.size() == 0) return -1;
  g_ms = 1000;
  g_random = g_doc["seed"] | 1u;
  if (!g_random) g_random = 1;
  g_time = g_doc["time"] | 0u;
  localTime = g_time;
  NeoGammaWLEDMethod::calcGammaTable(gammaCorrectVal);

  busConfigs.clear();
  uint8_t pins[OUTPUT_MAX_PINS] = {255, 255, 255, 255, 255};
  for (JsonObject led : leds) {
    unsigned start = led["start"] | 0u, len = led["len"] | 0u;
    if (len == 0 || start + len > MAX_LEDS) return -1;
    busConfigs.emplace_back(led["type"] | TYPE_WS2812_RGB, pins, start, len, COL_ORDER_GRB, led["rev"] | false, 0,
                            led["rgbwm"] | RGBW_MODE_MANUAL_ONLY);
  }

  strip.panel.clear();
  for (JsonObject p : g_doc["panels"].as<JsonArray>()) {
    if (strip.panel.size() >= WLED_MAX_PANELS) return -1;
    WS2812FX::Panel panel;
    panel.xOffset = p["x"] | 0;
    panel.yOffset = p["y"] | 0;
    panel.width = p["w"] | 8;
    panel.height = p["h"] | 8;
    panel.bottomStart = p["b"] | false;
    panel.rightStart = p["r"] | false;
    panel.vertical = p["v"] | false;
    panel.serpentine = p["s"] | false;
    strip.panel.push_back(panel);
  }
  strip.isMatrix = !strip.panel.empty();
  strip.finalizeInit();
  strip.makeAutoSegments(true);
  applyFinalBri();
  return g_pixels.size();
}

/** Apply a WLED JSON state (as sent to /json/state or stored in a preset). 0 = ok, -1 = invalid JSON. */
API int engine_set_state(const char *json) {
  g_doc.clear();
  if (deserializeJson(g_doc, json)) return -1;
  deserializeState(g_doc.as<JsonObject>(), CALL_MODE_NO_NOTIFY, 0);
  return 0;
}

/** Current state in the format of a WLED preset, including the {"stop":0} entries that switch off other segments. */
API const char *engine_get_state() {
  g_doc.clear();
  serializeState(g_doc.to<JsonObject>(), true, true, true, false);
  size_t n = measureJson(g_doc);
  g_text.resize(n + 1);
  serializeJson(g_doc, &g_text[0], n + 1);
  g_text.resize(n);
  return g_text.c_str();
}

/**
 * Advance the clock. Runs WLED's loop once per millisecond like the controller does, because WLED decides itself when
 * a frame is due (about 43 per second); so the speed of the effects does not depend on the refresh rate of the screen.
 * Order as in WLED::loop(); playlists and presets need files and are not handled yet.
 */
API void engine_frame(uint32_t ms) {
  if (ms > 250) ms = 250; // tab was in the background
  while (ms--) {
    g_ms++;
    localTime = g_time + (g_ms - 1000) / 1000;
    handleTransitions();
    handleNightlight();
    strip.service();
  }
}

API const uint32_t *engine_pixels() { return g_pixels.data(); }
API int engine_pixel_count() { return g_pixels.size(); }
API int engine_brightness() { return strip.getBrightness(); }
API int engine_effect_count() { return strip.getModeCount(); }
API const char *engine_effect(int id) { return strip.getModeData(id); }
API const char *engine_palettes() { return JSON_palette_names; }
