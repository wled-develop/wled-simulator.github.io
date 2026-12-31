import { dist, outline, pathLength } from './geometry';
import { isStrip, setRectSize, type Item, type Pt, type Section } from './model';

/** A known distance in the photo (SIM-06). There is no correction of perspective, so it is an approximation. */
export interface Scale {
  points: [Pt, Pt];
  /** real length in metres, null until it is entered */
  length: number | null;
}
/** Limits of a length in metres, typed or measured */
export const MIN_LENGTH = 0.05;
export const MAX_LENGTH = 200;
const MAX_SIDE = 50;
/** Anything shorter on the drawing area is no line but a click */
export const MIN_LENGTH_DRAWN = 15;

/** Drawing units per metre; null without a usable scale */
export function perMetre(scale: Scale | null): number | null {
  if (!scale?.length) return null;
  const drawn = dist(...scale.points);
  return drawn < MIN_LENGTH_DRAWN ? null : drawn / scale.length;
}

const metres = (drawn: number, unit: number, max: number) => Math.min(max, Math.max(MIN_LENGTH, Number((drawn / unit).toFixed(2))));

function measure(s: Section, unit: number): Section {
  const next = { ...s };
  if (s.shape === 'rect') {
    const [a, b] = s.points as [Pt, Pt];
    setRectSize(next, metres(b[0] - a[0], unit, MAX_SIDE), metres(b[1] - a[1], unit, MAX_SIDE));
  } else next.length = metres(pathLength(outline(s)), unit, MAX_LENGTH);
  return next.length === s.length && next.width === s.width && next.height === s.height ? s : next;
}

/** Measured sections get their size from the drawing; without a scale they keep the last one as if it had been typed */
export function followScale(items: Item[], scale: Scale | null): Item[] {
  const unit = perMetre(scale);
  const follow = (s: Section): Section => (!s.measured ? s : unit === null ? { ...s, measured: false } : measure(s, unit));
  return items.map((i) => {
    if (!isStrip(i)) return i;
    const sections = i.sections.map(follow);
    return sections.some((s, k) => s !== i.sections[k]) ? { ...i, sections } : i;
  });
}

const concerns = (section: number | null, index: number) => section === null || section === index;
/** Does the strip (or only the given section) have a size that does not come from the drawing? */
export const isMeasurable = (i: Item, section: number | null = null): boolean =>
  isStrip(i) && i.sections.some((s, k) => concerns(section, k) && !s.measured);
/** From now on the size follows from the drawing */
export const measured = (i: Item, section: number | null = null): Item =>
  isStrip(i) ? { ...i, sections: i.sections.map((s, k) => (concerns(section, k) ? { ...s, measured: true } : s)) } : i;
