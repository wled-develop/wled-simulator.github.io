import { dist, matrixLeds, outline, pathLength, sectionLeds } from './geometry';
import { isStrip, ledType, matrixSize, pixelCount, sectionEnds, type Item, type Pt, type Strip } from './model';
import { segmentsOf } from './segments';
import { layout } from './wled';

/** LEDs in housings of their own on a cable: 12 mm string, through-hole LED, sealed block */
const HOUSINGS = { string: 7.5, single: 7, pixel: 12 } as const;
export type Housing = keyof typeof HOUSINGS;
export const housingOf = (s: Strip): Housing | null => {
  const { form } = ledType(s.type);
  return form in HOUSINGS ? (form as Housing) : null;
};

/** Where one WLED pixel lights up: single LEDs, or pieces of a continuous line (COB, neon) */
export interface PixelSpot {
  points: Pt[];
  lines: Pt[][] | null;
  radius: number;
  matrix: boolean;
  /** only LEDs in housings: what they look like, and for each point the direction (length 1) away from the cable */
  housing?: { form: Housing; up: Pt[] };
}

/** All LEDs of a strip in the order of the data */
function stripLeds(s: Strip): { p: Pt; section: number }[] {
  const ends = sectionEnds(s);
  return s.sections.flatMap((q, section) => {
    const n = ends[section]! - (ends[section - 1] ?? 0);
    return n > 0 ? sectionLeds(q, n).map((p) => ({ p, section })) : [];
  });
}

/** Pixel of a strip that lies nearest to a point */
export function pixelNear(s: Strip, p: Pt): number {
  let best = Infinity;
  let led = 0;
  stripLeds(s).forEach((l, k) => {
    const d = dist(l.p, p);
    if (d < best) [best, led] = [d, k];
  });
  return Math.floor(led / s.group);
}

/** Lines along the LEDs of each segment, one per section it touches */
export function segmentLines(s: Strip): Pt[][][] {
  const leds = stripLeds(s);
  return segmentsOf(s).map(({ start, length }) => {
    const own = leds.slice(start * s.group, (start + length) * s.group);
    return s.sections.map((_, k) => own.filter((l) => l.section === k).map((l) => l.p)).filter((line) => line.length);
  });
}

/** One point per housing. The LEDs of a sealed block sit together in it instead of being spread along the cable. */
function housingSpots(s: Strip, form: Housing): PixelSpot[] {
  const all = stripLeds(s);
  const perHousing = ledType(s.type).group;
  const ends = sectionEnds(s);
  // as large as the distance allows, so that neighbours do not cover each other
  const sizes = s.sections.map((q, k) => {
    const housings = (ends[k]! - (ends[k - 1] ?? 0)) / perHousing;
    return Math.max(2.6, Math.min(HOUSINGS[form], (pathLength(outline(q)) / Math.max(1, housings)) * 0.4));
  });
  let count = 0;
  return Array.from({ length: pixelCount(s) }, (_, k) => {
    const from = k * s.group;
    const points: Pt[] = [];
    const up: Pt[] = [];
    let radius: number = HOUSINGS[form];
    for (let i = from; i < from + s.group; i += perHousing) {
      const at = Math.min(i + (perHousing >> 1), from + s.group - 1);
      const { p, section } = all[at]!;
      const near = [all[at - 1], all[at + 1]].map((l) => (l?.section === section ? l.p : p));
      const length = dist(near[0]!, near[1]!) || 1;
      // the housings of a string point to both sides in turn
      const side = form === 'string' && count++ % 2 ? -1 : 1;
      const n: Pt = [(side * (near[1]![1] - near[0]![1])) / length, (side * (near[0]![0] - near[1]![0])) / length];
      if (!n[0] && !n[1]) n[1] = -side;
      radius = Math.min(radius, sizes[section]!);
      const away = form === 'string' ? 2 * sizes[section]! : 0;
      points.push([p[0] + n[0] * away, p[1] + n[1] * away]);
      up.push(n);
    }
    return { points, lines: null, radius, matrix: false, housing: { form, up } };
  });
}

function stripSpots(s: Strip): PixelSpot[] {
  const housing = housingOf(s);
  if (housing) return housingSpots(s, housing);
  const pixels = pixelCount(s);
  const all = stripLeds(s);
  const continuous = ['cob', 'neon'].includes(ledType(s.type).form);
  return Array.from({ length: pixels }, (_, k) => {
    const own = all.slice(k * s.group, (k + 1) * s.group);
    const points = own.map((l) => l.p);
    if (!continuous) return { points, lines: null, radius: 2.6, matrix: false };
    // up to the first LED of the next pixel, so there is no gap; never across a cable between two sections
    const lines: { section: number; points: Pt[] }[] = [];
    [...own, all[(k + 1) * s.group]].forEach((l, i) => {
      if (!l) return;
      const last = lines.at(-1);
      if (last?.section === l.section) last.points.push(l.p);
      else if (i < own.length) lines.push({ section: l.section, points: [l.p] });
    });
    return { points, lines: lines.map((l) => (l.points.length > 1 ? l.points : [l.points[0]!, l.points[0]!])), radius: 3.2, matrix: false };
  });
}

const NOWHERE: PixelSpot = { points: [], lines: null, radius: 0, matrix: true };

/** One entry per pixel, in the order of the engine's output; places of the 2D field without an LED have no points */
export function pixelSpots(items: Item[]): PixelSpot[] {
  const spots: PixelSpot[] = [];
  for (const { item, start } of layout(items).parts) {
    while (spots.length < start) spots.push(NOWHERE);
    if (isStrip(item)) for (const s of stripSpots(item)) spots.push(s);
    else {
      const [a, b] = item.points;
      const [cols, rows] = matrixSize(item);
      const radius = Math.max(1.6, Math.min((b[0] - a[0]) / cols, (b[1] - a[1]) / rows) * 0.36);
      for (const p of matrixLeds(item)) spots.push({ points: [p], lines: null, radius, matrix: true });
    }
  }
  return spots;
}
