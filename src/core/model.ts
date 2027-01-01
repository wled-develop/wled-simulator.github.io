import types from '../../data/led-types.json';

/** Position on the drawing area (1280 × 800 units, independent of the screen size) */
export type Pt = [number, number];
export const AREA = { width: 1280, height: 800 };

export type Shape = 'line' | 'arc' | 'rect' | 'circle';
export const SHAPES: Shape[] = ['line', 'arc', 'rect', 'circle'];

/** One drawn shape of a strip (SIM-10). Sizes are in metres; the drawing itself is only symbolic (SIM-06). */
export interface Section {
  shape: Shape;
  /** line: corners; arc: start, middle, end; rect: top left, bottom right; circle: two opposite points */
  points: Pt[];
  length: number;
  /** data runs against the drawing direction */
  reversed: boolean;
  /** the size follows from the drawing and the scale of the photo (SIM-06); typing a size ends that */
  measured: boolean;
  /** rect: start point as edge number (clockwise from the top left) plus share of that edge; circle: angle */
  start: number;
  /** only used by rect */
  width: number;
  height: number;
}

/** Effect settings with WLED's names (sx, ix, c1, o1, pal, ...) */
export type Settings = Record<string, number | boolean>;
/** What WLED loads as defaults of an effect */
export const SETTING_KEYS = ['sx', 'ix', 'pal', 'c1', 'c2', 'c3', 'o1', 'o2', 'o3', 'm12', 'si', 'mi', 'rY', 'mY', 'tp'];

/** What one WLED segment shows */
export interface Look {
  effect: number;
  settings: Settings;
  /** WLED's "reverse effect" */
  reverse: boolean;
  colors: [string, string, string];
}
/** A further segment of a strip with an effect of its own (SIM-35) */
export interface Segment extends Look {
  /** where it begins: number of the section plus share of that section, so it stays in place when a length changes */
  from: number;
}

/** The look is that of the first segment */
interface Common extends Look {
  id: number;
  name: string;
  /** id in data/led-types.json */
  type: string;
  gpio: number | null;
  /** second pin of types with a clock line */
  clockGpio: number | null;
  colorOrder: string;
  /** LEDs that light up together as one pixel. Strips: fixed by the type (SIM-24); a matrix takes the value of its type and ignores this field */
  group: number;
}
/** A chain of sections that WLED controls as one strip */
export interface Strip extends Common {
  kind: 'strip';
  sections: Section[];
  perM: number;
  /** segments after the first one, in the order of the data */
  segments: Segment[];
  /** pixels of the WLED output this strip was imported from, see retyped() */
  devicePixels?: number;
}
/** Way of the data through a grid. Corners are numbered clockwise from the top left. */
export interface Wiring {
  first: number;
  vertical: boolean;
  serpentine: boolean;
}
/** Pins of one output */
export type Pins = Pick<Common, 'gpio' | 'clockGpio'>;
/** One or more equal panels next to each other that show one picture (SIM-07) */
export interface Matrix extends Common {
  kind: 'matrix';
  points: [Pt, Pt];
  /** size and wiring of each panel */
  cols: number;
  rows: number;
  firstLed: number;
  vertical: boolean;
  serpentine: boolean;
  /** how many panels, and the way of the data from panel to panel */
  panels: Wiring & { across: number; down: number };
  /** number of outputs, if one is not enough for all pixels */
  outputs: number;
  /** pins from the second output on (the first are in gpio and clockGpio); may hold more than are in use */
  moreOutputs: Pins[];
}
export type Item = Strip | Matrix;
export interface Project {
  items: Item[];
  /** WLED's master brightness, 1-255 */
  brightness: number;
}

/** What the drawing of a strip needs, see the Calculator */
interface StripDrawing {
  pcb: 'white' | 'black';
  widthMm: number;
  pins: string[];
  led: '5050-4' | '5050-6' | '5050-8' | '5050-10' | '3535' | 'cob';
  ic: boolean;
  segment: number;
}
export interface LedType {
  id: string;
  name: string;
  voltage: number;
  description: { de: string; en: string };
  channels: 'rgb' | 'rgbw' | 'rgbcct';
  form: string;
  clock: boolean;
  group: number;
  perM: number[];
  wledType: number;
  /** watts of 150 LEDs with all channels at full brightness */
  maxPower150: number;
  look?: StripDrawing;
}
export const LED_TYPES = types as LedType[];
export const ledType = (id: string): LedType => LED_TYPES.find((t) => t.id === id) ?? LED_TYPES[0]!;
/** LEDs in single housings on a cable have no fixed density: 10 housings per metre, as the 12 mm string has */
export const defaultDensity = (t: LedType): number => {
  if (t.perM.includes(60)) return 60;
  return t.perM[0] ?? (['string', 'single', 'pixel'].includes(t.form) ? 10 * t.group : 60);
};

export const isStrip = (i: Item): i is Strip => i.kind === 'strip';
export const isMatrix = (i: Item): i is Matrix => i.kind === 'matrix';
export const panelCount = (m: Matrix): number => m.panels.across * m.panels.down;
/** Width and height of all panels together, in pixels */
export const matrixSize = (m: Matrix): [number, number] => [m.cols * m.panels.across, m.rows * m.panels.down];
const matrixPixels = (m: Matrix) => panelCount(m) * m.cols * m.rows;
const round = (v: number, digits: number) => Number(v.toFixed(digits));

export const totalLength = (s: Strip): number =>
  round(
    s.sections.reduce((a, q) => a + q.length, 0),
    3,
  );
/** Single LEDs, rounded up like in the Calculator (SIM-22). In a matrix a pixel has as many LEDs as its type groups. */
export const ledCount = (i: Item): number => {
  const t = ledType(i.type);
  if (!isStrip(i)) return matrixPixels(i) * t.group;
  const block = blockSize(t) ?? 1; // a block cannot be cut
  return Math.ceil(round((totalLength(i) * i.perM) / block, 6)) * block;
};
/** LEDs of a sealed block, null for types without blocks. Visitors count blocks; the density stays in single LEDs, as in the Calculator. */
export const blockSize = (t: LedType): number | null => (t.form === 'pixel' ? t.group : null);
export const MAX_PER_M = 2000;
/** Density with whole blocks; older projects may have another one */
export const wholeBlocks = (t: LedType, perM: number): number => {
  const block = blockSize(t) ?? 1;
  return Math.min(Math.ceil(perM / block), Math.floor(MAX_PER_M / block)) * block;
};
/** Pixels per metre, with at most two decimals */
export const pixelsPerM = (s: Strip): number => round(s.perM / s.group, 2);

/** Pixels as counted by WLED, rounded up like in the Calculator */
export const pixelCount = (i: Item): number =>
  isStrip(i) ? Math.max(1, Math.ceil(round((totalLength(i) * i.perM) / i.group, 6))) : matrixPixels(i);

/** Length that gives exactly this number of pixels: in whole centimetres if possible, otherwise in millimetres */
export function lengthFor(pixels: number, s: Pick<Strip, 'perM' | 'group'>): number {
  const exact = round((pixels * s.group) / s.perM, 6);
  const gives = (length: number) => Math.ceil(round((length * s.perM) / s.group, 6)) === pixels;
  const cm = [Math.floor(round(exact * 100, 4)) / 100, Math.ceil(round(exact * 100, 4)) / 100].find(gives);
  return cm ?? Math.floor(round(exact * 1000, 3)) / 1000;
}

/** Does the strip still have the pixel count it was imported with? */
export const asImported = (s: Strip): boolean => s.devicePixels === pixelCount(s);
/** A copy that stands for this number of pixels of the device, or for none */
export function withDevicePixels(s: Strip, pixels: number | null): Strip {
  const next = { ...s };
  if (pixels === null) delete next.devicePixels;
  else next.devicePixels = pixels;
  return next;
}

/**
 * New type or density of a strip. One that still has the pixel count of the WLED output it was imported from keeps it and
 * changes its length instead (TODO 162): the file says how many pixels there are, but neither the product nor its
 * density. Lengths measured in the photo follow the drawing and stay, and so do lengths that would vanish or could not
 * give the count.
 */
export function retyped(strip: Strip, change: Partial<Pick<Strip, 'type' | 'perM' | 'group'>>): Strip {
  const next = { ...strip, ...change };
  if (!asImported(strip) || strip.sections.some((s) => s.measured)) return next;
  const pixels = pixelCount(strip);
  const target = lengthFor(pixels, next);
  const factor = target / totalLength(strip);
  let rest = target;
  let usable = true;
  const sections = strip.sections.map((s, k) => {
    // the last section takes what rounding leaves over
    const length = round(k === strip.sections.length - 1 ? rest : s.length * factor, 3);
    rest -= length;
    const resized = { ...s, length };
    if (s.shape === 'rect') {
      const width = round(s.width * factor, 3);
      setRectSize(resized, width, round(length / 2 - width, 4));
      usable &&= resized.width > 0 && resized.height > 0;
    }
    usable &&= length > 0;
    return resized;
  });
  const resized = { ...next, sections };
  return usable && pixelCount(resized) === pixels ? resized : next;
}

/** Number of LEDs up to the end of each section */
export function sectionEnds(s: Strip): number[] {
  const leds = pixelCount(s) * s.group;
  const total = totalLength(s) || 1;
  let length = 0;
  return s.sections.map((q, k) => {
    length += q.length;
    return k === s.sections.length - 1 ? leds : Math.min(leds, Math.round((leds * length) / total));
  });
}

/** WLED has one 2D field in front, strips follow behind it */
export const inWledOrder = (items: Item[]): Item[] => [...items.filter(isMatrix), ...items.filter(isStrip)];

export const setRectSize = (s: Section, width: number, height: number): void => {
  s.width = width;
  s.height = height;
  s.length = round(2 * (width + height), 3);
};

export const newSection = (shape: Shape, points: Pt[], length = 2): Section => ({
  shape,
  points,
  length,
  reversed: false,
  measured: false,
  start: 0,
  width: 0.5,
  height: 0.5,
});

const common = (id: number, name: string): Common => ({
  id,
  name,
  type: 'ws2812b-5v',
  effect: 9, // Rainbow
  settings: {},
  reverse: false,
  colors: ['#ff8000', '#000000', '#0040ff'],
  gpio: null,
  clockGpio: null,
  colorOrder: 'GRB',
  group: 1,
});
export const newStrip = (id: number, name: string, sections: Section[]): Strip => ({
  ...common(id, name),
  kind: 'strip',
  sections,
  perM: 60,
  segments: [],
});
export const newMatrix = (id: number, name: string, points: [Pt, Pt]): Matrix => ({
  ...common(id, name),
  kind: 'matrix',
  effect: 146, // Noise2D
  points,
  cols: 16,
  rows: 16,
  firstLed: 0,
  vertical: false,
  serpentine: true,
  panels: { across: 1, down: 1, first: 0, vertical: false, serpentine: true },
  outputs: 1,
  moreOutputs: [],
});
/** Corner of the drawing at which the data comes in: first panel and first LED (SIM-16) */
export const startingAt = (m: Matrix, corner: number): Matrix => ({ ...m, firstLed: corner, panels: { ...m.panels, first: corner } });
