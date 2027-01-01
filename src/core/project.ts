import { isScene, type Scene } from './examples';
import { IMPORT_NOTES, type ImportNote } from './import';
import { MAX_OUTPUTS, MAX_PANELS } from './wled';
import { followScale, MAX_LENGTH, MIN_LENGTH, type Scale } from './scale';
import {
  LED_TYPES,
  ledType,
  MAX_PER_M,
  newMatrix,
  SETTING_KEYS,
  SHAPES,
  wholeBlocks,
  type Item,
  type Look,
  type Matrix,
  type Pins,
  type Project,
  type Pt,
  type Section,
  type Segment,
  type Settings,
  type Strip,
} from './model';

/** Raise it when an older page could no longer read the file correctly. Sharing needs the server to know the new format first. */
export const FORMAT = 3; // 2: several matrices, panels and outputs; 3: segments
const APP = 'wled-simulator';

/** Everything a visitor can save (SIM-60) */
export interface SavedProject extends Project {
  photoLevel: number;
  glow: number;
  /** the visitor's own photo as data URL; null = picture of the example */
  photo: string | null;
  scene: Scene;
  scale: Scale | null;
  /** what an import from WLED could not take over (SIM-53) */
  importNotes: ImportNote[];
}
export type ReadResult = { project: SavedProject } | { error: 'invalid' | 'newer' };

/** Far beyond what can be drawn on the page, so that every state of the page can be read again */
const FAR = 100_000;
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

export const isPhoto = (v: string): boolean => PHOTO.test(v);

class Invalid extends Error {}
type Raw = Record<string, unknown>;

const object = (v: unknown): Raw => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Invalid();
  return v as Raw;
};
const list = (v: unknown, min: number, max: number): unknown[] => {
  if (!Array.isArray(v) || v.length < min || v.length > max) throw new Invalid();
  return v;
};
const number = (v: unknown, min: number, max: number): number => {
  if (typeof v !== 'number' || !(v >= min && v <= max)) throw new Invalid();
  return v;
};
const integer = (v: unknown, min: number, max: number): number => {
  if (!Number.isInteger(v)) throw new Invalid();
  return number(v, min, max);
};
const flag = (v: unknown): boolean => {
  if (typeof v !== 'boolean') throw new Invalid();
  return v;
};
const text = (v: unknown, pattern: RegExp): string => {
  if (typeof v !== 'string' || !pattern.test(v)) throw new Invalid();
  return v;
};
const oneOf = <T>(v: unknown, values: readonly T[]): T => {
  if (!values.includes(v as T)) throw new Invalid();
  return v as T;
};
const pin = (v: unknown) => (v === null ? null : integer(v, 0, 48));
const point = (v: unknown): Pt => {
  const [x, y] = list(v, 2, 2);
  return [number(x, -FAR, FAR), number(y, -FAR, FAR)];
};

function section(v: unknown): Section {
  const s = object(v);
  const shape = oneOf(s.shape, SHAPES);
  const count = shape === 'arc' ? 3 : 2;
  return {
    shape,
    points: list(s.points, count, shape === 'line' ? 10_000 : count).map(point),
    length: number(s.length, 0, FAR),
    reversed: flag(s.reversed),
    measured: s.measured === undefined ? false : flag(s.measured), // files from before the scale
    start: number(s.start, -1000, 1000),
    width: number(s.width, 0, FAR),
    height: number(s.height, 0, FAR),
  };
}

function settings(v: unknown): Settings {
  const s = object(v);
  return Object.fromEntries(
    SETTING_KEYS.filter((k) => s[k] !== undefined).map((k) => [k, typeof s[k] === 'boolean' ? s[k] : integer(s[k], 0, 255)]),
  );
}

function scale(v: unknown): Scale {
  const s = object(v);
  const [a, b] = list(s.points, 2, 2).map(point);
  return { points: [a!, b!], length: s.length === null ? null : number(s.length, MIN_LENGTH, MAX_LENGTH) };
}

const pins = (v: unknown): Pins => {
  const p = object(v);
  return { gpio: pin(p.gpio), clockGpio: pin(p.clockGpio) };
};
function panels(v: unknown): Matrix['panels'] {
  const p = object(v);
  const across = integer(p.across, 1, MAX_PANELS);
  const down = integer(p.down, 1, Math.floor(MAX_PANELS / across));
  return { across, down, first: integer(p.first, 0, 3), vertical: flag(p.vertical), serpentine: flag(p.serpentine) };
}

function look(i: Raw): Look {
  const [c1, c2, c3] = list(i.colors, 3, 3).map((c) => text(c, /^#[0-9a-f]{6}$/i));
  return {
    effect: integer(i.effect, 0, 255),
    settings: settings(i.settings),
    reverse: flag(i.reverse),
    colors: [c1!, c2!, c3!],
  };
}
function segments(v: unknown, sections: number): Segment[] {
  let before = 0;
  return list(v, 0, 1000).map((entry) => {
    const s = object(entry);
    const from = number(s.from, before, sections);
    if (from === before || from === sections) throw new Invalid();
    before = from;
    return { ...look(s), from };
  });
}

/** Takes over known fields only, so nothing else from the file gets into the page (SIM-54) */
function item(v: unknown, index: number): Item {
  const i = object(v);
  const common = {
    id: index + 1,
    name: text(i.name, /^[^]{0,500}$/),
    type: oneOf(
      i.type,
      LED_TYPES.map((t) => t.id),
    ),
    ...look(i),
    gpio: pin(i.gpio),
    clockGpio: pin(i.clockGpio),
    colorOrder: text(i.colorOrder, /^(?!.*(.).*\1)[RGB]{3}$/),
    group: integer(i.group, 1, 100),
  };
  if (oneOf(i.kind, ['strip', 'matrix']) === 'strip') {
    const sections = list(i.sections, 1, 500).map(section);
    return {
      ...common,
      kind: 'strip',
      sections,
      group: ledType(common.type).group, // older projects may have another number (SIM-24)
      perM: wholeBlocks(ledType(common.type), integer(i.perM, 1, MAX_PER_M)),
      segments: i.segments === undefined ? [] : segments(i.segments, sections.length), // files up to format 2 have none
      ...(i.devicePixels === undefined ? {} : { devicePixels: integer(i.devicePixels, 1, FAR) }),
    } satisfies Strip;
  }
  const [a, b] = list(i.points, 2, 2).map(point);
  const more = i.moreOutputs === undefined ? [] : list(i.moreOutputs, 0, MAX_OUTPUTS - 1).map(pins);
  return {
    ...common,
    kind: 'matrix',
    points: [a!, b!],
    cols: integer(i.cols, 2, 255),
    rows: integer(i.rows, 2, 255),
    firstLed: integer(i.firstLed, 0, 3),
    vertical: flag(i.vertical),
    serpentine: flag(i.serpentine),
    // files of format 1 know one panel and one output only
    panels: i.panels === undefined ? newMatrix(0, '', [a!, b!]).panels : panels(i.panels),
    outputs: i.outputs === undefined ? 1 : integer(i.outputs, 1, more.length + 1),
    moreOutputs: more,
  } satisfies Matrix;
}

export function writeProject(p: SavedProject, wled: string): string {
  const { items, brightness, photoLevel, glow, photo, scene, scale, importNotes } = p;
  return JSON.stringify({ app: APP, format: FORMAT, wled, items, brightness, photoLevel, glow, photo, scene, scale, importNotes });
}

export function readProject(json: string): ReadResult {
  try {
    const p = object(JSON.parse(json));
    if (p.app !== APP) throw new Invalid();
    if (integer(p.format, 1, Number.MAX_SAFE_INTEGER) > FORMAT) return { error: 'newer' };
    const items = list(p.items, 0, 500).map(item);
    const known = p.scale === undefined || p.scale === null ? null : scale(p.scale);
    return {
      project: {
        items: followScale(items, known),
        brightness: integer(p.brightness, 1, 255),
        photoLevel: number(p.photoLevel, -100, 100),
        glow: number(p.glow, 0, 100),
        photo: p.photo === null ? null : text(p.photo, PHOTO),
        scene: isScene(p.scene) ? p.scene : 'living', // only the background, never a reason to refuse a file
        scale: known,
        importNotes: p.importNotes === undefined ? [] : list(p.importNotes, 0, IMPORT_NOTES.length).map((n) => oneOf(n, IMPORT_NOTES)),
      },
    };
  } catch (e) {
    if (e instanceof Invalid || e instanceof SyntaxError) return { error: 'invalid' };
    throw e;
  }
}
