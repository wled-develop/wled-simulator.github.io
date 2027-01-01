import {
  attach,
  drawTo,
  endNear,
  guessSize,
  moveItem,
  moveSection,
  moveSectionHandle,
  NOTHING,
  toggled,
  type StripEnd,
} from '../core/edit';
import { along, dist, lastPoint, moveHandle, nearestCorner, outline, pathLength, startAt } from '../core/geometry';
import { isStrip, newMatrix, newSection, newStrip, startingAt, type Item, type Pt, type Section, type Strip } from '../core/model';
import { pixelNear } from '../core/leds';
import { segmentAt, segmentsOf, withSegmentStart } from '../core/segments';
import { MIN_LENGTH_DRAWN, perMetre } from '../core/scale';
import { freeName, nextId, useApp } from './store';

/** What lies under the pointer, from the data attributes of the overlay */
export interface Hit {
  id: number;
  section: number;
  handle: number | null;
  /** the yellow start point */
  start: boolean;
  /** border at which this segment begins */
  segment: number | null;
}
export interface Names {
  strip: (n: number) => string;
  matrix: (n: number) => string;
}
type Move = (p: Pt) => void;
interface Gesture {
  move: Move;
  end: () => void;
}

const MIN_DRAWN = MIN_LENGTH_DRAWN;
let drags = 0;
const same = <T extends Item>(items: Item[], id: number, fn: (i: T) => Item) => items.map((i) => (i.id === id ? fn(i as T) : i));

/** id of the field for the length of the marked distance */
export const SCALE_LENGTH = 'scale-length';

/** Marks a known distance in the photo, or moves one end of the marked one (SIM-06) */
function scaling(from: Pt, unit: number): Gesture {
  const { scale, photo, change, cancel } = useApp.getState();
  const key = `drag${++drags}`;
  const near = scale ? scale.points.map((p) => dist(p, from)) : [];
  const end = near.indexOf(Math.min(...near));
  const grabbed = end >= 0 && near[end]! < reach(unit);
  const fixed = grabbed ? scale!.points[1 - end]! : from;
  let drawn = 0;
  let dragged = false;
  return {
    move: (p) => {
      if (useApp.getState().photo !== photo) return; // a new photo arrived during the drag
      if (!dragged && dist(p, from) < 4 * unit) return;
      dragged = true;
      drawn = dist(fixed, p);
      if (drawn < MIN_DRAWN) return;
      change({ scale: { points: grabbed && end === 0 ? [p, fixed] : [fixed, p], length: scale?.length ?? null } }, key);
    },
    end: () => {
      if (!dragged) return;
      if (drawn < MIN_DRAWN) return cancel(key);
      // the length comes next, without another click
      if (grabbed && scale!.length !== null) return;
      const field = document.getElementById(SCALE_LENGTH) as HTMLInputElement | null;
      field?.focus();
      field?.select();
    },
  };
}

function drawing(from: Pt, unit: number, names: Names): Gesture | null {
  const { items, tool, append, selection, scale, change, cancel, select, setTool } = useApp.getState();
  if (tool === 'select') return null;
  if (tool === 'scale') return scaling(from, unit);
  const key = `drag${++drags}`;
  const id = nextId(items);
  const finish = (big: boolean) => {
    if (!big) {
      cancel(key);
      select(NOTHING);
    }
    setTool('select');
  };
  if (tool === 'matrix') {
    let size = 0;
    return {
      move: (p) => {
        size = Math.min(Math.abs(p[0] - from[0]), Math.abs(p[1] - from[1]));
        if (size < MIN_DRAWN) return;
        const { points } = drawTo(newSection('rect', []), from, p);
        change({ items: [...items, newMatrix(id, freeName(items, names.matrix), points as [Pt, Pt])] }, key);
        select({ ids: [id], section: null });
      },
      end: () => finish(size >= MIN_DRAWN),
    };
  }

  // continue a strip: with the button "+ line" (also with a cable in between), or by starting at one of its ends (SIM-14)
  let end: StripEnd | null = null;
  const chosen = items.find((i): i is Strip => i.id === selection.ids[0] && isStrip(i));
  if (append && chosen) {
    const last = lastPoint(chosen);
    end = { id: chosen.id, end: 'last', point: dist(last, from) < 1.7 * reach(unit) ? last : from };
  } else if (tool === 'line' || tool === 'arc') end = endNear(items, from, reach(unit));
  const start = end?.point ?? from;
  const before = items.find((i): i is Strip => i.id === end?.id && isStrip(i)) ?? null;
  let size = 0;
  return {
    move: (p) => {
      size = dist(start, p);
      if (size < MIN_DRAWN) return;
      const section = drawTo(newSection(tool, []), start, p);
      if (section.shape === 'rect') {
        const [a, b] = section.points as [Pt, Pt];
        section.points = [a, [Math.max(b[0], a[0] + MIN_DRAWN), Math.max(b[1], a[1] + MIN_DRAWN)]];
      }
      guessSize(section, before);
      section.measured = perMetre(scale) !== null;
      if (before && end) {
        const strip = { ...before, sections: [...before.sections] };
        attach(strip, section, end.end);
        change({ items: same(items, before.id, () => strip) }, key);
        select({ ids: [before.id], section: null });
      } else {
        change({ items: [...items, newStrip(id, freeName(items, names.strip), [section])] }, key);
        select({ ids: [id], section: null });
      }
    },
    end: () => finish(size >= MIN_DRAWN),
  };
}

/** Frame on the empty area selects everything it touches (SIM-13) */
function framing(from: Pt, add: boolean, setFrame: (f: [Pt, Pt] | null) => void): Gesture {
  const { items, selection, step, select } = useApp.getState();
  let to = from;
  return {
    move: (p) => {
      to = p;
      if (step === 'draw') setFrame([from, p]);
    },
    end: () => {
      setFrame(null);
      if (step !== 'draw' || dist(from, to) < 8) {
        if (!add) select(NOTHING);
        return;
      }
      const inside = ([x, y]: Pt) =>
        x >= Math.min(from[0], to[0]) && x <= Math.max(from[0], to[0]) && y >= Math.min(from[1], to[1]) && y <= Math.max(from[1], to[1]);
      const touched = (i: Item) =>
        (isStrip(i) ? i.sections : [newSection('rect', i.points)]).some((s: Section) =>
          along(outline(s), Math.max(80, Math.ceil(pathLength(outline(s)) / 4))).some(inside),
        );
      const ids = items.filter(touched).map((i) => i.id);
      select({ ids: add ? [...new Set([...selection.ids, ...ids])] : ids, section: null });
    },
  };
}

function handling(hit: Hit, from: Pt, unit: number): Gesture {
  const { items, change } = useApp.getState();
  const key = `drag${++drags}`;
  const item = items.find((i) => i.id === hit.id)!;
  let dragged = false;
  const withStart = (s: Strip, start: number): Strip => ({
    ...s,
    sections: s.sections.map((q, k) => (k === hit.section ? { ...q, start } : q)),
  });
  return {
    move: (p) => {
      if (!dragged && dist(p, from) < 4 * unit) return;
      dragged = true;
      let next: Item;
      if (isStrip(item))
        next = hit.start ? withStart(item, startAt(item.sections[hit.section]!, p)) : moveSectionHandle(item, hit.section, hit.handle!, p);
      else if (hit.start) next = startingAt(item, nearestCorner(item.points, p));
      else next = { ...item, points: moveHandle('matrix', item.points, hit.handle!, p) as [Pt, Pt] };
      change({ items: same(items, item.id, () => next) }, key);
    },
    end: () => {
      // a click on a corner makes it the start (SIM-16)
      if (dragged || hit.handle === null) return;
      if (!isStrip(item)) change({ items: same(items, item.id, () => startingAt(item, hit.handle!)) });
      else if (item.sections[hit.section]!.shape === 'rect') change({ items: same(items, item.id, () => withStart(item, hit.handle!)) });
    },
  };
}

function moving(hit: Hit, from: Pt, unit: number): Gesture {
  const { items, change, select } = useApp.getState();
  const before = useApp.getState().selection;
  const key = `drag${++drags}`;
  const known = before.ids.includes(hit.id);
  const one = before.section !== null;
  if (!known) select({ ids: [hit.id], section: null });
  else if (one) select({ ids: [hit.id], section: hit.section });
  const { ids, section } = useApp.getState().selection;
  let dragged = false;
  return {
    move: (p) => {
      if (!dragged && dist(p, from) < 4 * unit) return;
      dragged = true;
      const by: Pt = [p[0] - from[0], p[1] - from[1]];
      const next = items.map((i) => {
        if (!ids.includes(i.id)) return i;
        return section !== null && isStrip(i) ? moveSection(i, section, by) : moveItem(i, by);
      });
      change({ items: next }, key);
    },
    end: () => {
      if (dragged || !known) return;
      // second click: only this section (SIM-15); a click inside a group selects one part
      const item = items.find((i) => i.id === hit.id)!;
      const single = ids.length === 1 && isStrip(item) && item.sections.length > 1;
      select({ ids: [hit.id], section: single ? hit.section : null });
    },
  };
}

/** Moves the border between two segments along the strip (SIM-35) */
function dividing(id: number, segment: number): Gesture {
  const { items, change } = useApp.getState();
  const key = `drag${++drags}`;
  const strip = items.find((i): i is Strip => i.id === id && isStrip(i))!;
  let pixel = segmentsOf(strip)[segment]!.start;
  return {
    move: (p) => {
      const next = pixelNear(strip, p);
      if (next === pixel) return;
      pixel = next;
      change({ items: same<Strip>(items, id, (s) => withSegmentStart(s, segment, next)) }, key);
    },
    end: () => {},
  };
}

/** Distance at which the ends of strips catch a new line */
export const reach = (unit: number): number => 26 * unit;

/** Decides what a pointer press starts. `unit` = drawing units per screen pixel, at least 1 */
export function startGesture(
  hit: Hit | null,
  p: Pt,
  unit: number,
  add: boolean,
  names: Names,
  setFrame: (f: [Pt, Pt] | null) => void,
): Gesture | null {
  const { tool, step, selection, select } = useApp.getState();
  if (tool !== 'select') return drawing(p, unit, names);
  if (!hit) return framing(p, add, setFrame);
  if (step !== 'draw') {
    const item = useApp.getState().items.find((i) => i.id === hit.id)!;
    const segment = hit.segment ?? (isStrip(item) ? segmentAt(item, pixelNear(item, p)) : 0);
    select({ ids: [hit.id], section: null, segment });
    return hit.segment === null ? null : dividing(hit.id, hit.segment);
  }
  if (hit.start || hit.handle !== null) return handling(hit, p, unit);
  if (add) {
    select(toggled(selection, hit.id));
    return null;
  }
  return moving(hit, p, unit);
}
export type { Gesture };
