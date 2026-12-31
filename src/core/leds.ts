import { matrixLeds, sectionLeds } from './geometry';
import { inWledOrder, isStrip, ledType, pixelCount, totalLength, type Item, type Pt, type Strip } from './model';

/** Where one WLED pixel lights up: single LEDs, or pieces of a continuous line (COB, neon) */
export interface PixelSpot {
  points: Pt[];
  lines: Pt[][] | null;
  radius: number;
  matrix: boolean;
}

function stripSpots(s: Strip): PixelSpot[] {
  const pixels = pixelCount(s);
  const leds = pixels * s.group;
  const total = totalLength(s) || 1;
  const all: { p: Pt; section: number }[] = [];
  let length = 0;
  s.sections.forEach((q, section) => {
    length += q.length;
    const until = section === s.sections.length - 1 ? leds : Math.round((leds * length) / total);
    const n = until - all.length;
    if (n > 0) for (const p of sectionLeds(q, n)) all.push({ p, section });
  });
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

/** One entry per pixel, in the order of the engine's output */
export const pixelSpots = (items: Item[]): PixelSpot[] =>
  inWledOrder(items).flatMap((i) => {
    if (isStrip(i)) return stripSpots(i);
    const [a, b] = i.points;
    const radius = Math.max(1.6, Math.min((b[0] - a[0]) / i.cols, (b[1] - a[1]) / i.rows) * 0.36);
    return matrixLeds(i).map((p) => ({ points: [p], lines: null, radius, matrix: true }));
  });
