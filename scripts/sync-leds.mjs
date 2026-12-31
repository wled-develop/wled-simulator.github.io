// LED types come from the WLED Calculator (SIM-22): `npm run sync-leds` copies them from the neighbouring repo and adds
// what only the simulator needs. `--check` compares instead of writing and is skipped when that repo is not there (CI).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const SOURCE = '../wled-calculator.github.io/data/leds.json';
const TARGET = 'data/led-types.json';
const check = process.argv.includes('--check');

/** LEDs per pixel where the Calculator has no value (owner decision K6, 2026-12-28) */
const GROUP = { 'ws2811-12v': 3, 'ws2814-rgbw-12v': 3, 'ws2811-24v': 6, 'ws2814-rgbw-24v': 6, 'neon-ws2811-5v': 1 };
/** WLED LED type (const.h) where it does not follow from the channels */
const WLED_TYPE = {
  'apa102-5v': 51,
  'sk9822-5v': 51,
  'apa106-5v': 27,
  'tm1814-rgbw-12v': 31,
  'ws2805-rgbcct-12v': 32,
  'ws2805-rgbcct-24v': 32,
};

if (!existsSync(SOURCE)) {
  console.log(`${SOURCE} not found, LED types not compared`);
  process.exit(check ? 0 : 1);
}
const types = JSON.parse(readFileSync(SOURCE, 'utf8')).leds.map((l) => {
  const group = l.group ?? GROUP[l.id];
  if (!group) throw new Error(`${l.id}: LEDs per pixel missing, add it to GROUP`);
  const wledType = WLED_TYPE[l.id] ?? (l.clockLine ? undefined : { rgb: 22, rgbw: 30 }[l.channels]);
  if (!wledType) throw new Error(`${l.id}: WLED type unknown, add it to WLED_TYPE`);
  return {
    id: l.id,
    name: `${l.name} (${l.voltage} V)`,
    channels: l.channels,
    form: l.form,
    clock: l.clockLine,
    group,
    perM: l.densities.map((d) => d.ledsPerM),
    wledType,
  };
});
const text = JSON.stringify(types, null, 2) + '\n';
if (!check) writeFileSync(TARGET, text);
else if (JSON.stringify(JSON.parse(readFileSync(TARGET, 'utf8'))) !== JSON.stringify(types)) {
  console.error('data/led-types.json differs from the Calculator: run `npm run sync-leds`');
  process.exit(1);
}
