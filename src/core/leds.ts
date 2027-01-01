import { dist, matrixLeds, sectionLeds } from './geometry';
import { isStrip, ledType, matrixSize, pixelCount, sectionEnds, type Item, type Pt, type Strip } from './model';
import { segmentsOf } from './segments';
import { layout } from './wled';

/** Where one WLED pixel lights up: single LEDs, or pieces of a continuous line (COB, neon) */
export interface PixelSpot {
  points: Pt[];
  lines: Pt[][] | null;
  radius: number;
  matrix: boolean;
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

function stripSpots(s: Strip): PixelSpot[] {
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
