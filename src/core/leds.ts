import { dist, matrixLeds, sectionLeds } from './geometry';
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
  /** LEDs in housings: milky domes of their own, or the LEDs of a sealed block */
  housing?: Housing;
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

/** One housing with its LEDs */
export interface Body {
  /** centre of the dome or of the block */
  at: Pt;
  /** direction (length 1) away from the cable */
  up: Pt;
  leds: Pt[];
}
/** The three LEDs of a sealed block, in units of its radius */
const TRIANGLE = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6].map((a): Pt => [Math.cos(a) * 0.42, Math.sin(a) * 0.42]);

/** All housings of a strip, equal in size and as large as the distances allow, so that neighbours do not cover each other */
export function housings(s: Strip, form: Housing): { radius: number; bodies: Body[] } {
  const all = stripLeds(s);
  const size = form === 'pixel' ? TRIANGLE.length : 1;
  const middle = Array.from({ length: Math.ceil(all.length / size) }, (_, k) => Math.min(k * size + (size >> 1), all.length - 1));
  let gap = Infinity;
  middle.forEach((m, k) => {
    const [a, b] = [all[middle[k - 1] ?? -1], all[m]!];
    if (a?.section === b.section) gap = Math.min(gap, dist(a.p, b.p));
  });
  const radius = Math.max(2.6, Math.min(HOUSINGS[form], gap * 0.4));
  const bodies = middle.map((m, k): Body => {
    const { p, section } = all[m]!;
    const [a, b] = [all[m - 1], all[m + 1]].map((l) => (l?.section === section ? l.p : p)) as [Pt, Pt];
    const length = dist(a, b);
    // the housings of a string point to both sides in turn
    const side = form === 'string' && k % 2 ? -1 : 1;
    const up: Pt = length ? [(side * (b[1] - a[1])) / length, (side * (a[0] - b[0])) / length] : [0, -side];
    if (form === 'pixel') return { at: p, up, leds: TRIANGLE.map(([x, y]) => [p[0] + x * radius, p[1] + y * radius]) };
    const away = form === 'string' ? 2 * radius : 0;
    const at: Pt = [p[0] + up[0] * away, p[1] + up[1] * away];
    return { at, up, leds: [at] };
  });
  return { radius, bodies };
}

/** How far the LEDs reach to each side of the line, to be able to click on them */
export function housingReach(s: Strip): number {
  return housingOf(s) === 'string' ? 3 * housings(s, 'string').radius : 0;
}

function housingSpots(s: Strip, form: Housing): PixelSpot[] {
  const { radius, bodies } = housings(s, form);
  const leds = bodies.flatMap((b) => b.leds);
  return Array.from({ length: pixelCount(s) }, (_, k) => ({
    points: leds.slice(k * s.group, (k + 1) * s.group),
    lines: null,
    radius: form === 'pixel' ? radius * 0.34 : radius,
    matrix: false,
    housing: form,
  }));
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
