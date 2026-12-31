// Verbatim excerpts from WLED files that mix effect helpers with hardware or network code. The build
// writes them to engine/generated/; a missing marker stops the build, so nothing changes unnoticed
// when a new WLED version is added.

/** whole functions (all overloads) whose definition starts at column 0 and ends with "}" at column 0 */
function functions(lines, prefix, file) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith(prefix)) continue;
    let end = i;
    if (!/\{.*\}\s*(\/\/.*)?$/.test(lines[i])) {
      while (end < lines.length && !/^\}/.test(lines[end])) end++;
    }
    if (end === lines.length) throw new Error(`${file}: no end found for "${prefix}"`);
    out.push(lines.slice(i, end + 1).join('\n'));
    i = end;
  }
  if (!out.length) throw new Error(`${file}: "${prefix}" not found`);
  return out;
}

const line = (lines, prefix, file) => {
  const l = lines.find((x) => x.startsWith(prefix));
  if (l === undefined) throw new Error(`${file}: "${prefix}" not found`);
  return l;
};

const UTIL = [
  { line: '#define UTF8_LEN' },
  ...['uint32_t utf8_decode(', 'size_t utf8_strlen(', 'int getNumVal(', 'void parseNumber(', 'bool getVal(', 'bool getBoolVal('],
  ...['uint8_t extractModeName(', 'uint8_t extractModeSlider(', 'int16_t extractModeDefaults('],
  ...['uint16_t beat88(', 'uint16_t beat16(', 'uint8_t beat8(', 'uint16_t beatsin88_t(', 'uint16_t beatsin16_t(', 'uint8_t beatsin8_t('],
  ...['typedef enum UM_SoundSimulations', 'um_data_t* simulateSound(', 'uint8_t get_random_wheel_index(', 'float mapf('],
  ...['uint32_t hashInt(', 'uint32_t hw_random(', 'int32_t hw_random('],
  { line: '#define PERLIN_SHIFT' },
  'static inline __attribute__((always_inline)) int32_t hashToGradient(',
  ...['1D', '2D', '3D'].map((d) => `static inline __attribute__((always_inline)) int32_t gradient${d}(`),
  ...[
    'static uint32_t smoothstep(',
    'static inline int32_t lerpPerlin(',
    'int32_t perlin1D_raw(',
    'int32_t perlin2D_raw(',
    'int32_t perlin3D_raw(',
  ],
  ...['uint16_t perlin16(', 'uint8_t perlin8('],
];
const BUS = ['void Bus::calculateCCT(', 'uint32_t Bus::autoWhiteCalc(', 'void BusManager::setSegmentCCT('];

const pickAll = (text, items, file) => {
  const lines = text.split(/\r?\n/);
  return items.flatMap((i) => (typeof i === 'string' ? functions(lines, i, file) : [line(lines, i.line, file)])).join('\n\n');
};

const NOTE = (file, tag) => `// GENERATED: verbatim excerpt of wled00/${file} (WLED ${tag}, EUPL-1.2). Do not edit.\n`;

/** @param {(file: string) => string} read reads a file of wled00/ */
export function extract(read, tag, globalNames) {
  const json = read('json.cpp').replace(/\r\n/g, '\n');
  const cut = json.indexOf('\nvoid serializeInfo(JsonObject root)');
  if (cut < 0) throw new Error('json.cpp: serializeInfo not found');

  const wled = read('wled.h').split(/\r?\n/);
  // order of wled.h is kept, because some defaults refer to earlier variables
  const wanted = new Set(globalNames);
  const globals = [];
  for (const l of wled) {
    const m = /^\s*WLED_GLOBAL\b[^;]*?\b(\w+)\s*(?:\[[^\]]*\])*\s*(?:_INIT|;)/.exec(l);
    if (!m || !wanted.has(m[1])) continue;
    wanted.delete(m[1]); // first definition wins (the others are for other build options)
    globals.push(l.trim());
  }
  if (wanted.size) throw new Error(`wled.h: globals not found: ${[...wanted].join(', ')}`);

  return {
    'globals.h': NOTE('wled.h', tag) + globals.join('\n') + '\n',
    'json_state.cpp': NOTE('json.cpp', tag) + json.slice(0, cut) + '\n',
    'util.cpp': NOTE('util.cpp', tag) + pickAll(read('util.cpp'), UTIL, 'util.cpp') + '\n',
    'bus.cpp': NOTE('bus_manager.cpp', tag) + pickAll(read('bus_manager.cpp'), BUS, 'bus_manager.cpp') + '\n',
  };
}
