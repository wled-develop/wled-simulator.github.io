import { SETTING_KEYS, type Project, type Settings } from '../core/model';
import { engineConfig, totalPixels, wledState } from '../core/wled';
import type { Effect } from './effects';
import { Engine } from './engine';

/** MAX_LEDS of WLED on an ESP32 (const.h) */
export const MAX_PIXELS = 16384;
/** Segments of the engine (as on an ESP32 with PSRAM); every strip and the matrix need one */
export const MAX_PARTS = 64;
/** After a new setup the effects start from the beginning; when paused, show them after about 1.5 s */
const WARM_UP_FRAMES = 60;
export const FRAME_MS = 24;

/** Keeps the WLED engine in step with the drawing. */
export class Simulation {
  readonly effects: Effect[];
  readonly palettes: string[];
  readonly #engine: Engine;
  /** second engine, only asked for effect defaults, so that the running effects are not disturbed */
  readonly #defaults: Engine;
  #inStep = false;
  #config = '';
  #state = '';

  private constructor(engine: Engine, defaults: Engine) {
    this.#engine = engine;
    this.#defaults = defaults;
    this.#defaults.configure({ leds: [{ start: 0, len: 16 }] });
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

  /** Hands the drawing over to WLED. False if it has more pixels or parts than WLED can handle or none at all. */
  sync(project: Project, paused: boolean): boolean {
    const outputs = engineConfig(project.items);
    this.#inStep = outputs !== null && project.items.length <= MAX_PARTS && totalPixels(project.items) <= MAX_PIXELS;
    if (!outputs || !this.#inStep) return false;
    const config = JSON.stringify(outputs);
    const state = JSON.stringify(wledState(project));
    const restart = config !== this.#config;
    if (!restart && state === this.#state) return true;
    if (restart) this.#engine.configure({ ...outputs, seed: Date.now() >>> 0 || 1 });
    this.#engine.setState(JSON.parse(state) as object);
    this.#config = config;
    this.#state = state;
    if (paused) for (let i = restart ? WARM_UP_FRAMES : 1; i > 0; i--) this.frame(FRAME_MS);
    return true;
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
