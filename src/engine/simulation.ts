import { isMatrix, matrixSize, SETTING_KEYS, type Item, type Project, type Settings } from '../core/model';
import { segmentName, segmentsOf } from '../core/segments';
import { engineConfig, exceeded, layout, lookState, segmentCount, wledState } from '../core/wled';
import type { Effect } from './effects';
import { Engine, type EngineConfig } from './engine';
import { canFlash, flashes, LENGTHS } from './flashes';

/** Segments of the engine (as on an ESP32 without PSRAM); every matrix needs one, every strip at least one */
export const MAX_SEGMENTS = 32;
/** One LED strip for questions about effect defaults */
const SMALL = { leds: [{ start: 0, len: 16 }] };
/** Largest side of a matrix that is run ahead to look for flashes */
const MAX_SIDE = 16;
/** After a new setup the effects start from the beginning; when paused, show them after about 1.5 s */
const WARM_UP_FRAMES = 60;
export const FRAME_MS = 24;

export interface Flashing {
  /** segment */
  name: string;
  effect: string;
}

export interface Steady {
  start: number;
  length: number;
  color: string;
}

/** Keeps the WLED engine in step with the drawing. */
export class Simulation {
  readonly effects: Effect[];
  readonly palettes: string[];
  readonly #engine: Engine;
  /** second engine, asked for effect defaults and flashes, so that the running effects are not disturbed */
  readonly #defaults: Engine;
  #inStep = false;
  #config = '';
  #state = '';
  /** segments of the last state, and where they lay */
  #segments = 0;
  #places = '';
  /** frames still to be calculated before the picture of a paused simulation is right */
  #due = 0;
  readonly #flashes = new Map<string, boolean>();

  private constructor(engine: Engine, defaults: Engine) {
    this.#engine = engine;
    this.#defaults = defaults;
    this.#defaults.configure(SMALL);
    this.effects = engine.effects();
    this.palettes = engine.palettes();
  }

  static async load(): Promise<Simulation> {
    return new Simulation(await Engine.load(), await Engine.load());
  }

  /** Settings after choosing an effect, like in the WLED app (fxdef): what the effect does not define stays as it is */
  effectDefaults(effect: number, current: Settings): Settings {
    const ask = (seg: object) => this.#defaults.setState({ transition: 0, seg: [{ id: 0, ...seg }] });
    ask({ fx: effect ? 0 : 1, sx: 128, ix: 128, pal: 0, ...current });
    ask({ fx: effect, fxdef: true });
    const seg = (this.#defaults.getState().seg as Settings[])[0]!;
    return Object.fromEntries(SETTING_KEYS.flatMap((k) => (seg[k] === undefined ? [] : [[k, seg[k]]])));
  }

  /** Segments that flash so quickly that it can be dangerous (SIM-76), as far as they have been looked at */
  flashing(items: Item[]): Flashing[] {
    return this.#candidates(items).flatMap(({ key, name, effect }) => (this.#flashes.get(key) ? [{ name, effect }] : []));
  }
  /** Pixels of flashing segments whose effect the visitor has not accepted, and their first colour: shown steadily instead */
  steady(items: Item[], accepted: string[]): Steady[] {
    return this.#candidates(items).flatMap(({ key, effect, start, length, color }) =>
      this.#flashes.get(key) && !accepted.includes(effect) ? [{ start, length, color }] : [],
    );
  }
  /** The next segment that has not been looked at yet, as a function that does it (up to 0.2 s); null if there is none */
  unchecked(items: Item[]): (() => void) | null {
    const next = this.#candidates(items).find(({ key }) => !this.#flashes.has(key));
    if (!next) return null;
    return () => {
      if (this.#flashes.size > 500) this.#flashes.clear();
      this.#flashes.set(next.key, true); // stays if the effect cannot be run
      try {
        this.#flashes.set(next.key, flashes(this.#defaults, next.config, next.seg));
        this.#defaults.configure(SMALL);
      } catch (e) {
        console.error(e);
      }
    };
  }
  #candidates(items: Item[]) {
    return layout(items).parts.flatMap(({ item: i, start: first }) =>
      segmentsOf(i).flatMap(({ look, start, length }, k) => {
        if (length < 1 || !canFlash(look.effect)) return [];
        const [w, h] = isMatrix(i) ? matrixSize(i).map((v) => Math.min(v, MAX_SIDE)) : [];
        const len = w && h ? w * h : (LENGTHS.find((l) => l >= length) ?? LENGTHS.at(-1)!);
        const config: EngineConfig = { leds: [{ start: 0, len }], ...(w && h ? { panels: [{ x: 0, y: 0, w, h }] } : {}) };
        const seg = lookState(look);
        const effect = this.effects.find((e) => e.id === look.effect)?.name ?? '';
        const place = { start: first + start, length, color: look.colors[0] };
        return [{ key: JSON.stringify([config, seg]), config, seg, name: segmentName(i, k), effect, ...place }];
      }),
    );
  }

  /** Can WLED handle the drawing? */
  fits(items: Item[]): boolean {
    return items.length > 0 && segmentCount(items) <= MAX_SEGMENTS && exceeded(items) === null;
  }
  /**
   * Hands the drawing over to WLED. While paused the picture follows at once; with `hold` it stays as it is and follows
   * with the next call without. False if it has more pixels, panels or segments than WLED can handle or none at all.
   */
  sync(project: Project, paused: boolean, hold = false): boolean {
    const outputs = engineConfig(project.items);
    this.#inStep = this.fits(project.items);
    if (!outputs || !this.#inStep) return false;
    const config = JSON.stringify(outputs);
    const next = wledState(project);
    const state = JSON.stringify(next);
    const restart = config !== this.#config;
    if (restart || state !== this.#state) this.#hand(next, restart ? outputs : null);
    this.#config = config;
    this.#state = state;
    if (hold) return true;
    if (paused) for (; this.#due > 0; this.#due--) this.frame(FRAME_MS);
    this.#due = 0;
    return true;
  }
  #hand(next: ReturnType<typeof wledState>, outputs: Pick<EngineConfig, 'leds' | 'panels'> | null): void {
    if (outputs) this.#engine.configure({ ...outputs, seed: Date.now() >>> 0 || 1 });
    // WLED starts the effect again in every segment whose borders change
    const places = JSON.stringify(next.seg.map((s) => [s.start, s.stop, s.startY, s.stopY]));
    const warmUp = outputs !== null || places !== this.#places;
    this.#places = places;
    // WLED keeps segments that a state does not mention
    const gone = Array.from({ length: Math.max(0, this.#segments - next.seg.length) }, (_, k) => ({ id: next.seg.length + k, stop: 0 }));
    this.#engine.setState({ ...next, seg: [...next.seg, ...gone] });
    this.#segments = next.seg.length;
    this.#due = Math.max(this.#due, warmUp ? WARM_UP_FRAMES : 1);
  }

  frame(ms: number): void {
    this.#engine.frame(ms);
  }
  pixels(): Uint32Array {
    return this.#engine.pixels();
  }
  brightness(): number {
    return this.#engine.brightness();
  }

  /**
   * Text for a WLED preset. Written by WLED itself, so it also switches off segments that are not used. Without the
   * transition settings, because they apply to the whole device. Null if WLED could not take over the drawing.
   */
  preset(): string | null {
    if (!this.#inStep) return null;
    const state = this.#engine.getState();
    delete state.transition;
    delete state.bs;
    return JSON.stringify(state);
  }
}
