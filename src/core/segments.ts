import { isStrip, pixelCount, sectionEnds, type Item, type Look, type Segment, type Strip } from './model';

/** One segment as WLED sees it: pixels within the strip or matrix */
export interface Range {
  look: Look;
  start: number;
  length: number;
}

const lookOf = ({ effect, settings, reverse, colors }: Look): Look => ({ effect, settings, reverse, colors });
/** all segments of a strip, the first one included */
const all = (s: Strip): Segment[] => [{ from: 0, ...lookOf(s) }, ...s.segments];
const withAll = (s: Strip, segments: Segment[]): Strip => ({ ...s, ...lookOf(segments[0]!), segments: segments.slice(1) });

/** Pixel at which a place of the strip lies */
function pixelOf(s: Strip, from: number): number {
  const ends = sectionEnds(s);
  const section = Math.floor(from);
  const start = ends[section - 1] ?? 0;
  return Math.round((start + (from - section) * (ends[section]! - start)) / s.group);
}
/** Place of a pixel; at the joint of two sections it stays there when a length changes */
function placeOf(s: Strip, pixel: number): number {
  const ends = sectionEnds(s);
  const joint = ends.findIndex((end, k) => k < ends.length - 1 && Math.round(end / s.group) === pixel);
  if (joint >= 0) return joint + 1;
  const led = pixel * s.group;
  const section = ends.findIndex((end) => led < end);
  const start = ends[section - 1] ?? 0;
  return section + (led - start) / (ends[section]! - start);
}

/** The segments with their pixels (SIM-35). On a strip that became very short some may have none. */
export function segmentsOf(i: Item): Range[] {
  if (!isStrip(i)) return [{ look: lookOf(i), start: 0, length: pixelCount(i) }];
  const segments = all(i);
  const starts = segments.map((s) => pixelOf(i, s.from));
  return segments.map((s, k) => ({ look: lookOf(s), start: starts[k]!, length: (starts[k + 1] ?? pixelCount(i)) - starts[k]! }));
}
export const segmentAt = (i: Item, pixel: number): number =>
  Math.max(
    0,
    segmentsOf(i).findIndex((s) => pixel >= s.start && pixel < s.start + s.length),
  );
/** Name in WLED and in messages */
export const segmentName = (i: Item, index: number): string => {
  const count = isStrip(i) ? i.segments.length + 1 : 1;
  return count > 1 ? `${i.name} (${index + 1}/${count})` : i.name;
};

export const looks = (i: Item): Look[] => [lookOf(i), ...(isStrip(i) ? i.segments.map(lookOf) : [])];

/** Changes effect, settings or colours of one segment */
export function withLook(i: Item, index: number, fn: (look: Look) => Look): Item {
  if (index === 0 || !isStrip(i)) return { ...i, ...fn(lookOf(i)) };
  return { ...i, segments: i.segments.map((s, k) => (k === index - 1 ? { ...s, ...fn(lookOf(s)) } : s)) };
}

/** Pixels at which a segment after the first one may begin; every segment keeps at least one pixel */
export function startLimits(s: Strip, index: number): [number, number] {
  const ranges = segmentsOf(s);
  const { start, length } = ranges[index]!;
  return [ranges[index - 1]!.start + 1, start + length - 1];
}
/** Moves the border to the segment before, as far as the neighbours allow */
export function withSegmentStart(s: Strip, index: number, pixel: number): Strip {
  if (index < 1) return s;
  const [min, max] = startLimits(s, index);
  if (max < min) return s;
  const from = placeOf(s, Math.min(max, Math.max(min, pixel)));
  return { ...s, segments: s.segments.map((q, k) => (k === index - 1 ? { ...q, from } : q)) };
}
/** Divides one segment in the middle; both halves keep the effect */
export function divided(s: Strip, index: number): Strip {
  const { start, length } = segmentsOf(s)[index]!;
  if (length < 2) return s;
  const segments = all(s);
  const second = { ...segments[index]!, from: placeOf(s, start + Math.ceil(length / 2)) };
  return withAll(s, [...segments.slice(0, index + 1), second, ...segments.slice(index + 1)]);
}
/** Divides at every joint between two sections that lies within a segment */
export function dividedAtSections(s: Strip): Strip {
  const segments = all(s);
  for (let joint = 1; joint < s.sections.length; joint++) {
    const pixel = pixelOf(s, joint);
    const index = segments.findLastIndex((q) => pixelOf(s, q.from) <= pixel);
    const end = segments[index + 1] ? pixelOf(s, segments[index + 1]!.from) : pixelCount(s);
    if (pixel > pixelOf(s, segments[index]!.from) && pixel < end) segments.splice(index + 1, 0, { ...segments[index]!, from: joint });
  }
  return segments.length === s.segments.length + 1 ? s : withAll(s, segments);
}
/** The segment before takes over the pixels, for the first one the segment behind it */
export function withoutSegment(s: Strip, index: number): Strip {
  const segments = all(s).filter((_, k) => k !== index);
  if (!segments.length) return s;
  return withAll(s, [{ ...segments[0]!, from: 0 }, ...segments.slice(1)]);
}

// ---- the segments stay in their place when the sections of the strip change

/** Moves all borders; segments without any place left disappear */
function moved(before: Strip, after: Strip, to: (from: number) => number): Strip {
  const segments = all(before);
  const from = segments.map((s) => to(s.from));
  const kept = segments.flatMap((s, k) => (from[k]! < (from[k + 1] ?? to(before.sections.length)) ? [{ ...s, from: from[k]! }] : []));
  return withAll(after, kept);
}
export const withoutSection = (s: Strip, index: number): Strip =>
  moved(s, { ...s, sections: s.sections.filter((_, k) => k !== index) }, (from) => (from <= index ? from : Math.max(index, from - 1)));
export const onlySection = (s: Strip, index: number): Strip =>
  moved(s, { ...s, sections: [s.sections[index]!] }, (from) => Math.min(1, Math.max(0, from - index)));
/** A new section in front belongs to the first segment */
export const shifted = (segments: Segment[], by: number): Segment[] => segments.map((s) => ({ ...s, from: s.from + by }));
/** Segments of the strip that is appended; a strip that is not divided continues the effect in front of it */
export const appended = (a: Strip, b: Strip): Segment[] =>
  b.segments.length ? [...a.segments, ...shifted(all(b), a.sections.length)] : a.segments;
/** The other end becomes the start */
export function turned(s: Strip): Strip {
  const segments = all(s);
  const count = s.sections.length;
  return withAll(s, segments.map((q, k) => ({ ...q, from: count - (segments[k + 1]?.from ?? count) })).reverse());
}
