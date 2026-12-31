import { parseEffect, type Effect } from './effects';
import { DEFAULT_VERSION, ENGINES, type EngineModule, type WledVersion } from './versions';

/** LED output; field names as in WLED's cfg.json (hw.led.ins) */
export interface LedOutput {
  start: number;
  len: number;
  /** WLED LED type, 22 = WS281x (default) */
  type?: number;
  rev?: boolean;
  /** automatic white mode for RGBW types */
  rgbwm?: number;
}
/** Matrix panel; field names as in cfg.json (hw.led.matrix.panels) */
export interface Panel {
  x: number;
  y: number;
  w: number;
  h: number;
  b?: boolean;
  r?: boolean;
  v?: boolean;
  s?: boolean;
}
export interface EngineConfig {
  leds: LedOutput[];
  panels?: Panel[];
  /** start value of the random numbers; the same seed gives the same pictures */
  seed?: number;
  /** local time in seconds since 1970 for clock effects; default: now */
  time?: number;
}

const localSeconds = () => Math.floor(Date.now() / 1000) - new Date().getTimezoneOffset() * 60;

/**
 * The original WLED effect engine in the browser. It is controlled with WLED JSON states, i.e. the
 * same format that WLED stores as presets. Load a new engine for a run that must be repeatable.
 */
export class Engine {
  readonly version: WledVersion;
  readonly #module: EngineModule;

  private constructor(version: WledVersion, module: EngineModule) {
    this.version = version;
    this.#module = module;
  }

  static async load(version: WledVersion = DEFAULT_VERSION): Promise<Engine> {
    const factory = await ENGINES[version]();
    return new Engine(version, await factory());
  }

  configure(config: EngineConfig): number {
    const pixels = this.#module.ccall(
      'engine_configure',
      'number',
      ['string'],
      [JSON.stringify({ time: localSeconds(), ...config })],
    ) as number;
    if (pixels < 0) throw new Error('unusable LED configuration');
    return pixels;
  }

  setState(state: object): void {
    if (this.#module.ccall('engine_set_state', 'number', ['string'], [JSON.stringify(state)]) !== 0) throw new Error('invalid state');
  }

  getState(): Record<string, unknown> {
    return JSON.parse(this.#module.ccall('engine_get_state', 'string', [], []) as string) as Record<string, unknown>;
  }

  /** Advance WLED's clock (at most 250 ms per call); WLED renders when a frame is due. */
  frame(ms: number): void {
    this.#module.ccall('engine_frame', null, ['number'], [ms]);
  }

  /** Colours as sent to the LEDs (0xWWRRGGBB, gamma corrected). The view is only valid until the next call. */
  pixels(): Uint32Array {
    const start = (this.#module.ccall('engine_pixels', 'number', [], []) as number) >>> 2;
    const count = this.#module.ccall('engine_pixel_count', 'number', [], []) as number;
    return this.#module.HEAPU32.subarray(start, start + count);
  }

  /** global brightness 0-255, applied by the LED driver and therefore not part of pixels() */
  brightness(): number {
    return this.#module.ccall('engine_brightness', 'number', [], []) as number;
  }

  effects(): Effect[] {
    const count = this.#module.ccall('engine_effect_count', 'number', [], []) as number;
    return Array.from({ length: count }, (_, id) =>
      parseEffect(id, this.#module.ccall('engine_effect', 'string', ['number'], [id]) as string),
    ).filter((e) => e !== null);
  }

  palettes(): string[] {
    return JSON.parse(this.#module.ccall('engine_palettes', 'string', [], []) as string) as string[];
  }
}
