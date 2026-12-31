import type { EngineConfig } from '../engine/engine';
import { inWledOrder, isStrip, ledType, pixelCount, type Item, type Matrix, type Project } from './model';

/** MAX_LEDS_PER_BUS in WLED's const.h */
export const MAX_PER_OUTPUT = 2048;
/** most digital outputs on a normal ESP32 (const.h); S3, C3 and ESP8266 have fewer */
export const MAX_OUTPUTS = 16;
export const COLOR_ORDERS = ['GRB', 'RGB', 'BRG', 'RBG', 'BGR', 'GBR'];
/** names in WLED's LED settings (bus_manager.cpp) */
export const TYPE_NAMES: Record<number, string> = {
  22: 'WS281x RGB',
  27: 'APA106/PL9823 RGB',
  30: 'SK6812/WS2814 RGBW',
  31: 'TM1814 RGBW',
  32: 'WS2805 RGBCCT',
  51: 'APA102 RGB',
};

const starts = (items: Item[]) => {
  let at = 0;
  return inWledOrder(items).map((item) => {
    const start = at;
    at += pixelCount(item);
    return { item, start, length: at - start };
  });
};
export const matrixOf = (items: Item[]): Matrix | undefined => items.find((i) => !isStrip(i)) as Matrix | undefined;
export const totalPixels = (items: Item[]): number => items.reduce((sum, i) => sum + pixelCount(i), 0);

/** Outputs and matrix, field names as in cfg.json. Null while nothing is drawn. */
export function engineConfig(items: Item[]): Pick<EngineConfig, 'leds' | 'panels'> | null {
  if (!items.length) return null;
  const leds = starts(items).map(({ item, start, length }) => ({ start, len: length, type: ledType(item.type).wledType }));
  const m = matrixOf(items);
  if (!m) return { leds };
  const right = m.firstLed === 1 || m.firstLed === 2;
  return { leds, panels: [{ x: 0, y: 0, w: m.cols, h: m.rows, b: m.firstLed > 1, r: right, v: m.vertical, s: m.serpentine }] };
}

/** The look as a WLED JSON state: one segment per strip or matrix (SIM-35) */
export function wledState({ items, brightness }: Project): object {
  const m = matrixOf(items);
  const seg = starts(items).map(({ item, start, length }, id) => {
    let range: object = { start, stop: start + length };
    if (item === m) range = { start: 0, stop: m.cols, startY: 0, stopY: m.rows };
    else if (m) range = { ...range, startY: 0, stopY: 1 };
    const col = item.colors.map((c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)));
    return { id, ...range, n: item.name, on: true, fx: item.effect, ...item.settings, rev: item.reverse, sel: id === 0, col };
  });
  return { on: true, bri: brightness, transition: 0, seg };
}

export interface OutputRow {
  id: number;
  name: string;
  type: string;
  start: number;
  length: number;
  gpio: number | null;
  clockGpio: number | null;
  colorOrder: string;
}
/** Values for WLED's page "LED & Hardware" */
export const outputs = (items: Item[]): OutputRow[] =>
  starts(items).map(({ item, start, length }) => {
    const t = ledType(item.type);
    const clockGpio = t.clock ? item.clockGpio : null;
    return {
      id: item.id,
      name: item.name,
      type: TYPE_NAMES[t.wledType]!,
      start,
      length,
      gpio: item.gpio,
      clockGpio,
      colorOrder: item.colorOrder,
    };
  });

/** What must be settled before the values can be entered in WLED (SIM-51) */
export function openPoints(items: Item[]): { noPin: Item[]; samePin: Item[]; tooLong: Item[]; tooMany: boolean } {
  const pins = (i: Item) => [i.gpio, ...(ledType(i.type).clock ? [i.clockGpio] : [])];
  const used = new Map<number, number>();
  for (const p of items.flatMap(pins)) if (p !== null) used.set(p, (used.get(p) ?? 0) + 1);
  return {
    noPin: items.filter((i) => pins(i).includes(null)),
    samePin: items.filter((i) => pins(i).some((p) => p !== null && used.get(p)! > 1)),
    tooLong: items.filter((i) => pixelCount(i) > MAX_PER_OUTPUT),
    tooMany: items.length > MAX_OUTPUTS,
  };
}
