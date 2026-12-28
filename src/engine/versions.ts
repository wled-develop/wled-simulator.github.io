/** Loaders of the WLED engines, one chunk per WLED version (SIM-37, SIM-38). Built by `npm run engine:build`. */
export interface EngineModule {
  ccall(name: string, returns: 'number' | 'string' | null, argTypes: ('number' | 'string')[], args: (number | string)[]): unknown;
  HEAPU32: Uint32Array;
}
export type EngineFactory = (options?: { locateFile?: (file: string) => string }) => Promise<EngineModule>;

export const ENGINES = {
  '16.1.0': async () => (await import('./generated/wled-16.1.0.mjs')).default as EngineFactory,
} satisfies Record<string, () => Promise<EngineFactory>>;

export type WledVersion = keyof typeof ENGINES;
export const DEFAULT_VERSION: WledVersion = '16.1.0';
