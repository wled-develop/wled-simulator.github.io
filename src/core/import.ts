import { defaultDensity, ledType, LED_TYPES, newMatrix, newSection, newStrip, type Item, type Matrix, type Strip } from './model';
import { COLOR_ORDERS } from './wled';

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

/** The one matrix the simulator can show: a single panel that is exactly the first output */
function matrixFrom(v: unknown, first: Output): Pick<Matrix, 'cols' | 'rows' | 'firstLed' | 'vertical' | 'serpentine'> | null {
  const panels = list(object(v).panels);
  const p = object(panels[0]);
  const cols = integer(p.w, 2, 255);
  const rows = integer(p.h, 2, 255);
  if (panels.length !== 1 || !cols || !rows || p.x || p.y || first.start !== 0 || first.length !== cols * rows) return null;
  const firstLed = p.b ? (p.r ? 2 : 3) : p.r ? 1 : 0;
  return { cols, rows, firstLed, vertical: !!p.v, serpentine: !!p.s };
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

  const matrix = led.matrix ? matrixFrom(led.matrix, outputs[0]!) : null;
  if (led.matrix && !matrix) notes.add('matrix');
  const strips = outputs.length - (matrix ? 1 : 0);
  const right = matrix ? 800 : 1180;
  const items = outputs.map((o, index): Item => {
    const id = index + 1;
    const type = ledType(o.type);
    const common = { type: type.id, gpio: o.pins[0]!, clockGpio: type.clock ? o.pins[1]! : null, colorOrder: o.colorOrder };
    if (matrix && index === 0) {
      const unit = 340 / Math.max(matrix.cols, matrix.rows);
      const size = [Math.max(40, matrix.cols * unit), Math.max(40, matrix.rows * unit)] as const;
      const corner = [1030 - size[0] / 2, 400 - size[1] / 2] as const;
      return { ...newMatrix(id, names.matrix(id), [[...corner], [corner[0] + size[0], corner[1] + size[1]]]), ...common, ...matrix };
    }
    const n = matrix ? index : index + 1;
    const y = Math.round((800 * n) / (strips + 1));
    const size = { perM: defaultDensity(type), group: type.group };
    const line = newSection('line', [[100, y], [right, y]], lengthFor(o.length, size)); // prettier-ignore
    return { ...newStrip(id, names.strip(id), [line]), ...common, ...size };
  });
  return { items, notes: [...notes] };
}
