import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { expect } from 'vitest';
import { Engine, type EngineConfig } from '../../src/engine/engine';
import { DEFAULT_VERSION } from '../../src/engine/versions';

/** fixed clock: 2026-12-28 10:08:30 */
export const TIME = Date.UTC(2026, 11, 28, 10, 8, 30) / 1000;

/** Setups of the reference pictures: long enough for slow starters (Sunrise) and rare flashes (Strobe). */
export const SETUPS: Record<string, { config: EngineConfig; frames: number }> = {
  strip300: { config: { seed: 4711, time: TIME, leds: [{ start: 0, len: 300 }] }, frames: 2500 },
  matrix16: {
    config: { seed: 4711, time: TIME, leds: [{ start: 0, len: 256 }], panels: [{ x: 0, y: 0, w: 16, h: 16, s: true }] },
    frames: 2500,
  },
};
export const FRAME_MS = 24;

export interface RunResult {
  hash: string;
  litFrames: number;
}

/** One effect with WLED's own defaults on a fresh engine, so no state of another effect can leak in. */
export async function runEffect(id: number, setup: { config: EngineConfig; frames: number }): Promise<RunResult> {
  const engine = await Engine.load();
  engine.configure(setup.config);
  engine.setState({ on: true, bri: 255, transition: 0, seg: [{ id: 0, fx: id, fxdef: true, col: ['FFA000', '000000', '0000FF'] }] });
  const hash = createHash('md5');
  let litFrames = 0;
  for (let i = 0; i < setup.frames; i++) {
    engine.frame(FRAME_MS);
    const pixels = engine.pixels();
    if (pixels.some((p) => p !== 0)) litFrames++;
    hash.update(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
  }
  return { hash: hash.digest('hex').slice(0, 12), litFrames };
}

/**
 * Compares the fingerprint of every effect with tests/reference/. A difference means that an effect
 * now looks different: check it, then record again with `npm run engine:reference`.
 */
export async function checkReference(name: string): Promise<void> {
  const file = `tests/reference/wled-${DEFAULT_VERSION}-${name}.json`;
  const actual: Record<string, string> = {};
  const dark: string[] = [];
  for (const e of (await Engine.load()).effects()) {
    const r = await runEffect(e.id, SETUPS[name]!);
    actual[`${e.id} ${e.name}`] = r.hash;
    if (r.litFrames === 0) dark.push(e.name);
  }
  if (process.env.ENGINE_REFERENCE) writeFileSync(file, JSON.stringify(actual, null, 2) + '\n');
  expect(actual).toEqual(JSON.parse(readFileSync(file, 'utf8')));
  expect(dark).toEqual(['Copy Segment']); // needs a second segment as its source
}
