// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Engine } from '../../src/engine/engine';
import { flashes, LENGTHS } from '../../src/engine/flashes';
import { DEFAULT_VERSION } from '../../src/engine/versions';
import { SETUPS } from './engine-runs';

const FILE = 'data/flashing.json';
/** undefined = WLED's default for the effect */
const VALUES = [undefined, 0, 255];

it('the list of effects that can flash quickly is up to date (SIM-76)', { timeout: 240_000 }, async () => {
  const effects: Record<string, string> = {};
  for (const e of (await Engine.load()).effects()) {
    const { config } = SETUPS.matrix16!;
    const setups = e.strip ? LENGTHS.map((len) => ({ ...SETUPS.strip300!.config, leds: [{ start: 0, len }] })) : [config];
    // black and white: the strongest contrast; a fresh engine, so no state of another effect can leak in
    const seg = { fx: e.id, fxdef: true, col: ['FFFFFF', '000000', '0000FF'] };
    const engine = await Engine.load();
    const found = setups.some((setup) =>
      VALUES.some((sx) =>
        VALUES.some((ix) => flashes(engine, setup, seg, { ...(sx === undefined ? {} : { sx }), ...(ix === undefined ? {} : { ix }) })),
      ),
    );
    if (found) effects[e.id] = e.name;
  }
  const actual = { wled: DEFAULT_VERSION, effects };
  if (process.env.ENGINE_REFERENCE) writeFileSync(FILE, JSON.stringify(actual, null, 2) + '\n');
  expect(actual).toEqual(JSON.parse(readFileSync(FILE, 'utf8')));
});
