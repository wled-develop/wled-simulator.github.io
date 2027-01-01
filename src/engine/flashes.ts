import table from '../../data/flashing.json';
import type { Engine, EngineConfig } from './engine';

/** Effects that flash quickly with at least some settings, measured by `npm run engine:reference` (SIM-76) */
const KNOWN = new Set(Object.keys(table.effects).map(Number));
export const canFlash = (effect: number): boolean => KNOWN.has(effect);

/** More flashes than this within one second can trigger seizures (WCAG 2.3.1) */
export const MAX_FLASHES = 3;
/** Change of the relative luminance that counts, and below which the darker picture must lie (WCAG 2.3.1) */
const CHANGE = 0.1;
const DARK = 0.8;
/** WCAG counts flashes that cover a quarter of the view, so each quarter of the LEDs is judged on its own ... */
const PARTS = 4;
/** ... but never fewer pixels than this: a few sparkling LEDs are points, not an area */
const MIN_PART = 15;
/** Strips are run ahead with the next of these lengths, so that not every change of the length needs a new run */
export const LENGTHS = [20, 60, 300];
const FRAME_MS = 24;
/** 12 s, enough for effects that flash only now and then */
const FRAMES = 500;

/** Counts flashes, i.e. pairs of opposing changes. Returns true once there are too many within one second. */
export function flashCounter(): (level: number, ms: number) => boolean {
  let [low, high] = [Infinity, -Infinity]; // since the last turn
  let last: 'up' | 'down' | null = null;
  let turns: number[] = [];
  return (level, ms) => {
    low = Math.min(low, level);
    high = Math.max(high, level);
    if (last !== 'up' && level - low >= CHANGE && low < DARK) [last, high] = ['up', level];
    else if (last !== 'down' && high - level >= CHANGE && level < DARK) [last, low] = ['down', level];
    else return false;
    turns = [...turns.filter((t) => ms - t <= 1000), ms];
    return turns.length > 2 * MAX_FLASHES;
  };
}

/** Relative luminance. The engine's values are linear light, because WLED has already applied its gamma correction. */
const luminance = (p: number) =>
  Math.min(1, (0.2126 * ((p >>> 16) & 255) + 0.7152 * ((p >>> 8) & 255) + 0.0722 * (p & 255) + (p >>> 24)) / 255);

/** Runs one segment ahead at full brightness and tells whether it flashes too quickly. `seg` = settings of the segment */
export function flashes(engine: Engine, config: EngineConfig, ...seg: object[]): boolean {
  engine.configure({ seed: 4711, ...config });
  for (const s of seg) engine.setState({ on: true, bri: 255, transition: 0, seg: [{ id: 0, ...s }] });
  const count = Math.min(PARTS, Math.max(1, Math.floor(engine.pixels().length / MIN_PART)));
  const parts = Array.from({ length: count }, flashCounter);
  for (let i = 1; i <= FRAMES; i++) {
    engine.frame(FRAME_MS);
    const pixels = engine.pixels();
    const found = parts.some((add, k) => {
      const [from, to] = [Math.floor((k * pixels.length) / count), Math.floor(((k + 1) * pixels.length) / count)];
      let sum = 0;
      for (let n = from; n < to; n++) sum += luminance(pixels[n]!);
      return add(sum / (to - from), i * FRAME_MS);
    });
    if (found) return true;
  }
  return false;
}
