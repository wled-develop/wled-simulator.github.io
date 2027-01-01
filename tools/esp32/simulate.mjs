// Simulator side of the comparison with a real ESP32: checksum of every frame of every effect.
//   node tools/esp32/simulate.mjs <strip300|matrix16> <frames> <result.json> [effect ids, comma separated] [from dump]
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { engineTag, isCurrent } from '../../scripts/engine-lib.mjs';
import { job } from './jobs.mjs';

const version = Object.keys(JSON.parse(readFileSync('engine/versions.json', 'utf8'))).at(-1);
if (!isCurrent(version)) throw new Error('Engine fehlt oder ist veraltet: npm run engine:get');
const { default: factory } = await import(`../../src/engine/generated/wled-${version}.mjs`);

if (process.argv.length < 5) throw new Error('simulate.mjs <strip300|matrix16> <frames> <result.json> [effect ids] [from] [dump]');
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
  result[id] = { name, job: j, crcs, pixels };
}
writeFileSync(out, JSON.stringify({ engine: engineTag(version), effects: result }));
console.log(`${Object.keys(result).length} Effekte`);
