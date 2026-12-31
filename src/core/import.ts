import {
  defaultDensity,
  ledType,
  LED_TYPES,
  matrixSize,
  newMatrix,
  newSection,
  newStrip,
  pixelCount,
  type Item,
  type Matrix,
  type Pins,
  type Strip,
  type Wiring,
} from './model';
import { COLOR_ORDERS, exceeded, lines, MAX_PANELS, maxOutputs, panels, withOutputs } from './wled';

/** What could not be taken over one to one; each one is told to the visitor */
export const IMPORT_NOTES = ['skipped', 'type', 'matrix', 'order', 'extras'] as const;
export type ImportNote = (typeof IMPORT_NOTES)[number];
export interface Imported {
  items: Item[];
  notes: ImportNote[];
}
interface Names {
  strip: (n: number) => string;
  matrix: (n: number) => string;
}

type Raw = Record<string, unknown>;
const object = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);
const integer = (v: unknown, min: number, max: number): number | null =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : null;

/** Limits against broken files: WLED handles far fewer outputs and 16384 LEDs */
const MAX_OUTPUTS = 100;
const MAX_LENGTH = 65535;

/** Digital types of WLED that are not in the LED list, with a listed type that has the same colour channels where there is one */
const REPLACEMENTS: Record<number, number> = {
  19: 22, // white only, 3 LEDs per chip
  21: 22, // amber, warm and cold white
  23: 22, // GS8608
  24: 22, // WS2811 with 400 kHz
  25: 22, // TM1829
  26: 22, // UCS8903
  28: 32, // FW1906, RGB and two whites
  29: 30, // UCS8904, RGBW
  33: 22, // TM1914
  34: 32, // SM16825, RGB and two whites
  50: 51, // WS2801, with clock like the next three
  52: 51, // LPD8806
  53: 51, // P9813
  54: 51, // LPD6803
};

interface Output {
  start: number;
  length: number;
  type: string;
  pins: (number | null)[];
  colorOrder: string;
}

const pinsOf = ({ pins, type }: Output): Pins => ({ gpio: pins[0]!, clockGpio: ledType(type).clock ? pins[1]! : null });

/** Type numbers from WLED's const.h. The file does not say which product it is, so the first one that fits is taken. */
function typeFor(wledType: number): { id: string; exact: boolean } | null {
  const replaced = REPLACEMENTS[wledType];
  const found = LED_TYPES.find((t) => t.wledType === (replaced ?? wledType));
  return found ? { id: found.id, exact: replaced === undefined } : null; // null: relays, analog strips, HUB75 panels, network
}

/** Length in whole centimetres that gives exactly this number of pixels */
function lengthFor(pixels: number, s: Pick<Strip, 'perM' | 'group'>): number {
  return Math.floor(Number(((pixels * s.group * 100) / s.perM).toFixed(6))) / 100;
}

const flags = [false, true];
const WIRINGS: Wiring[] = [0, 1, 2, 3].flatMap((first) =>
  flags.flatMap((vertical) => flags.map((s) => ({ first, vertical, serpentine: !s }))),
);

/**
 * A matrix the simulator can show: equal panels without gaps, wired in one of the usual ways, on one or more outputs of
 * the same kind that share it evenly. Also returns how many outputs it takes.
 */
function matrixFrom(v: unknown, all: Output[]): { matrix: Matrix; used: number } | null {
  const { mpc, panels: found } = object(v);
  const raw = list(found).slice(0, integer(mpc ?? 1, 1, MAX_PANELS) ?? MAX_PANELS).map(object); // prettier-ignore
  const p = raw[0];
  const cols = integer(p?.w, 2, 255);
  const rows = integer(p?.h, 2, 255);
  if (!p || !cols || !rows) return null;
  const count = (key: 'x' | 'y') => new Set(raw.map((q) => q[key] ?? 0)).size;
  const [across, down] = [count('x'), count('y')];
  if (across * down !== raw.length) return null;
  const is = raw.map((q) => ({ x: q.x ?? 0, y: q.y ?? 0, w: q.w, h: q.h, b: !!q.b, r: !!q.r, v: !!q.v, s: !!q.s }));
  const firstLed = p.b ? (p.r ? 2 : 3) : p.r ? 1 : 0;
  const base = { ...newMatrix(1, '', [[0, 0], [1, 1]]), cols, rows, firstLed, vertical: !!p.v, serpentine: !!p.s }; // prettier-ignore
  const matrix = WIRINGS.map((w): Matrix => ({ ...base, panels: { across, down, ...w } })).find((m) =>
    panels([m]).every((q, k) => (Object.keys(q) as (keyof typeof q)[]).every((key) => q[key] === is[k]![key])),
  );
  if (!matrix || exceeded([matrix])) return null;
  const total = pixelCount(matrix);
  let used = 0;
  for (let at = 0; at < total; used++) {
    const o = all[used];
    if (!o || o.start !== at || o.type !== all[0]!.type || o.colorOrder !== all[0]!.colorOrder) return null;
    at += o.length;
  }
  if (used > maxOutputs(matrix)) return null;
  const whole = withOutputs(matrix, used);
  return lines(whole).every((l, k) => l.length === all[k]!.length) ? { matrix: whole, used } : null;
}

/**
 * Outputs and matrix from WLED's cfg.json (SIM-52). Reads the LED settings only, nothing about network or access data
 * (SIM-54). The file knows neither position nor size: the parts are laid out side by side and the visitor arranges them.
 * Null if it is not a WLED configuration or has no LED output that can be shown.
 */
export function importConfig(json: string, names: Names): Imported | null {
  let hw: Raw;
  try {
    hw = object(object(JSON.parse(json)).hw);
  } catch {
    return null;
  }
  const led = object(hw.led);
  const notes = new Set<ImportNote>();
  if (list(hw.com).length) notes.add('extras'); // colour order of single LED ranges
  const outputs: Output[] = [];
  for (const v of list(led.ins).slice(0, MAX_OUTPUTS)) {
    const o = object(v);
    const type = typeFor((integer(o.type, 0, 255) ?? 22) & 127); // the top bit is WLED's "off refresh"
    const length = integer(o.len ?? 1, 1, MAX_LENGTH);
    if (!type || !length) {
      notes.add('skipped');
      continue;
    }
    if (!type.exact) notes.add('type');
    const order = integer(o.order ?? 0, 0, 255) ?? 0; // upper half: swapped white channel
    if (o.rev || o.skip || order > 15) notes.add('extras');
    const [data, clock] = list(o.pin).map((p) => integer(p, 0, 48));
    outputs.push({
      start: integer(o.start ?? 0, 0, MAX_LENGTH) ?? 0,
      length,
      type: type.id,
      pins: [data ?? null, clock ?? null],
      colorOrder: COLOR_ORDERS[order & 15] ?? 'GRB',
    });
  }
  if (!outputs.length) return null;
  if (list(led.ins).length > MAX_OUTPUTS) notes.add('skipped');
  outputs.sort((a, b) => a.start - b.start);
  let next = 0;
  for (const o of outputs) {
    if (o.start !== next) notes.add('order');
    next += o.length;
  }

  const found = led.matrix ? matrixFrom(led.matrix, outputs) : null;
  if (led.matrix && !found) notes.add('matrix');
  const common = (o: Output) => {
    const type = ledType(o.type);
    return { type: type.id, ...pinsOf(o), colorOrder: o.colorOrder };
  };
  const items: Item[] = [];
  if (found) {
    const { matrix, used } = found;
    const [cols, rows] = matrixSize(matrix);
    const unit = 340 / Math.max(cols, rows);
    const size = [Math.max(40, cols * unit), Math.max(40, rows * unit)] as const;
    const corner = [1030 - size[0] / 2, 400 - size[1] / 2] as const;
    items.push({
      ...matrix,
      name: names.matrix(1),
      points: [[...corner], [corner[0] + size[0], corner[1] + size[1]]],
      ...common(outputs[0]!),
      moreOutputs: outputs.slice(1, used).map(pinsOf),
    });
  }
  const strips = outputs.slice(found?.used ?? 0);
  const right = found ? 800 : 1180;
  strips.forEach((o, index) => {
    const id = items.length + 1;
    const type = ledType(o.type);
    const y = Math.round((800 * (index + 1)) / (strips.length + 1));
    const size = { perM: defaultDensity(type), group: type.group };
    const line = newSection('line', [[100, y], [right, y]], lengthFor(o.length, size)); // prettier-ignore
    items.push({ ...newStrip(id, names.strip(id), [line]), ...common(o), ...size });
  });
  return { items, notes: [...notes] };
}
