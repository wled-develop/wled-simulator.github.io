// Simulator side of the comparison with a real ESP32: checksum of every frame of every effect.
//   node tools/esp32/simulate.mjs <strip300|matrix16> <frames> <result.json> [effect ids, comma separated] [from dump]
import { writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import factory from '../../src/engine/generated/wled-16.1.0.mjs';
import { job } from './jobs.mjs';

const [setup, frames, out, only, from = 0, dump = 0] = process.argv.slice(2);
const first = await factory();
const effects = [];
for (let id = 0; id < first.ccall('engine_effect_count', 'number', [], []); id++) {
  const name = first.ccall('engine_effect', 'string', ['number'], [id]).split('@')[0];
  if (name !== 'RSVD' && name !== '-') effects.push({ id, name });
}
const result = {};
for (const { id, name } of effects) {
  if (only && !only.split(',').includes(String(id))) continue;
  const j = job(setup, id, Number(frames));
  const m = await factory();
  const panels = j.matrix ? [{ x: 0, y: 0, w: j.matrix, h: j.matrix, s: true }] : [];
  m.ccall(
    'engine_configure',
    'number',
    ['string'],
    [JSON.stringify({ seed: j.seed, time: j.time, leds: [{ start: 0, len: j.len }], panels })],
  );
  m.ccall('engine_set_state', 'number', ['string'], [JSON.stringify(j.state)]);
  const crcs = [],
    pixels = {};
  for (let f = 0; f < j.frames; f++) {
    m.ccall('engine_frame', null, ['number'], [24]);
    const p = m.ccall('engine_pixels', 'number', [], []) >>> 2;
    const rgb = m.HEAPU32.slice(p, p + j.len).map((c) => c & 0xffffff);
    crcs.push(crc32(new Uint8Array(rgb.buffer)).toString(16).padStart(8, '0'));
    if (f >= Number(from) && f < Number(from) + Number(dump)) pixels[f] = [...rgb].map((c) => c.toString(16).padStart(6, '0')).join('');
  }
  result[id] = { name, crcs, pixels };
}
writeFileSync(out, JSON.stringify(result));
console.log(`${Object.keys(result).length} Effekte`);
