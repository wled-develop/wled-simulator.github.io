import { box, dist, firstPoint, handles, lastPoint, moveHandle, outline, path, pathLength, shift, SNAP } from './geometry';
import { appended, onlySection, shifted, turned, withoutSection } from './segments';
import {
  asImported,
  isStrip,
  pixelCount,
  setRectSize,
  totalLength,
  withDevicePixels,
  type Item,
  type Pt,
  type Section,
  type Strip,
} from './model';

/** What is selected: whole parts, or one section of a single strip (SIM-15) */
export interface Selection {
  ids: number[];
  section: number | null;
  /** segment whose effect is edited, first one if not given; may be gone after "undo", see segmentIn() */
  segment?: number | undefined;
}
export const segmentIn = (s: Selection, i: Item): number => Math.min(s.segment ?? 0, isStrip(i) ? i.segments.length : 0);
export const NOTHING: Selection = { ids: [], section: null };

/** Shift + click (SIM-13) */
export const toggled = (s: Selection, id: number): Selection => ({
  ids: s.ids.includes(id) ? s.ids.filter((i) => i !== id) : [...s.ids, id],
  section: null,
});

export interface StripEnd {
  id: number;
  end: 'first' | 'last';
  point: Pt;
}
export const stripEnds = (items: Item[]): StripEnd[] =>
  items.filter(isStrip).flatMap((s) => [
    { id: s.id, end: 'last' as const, point: lastPoint(s) },
    { id: s.id, end: 'first' as const, point: firstPoint(s) },
  ]);
/** Strip end within reach: a new line or arc that begins here continues that strip (SIM-14) */
export function endNear(items: Item[], p: Pt, reach: number): StripEnd | null {
  let best: StripEnd | null = null;
  for (const e of stripEnds(items)) if (dist(e.point, p) < (best ? dist(best.point, p) : reach)) best = e;
  return best;
}

/** At the data start the new section is wired backwards, so the data still runs through the whole strip */
export function attach(strip: Strip, section: Section, end: StripEnd['end']): number {
  if (end === 'last') return strip.sections.push(section) - 1;
  strip.sections.unshift({ ...section, reversed: true });
  strip.segments = shifted(strip.segments, 1);
  return 0;
}

/** Points of a shape that is being drawn from `from` to `to` */
export function drawTo(section: Section, from: Pt, to: Pt): Section {
  if (section.shape === 'rect') {
    const left = to[0] < from[0];
    const up = to[1] < from[1];
    return { ...section, points: box(from, to), start: up ? (left ? 2 : 3) : left ? 1 : 0 };
  }
  if (section.shape !== 'arc') return { ...section, points: [from, to] };
  const bulge: Pt = [(from[0] + to[0]) / 2 - (to[1] - from[1]) * 0.25, (from[1] + to[1]) / 2 - Math.abs(to[0] - from[0]) * 0.25];
  return { ...section, points: [from, bulge, to] };
}

/** First guess for the size: 2 m for a new strip, otherwise the scale of the strip it belongs to */
export function guessSize(section: Section, belongsTo: Strip | null): void {
  let length = 2;
  if (belongsTo) {
    const drawn = belongsTo.sections.reduce((sum, s) => sum + pathLength(outline(s)), 0) || 1;
    length = Math.max(0.1, Number(((pathLength(outline(section)) * totalLength(belongsTo)) / drawn).toFixed(1)));
  }
  section.length = length;
  if (section.shape !== 'rect') return;
  const [a, b] = section.points as [Pt, Pt];
  const [w, h] = [Math.max(1, b[0] - a[0]), Math.max(1, b[1] - a[1])];
  const side = (v: number) => Math.max(0.05, Number((((length / 2) * v) / (w + h)).toFixed(2)));
  setRectSize(section, side(w), side(h));
}

const moved = (s: Section, d: Pt): Section => ({ ...s, points: s.points.map((p) => shift(p, d)) });

export function moveItem(item: Item, d: Pt): Item {
  if (isStrip(item)) return { ...item, sections: item.sections.map((s) => moved(s, d)) };
  return { ...item, points: [shift(item.points[0], d), shift(item.points[1], d)] };
}

/** Moves one section; near its neighbour it snaps back, otherwise a cable lies in between */
export function moveSection(strip: Strip, index: number, d: Pt): Strip {
  const s = strip.sections[index]!;
  const own = path(s);
  const before = strip.sections[index - 1];
  const after = strip.sections[index + 1];
  const joints: [Pt | undefined, Pt][] = [
    [before && path(before).at(-1), own[0]!],
    [after && path(after)[0], own.at(-1)!],
  ];
  const hit = joints.find(([target, p]) => target && dist(target, shift(p, d)) < SNAP);
  const by: Pt = hit ? [hit[0]![0] - hit[1][0], hit[0]![1] - hit[1][1]] : d;
  return { ...strip, sections: strip.sections.map((q, k) => (k === index ? moved(q, by) : q)) };
}

/** Moves one handle; points of neighbouring sections in the same place go along */
export function moveSectionHandle(strip: Strip, index: number, handle: number, to: Pt): Strip {
  const at = (k: number) => strip.sections[k];
  const was = handles(at(index)!.shape, at(index)!.points)[handle]!;
  const joints = [at(index - 1) && path(at(index - 1)!).at(-1)!, at(index + 1) && path(at(index + 1)!)[0]!];
  const target = joints.find((j) => j && dist(j, was) > 1 && dist(j, to) < SNAP) ?? to;
  const sections = strip.sections.map((s, k) => {
    if (k === index) return { ...s, points: moveHandle(s.shape, s.points, handle, target) };
    if (Math.abs(k - index) !== 1) return s;
    const same = handles(s.shape, s.points).findIndex((p) => dist(p, was) < 1);
    return same < 0 ? s : { ...s, points: moveHandle(s.shape, s.points, same, target) };
  });
  return { ...strip, sections };
}

export function removeSelected(items: Item[], selection: Selection): Item[] {
  const { ids, section } = selection;
  if (section === null) return items.filter((i) => !ids.includes(i.id));
  return items.flatMap((i) => {
    if (!ids.includes(i.id) || !isStrip(i)) return [i];
    return i.sections.length > 1 ? [withoutSection(i, section)] : [];
  });
}

/** Data start at the other end: order and direction of all sections turn round */
export const flipped = (s: Strip): Strip => ({
  ...turned(s),
  sections: [...s.sections].reverse().map((q) => ({ ...q, reversed: !q.reversed })),
});
export const canJoin = (a: Item, b: Item): boolean =>
  a !== b && isStrip(a) && isStrip(b) && a.type === b.type && a.perM === b.perM && a.group === b.group;
export const joined = (items: Item[], id: number, other: number): Item[] => {
  const b = items.find((i) => i.id === other);
  return items.flatMap((i) => {
    if (i.id === other) return [];
    if (i.id !== id || !isStrip(i) || !b || !isStrip(b)) return [i];
    const strip = { ...i, sections: [...i.sections, ...b.sections], segments: appended(i, b) };
    return [withDevicePixels(strip, asImported(i) && asImported(b) ? pixelCount(i) + pixelCount(b) : null)];
  });
};
/** One section becomes a strip of its own */
export const splitOff = (items: Item[], id: number, section: number, newId: number, name: string): Item[] =>
  items.flatMap((i) => {
    if (i.id !== id || !isStrip(i) || i.sections.length < 2) return [i];
    // each part of an imported strip keeps its own share of the pixels
    const part = (s: Strip) => withDevicePixels(s, asImported(i) ? pixelCount(s) : null);
    return [part(withoutSection(i, section)), { ...part(onlySection(i, section)), id: newId, name, gpio: null, clockGpio: null }];
  });
/** Corner in the middle of the longest piece of a line */
export function withCorner(s: Section): Section {
  let at = 1;
  s.points.forEach((p, k) => {
    if (k && dist(s.points[k - 1]!, p) > dist(s.points[at - 1]!, s.points[at]!)) at = k;
  });
  const [a, b] = [s.points[at - 1]!, s.points[at]!];
  const middle: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 40];
  return { ...s, points: [...s.points.slice(0, at), middle, ...s.points.slice(at)] };
}
/** Order in WLED; matrices always stay in front of strips */
export function reordered(items: Item[], id: number, by: -1 | 1): Item[] {
  const from = items.findIndex((i) => i.id === id);
  const a = items[from];
  const b = items[from + by];
  if (!a || !b || a.kind !== b.kind) return items;
  return items.map((i) => (i === a ? b : i === b ? a : i));
}
