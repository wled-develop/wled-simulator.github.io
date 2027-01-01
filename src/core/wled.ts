import type { EngineConfig, Panel } from '../engine/engine';
import { panelCells } from './geometry';
import { segmentName, segmentsOf } from './segments';
import {
  inWledOrder,
  isMatrix,
  isStrip,
  ledType,
  matrixSize,
  panelCount,
  pixelCount,
  type Item,
  type Look,
  type Matrix,
  type Pins,
  type Project,
} from './model';

/** MAX_LEDS of WLED on an ESP32 (const.h) */
export const MAX_PIXELS = 16384;
/** WLED_MAX_PANELS (const.h), all matrices together */
export const MAX_PANELS = 18;
/** Highest start value the page "LED & Hardware" accepts (settings_leds.htm); it only checks this for own start values */
export const MAX_START = 8191;
/** Largest side of WLED's 2D field (setUpMatrix in FX_2Dfcn.cpp) */
export const MAX_FIELD = 255;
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

export interface Part {
  item: Item;
  /** first pixel and number of pixels */
  start: number;
  length: number;
  /** place of a matrix in WLED's 2D field */
  x: number;
  y: number;
}
export interface Layout {
  parts: Part[];
  /** WLED's 2D field, 0 x 0 without a matrix */
  width: number;
  height: number;
  /** places in the 2D field without an LED; WLED counts them, so strips begin behind them */
  gap: number;
  /** all places, the number WLED limits */
  end: number;
}
/**
 * WLED knows one 2D field in front and the strips behind it. Several matrices share the field, side by side or one below
 * the other, whichever leaves fewer places without an LED.
 */
export function layout(items: Item[]): Layout {
  const sizes = items.filter(isMatrix).map(matrixSize);
  const sum = (k: 0 | 1) => sizes.reduce((v, s) => v + s[k], 0);
  const max = (k: 0 | 1) => Math.max(0, ...sizes.map((s) => s[k]));
  const beside = [sum(0), max(1)] as const;
  const below = [max(0), sum(1)] as const;
  const fits = ([w, h]: readonly [number, number]) => w <= MAX_FIELD && h <= MAX_FIELD;
  const stacked = fits(below) && (!fits(beside) || below[0] * below[1] < beside[0] * beside[1]);
  const [width, height] = stacked ? below : beside;
  let leds = 0;
  let at = 0;
  const parts = inWledOrder(items).map((item): Part => {
    const length = pixelCount(item);
    if (isStrip(item)) leds = Math.max(leds, width * height);
    const part = { item, start: leds, length, x: 0, y: 0 };
    leds += length;
    if (isStrip(item)) return part;
    const [w, h] = matrixSize(item);
    const place = stacked ? { y: at } : { x: at };
    at += stacked ? h : w;
    return { ...part, ...place };
  });
  const gap = width * height - items.filter(isMatrix).reduce((v, m) => v + pixelCount(m), 0);
  return { parts, width, height, gap, end: Math.max(leds, width * height) };
}

/** Why WLED cannot take over the drawing */
export function exceeded(items: Item[]): 'panels' | 'field' | 'pixels' | null {
  if (items.filter(isMatrix).reduce((v, m) => v + panelCount(m), 0) > MAX_PANELS) return 'panels';
  const { width, height, end } = layout(items);
  if (width > MAX_FIELD || height > MAX_FIELD) return 'field';
  return end > MAX_PIXELS ? 'pixels' : null;
}
export const totalPixels = (items: Item[]): number => items.reduce((sum, i) => sum + pixelCount(i), 0);

/** Panels with the field names of cfg.json, in the order of the data; id = matrix, n = WLED's number of the panel */
export const panelRows = (items: Item[]): { id: number; n: number; panel: Required<Panel> }[] =>
  layout(items)
    .parts.flatMap(({ item: m, x, y }) => {
      if (isStrip(m)) return [];
      const right = m.firstLed === 1 || m.firstLed === 2;
      const wiring = { w: m.cols, h: m.rows, b: m.firstLed > 1, r: right, v: m.vertical, s: m.serpentine };
      return panelCells(m).map(([col, row]) => ({ id: m.id, panel: { x: x + col * m.cols, y: y + row * m.rows, ...wiring } }));
    })
    .map((p, n) => ({ ...p, n }));
export const panels = (items: Item[]): Required<Panel>[] => panelRows(items).map((p) => p.panel);

/** Outputs and matrix, field names as in cfg.json. Null while nothing is drawn. */
export function engineConfig(items: Item[]): Pick<EngineConfig, 'leds' | 'panels'> | null {
  if (!items.length) return null;
  const leds = outputs(items).map((o) => ({ start: o.start, len: o.length, type: o.wledType }));
  const matrix = panels(items);
  return matrix.length ? { leds, panels: matrix } : { leds };
}

/** Effect, settings and colours of a segment with WLED's names */
export const lookState = (l: Look): object => ({
  fx: l.effect,
  ...l.settings,
  rev: l.reverse,
  col: l.colors.map((c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16))),
});

/** The look as a WLED JSON state: one segment per matrix, at least one per strip (SIM-35) */
export function wledState({ items, brightness }: Project): { seg: Record<string, unknown>[] } & Record<string, unknown> {
  const { parts, width } = layout(items);
  const seg = parts.flatMap(({ item, start: first, x, y }) =>
    segmentsOf(item).flatMap(({ look, start, length }, k) => {
      if (length < 1) return [];
      let range: object = { start: first + start, stop: first + start + length };
      if (isMatrix(item)) {
        const [w, h] = matrixSize(item);
        range = { start: x, stop: x + w, startY: y, stopY: y + h };
      } else if (width) range = { ...range, startY: 0, stopY: 1 };
      return [{ ...range, n: segmentName(item, k), on: true, ...lookState(look) }];
    }),
  );
  return { on: true, bri: brightness, transition: 0, seg: seg.map((s, id) => ({ id, ...s, sel: id === 0 })) };
}
/** Segments WLED needs for the drawing */
export const segmentCount = (items: Item[]): number => items.flatMap(segmentsOf).filter((s) => s.length > 0).length;

/** Pieces of a matrix that can have an output of their own: whole panels, or whole rows if there are more outputs than panels */
const pieces = (m: Matrix, count: number) => {
  const all = panelCount(m);
  return count <= all ? all : all * (m.vertical ? m.cols : m.rows);
};
export const maxOutputs = (m: Matrix): number => Math.min(MAX_OUTPUTS, pieces(m, Infinity));

/** Outputs of a part. A matrix is divided as evenly as possible. */
export function lines(i: Item): (Pins & { length: number })[] {
  const first = { gpio: i.gpio, clockGpio: i.clockGpio };
  if (isStrip(i)) return [{ ...first, length: pixelCount(i) }];
  const pins = [first, ...i.moreOutputs].slice(0, Math.min(i.outputs, maxOutputs(i)));
  const count = pieces(i, pins.length);
  const share = Math.floor(count / pins.length);
  const more = count % pins.length;
  return pins.map((p, k) => ({ ...p, length: ((share + (k < more ? 1 : 0)) * pixelCount(i)) / count }));
}
/** Changes the pins of one output */
export const withPins = (i: Item, line: number, next: Partial<Pins>): Item =>
  line === 0 || isStrip(i)
    ? { ...i, ...next }
    : { ...i, moreOutputs: i.moreOutputs.map((p, k) => (k === line - 1 ? { ...p, ...next } : p)) };
/** Changes the number of outputs. Pins stay even with fewer outputs, because typing "12" passes through "1". */
export const withOutputs = (m: Matrix, count: number): Matrix => ({
  ...m,
  outputs: count,
  moreOutputs: Array.from(
    { length: Math.max(count - 1, m.moreOutputs.length) },
    (_, k) => m.moreOutputs[k] ?? { gpio: null, clockGpio: null },
  ),
});

export interface OutputRow {
  id: number;
  /** number of the output within its matrix, from 0 */
  line: number;
  name: string;
  type: string;
  wledType: number;
  clock: boolean;
  start: number;
  length: number;
  gpio: number | null;
  clockGpio: number | null;
  colorOrder: string;
}
/** Values for WLED's page "LED & Hardware" */
export const outputs = (items: Item[]): OutputRow[] =>
  layout(items).parts.flatMap(({ item, start }) => {
    const { wledType, clock } = ledType(item.type);
    const all = lines(item);
    let at = start;
    return all.map(({ gpio, clockGpio, length }, line) => {
      const from = at;
      at += length;
      return {
        id: item.id,
        line,
        name: all.length > 1 ? `${item.name} (${line + 1}/${all.length})` : item.name,
        type: TYPE_NAMES[wledType]!,
        wledType,
        clock,
        start: from,
        length,
        gpio,
        clockGpio: clock ? clockGpio : null,
        colorOrder: item.colorOrder,
      };
    });
  });

/** What must be settled before the values can be entered in WLED (SIM-51) */
export function openPoints(items: Item[]): { noPin: Item[]; samePin: Item[]; tooLong: Item[]; outputs: number } {
  const pins = (i: Item) => lines(i).flatMap((l) => [l.gpio, ...(ledType(i.type).clock ? [l.clockGpio] : [])]);
  const used = new Map<number, number>();
  for (const p of items.flatMap(pins)) if (p !== null) used.set(p, (used.get(p) ?? 0) + 1);
  return {
    noPin: items.filter((i) => pins(i).includes(null)),
    samePin: items.filter((i) => pins(i).some((p) => p !== null && used.get(p)! > 1)),
    tooLong: items.filter((i) => lines(i).some((l) => l.length > MAX_PER_OUTPUT)),
    outputs: items.reduce((n, i) => n + lines(i).length, 0),
  };
}
