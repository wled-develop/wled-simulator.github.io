import { describe, expect, it } from 'vitest';
import { attach, flipped, joined, removeSelected, splitOff } from '../../src/core/edit';
import { pixelNear, segmentLines } from '../../src/core/leds';
import { newMatrix, newSection, newStrip, type Item, type Pt, type Strip } from '../../src/core/model';
import {
  divided,
  dividedAtSections,
  segmentAt,
  segmentsOf,
  startLimits,
  withLook,
  withoutSegment,
  withSegmentStart,
} from '../../src/core/segments';
import { segmentCount, wledState } from '../../src/core/wled';

const line = (x: number, length = 1) => newSection('line', [[x, 0], [x + 100, 0]] as Pt[], length); // prettier-ignore
/** three sections of 60 pixels */
const chain = (id = 1): Strip => newStrip(id, `s${id}`, [line(0), line(100), line(200)]);
const withEffect = (s: Strip, index: number, effect: number) => withLook(s, index, (l) => ({ ...l, effect })) as Strip;
/** effects 0, 1, 2 ... from segment to segment */
const numbered = (s: Strip) => segmentsOf(s).reduce((r, _, k) => withEffect(r, k, k), s);
const thirds = (id = 1) => numbered(dividedAtSections(chain(id)));
/** [effect, first pixel, number of pixels] */
const ranges = (i: Item) => segmentsOf(i).map((r) => [r.look.effect, r.start, r.length]);

describe('segments of a strip (SIM-35)', () => {
  it('is one segment at first, a matrix always', () => {
    expect(ranges(chain())).toEqual([[9, 0, 180]]);
    expect(ranges(newMatrix(1, 'm', [[0, 0], [9, 9]]))).toEqual([[146, 0, 256]]); // prettier-ignore
  });

  it('is divided in the middle or at the joints of the sections; each segment has its own look', () => {
    expect(ranges(numbered(divided(divided(chain(), 0), 1)))).toEqual([[0, 0, 90], [1, 90, 45], [2, 135, 45]]); // prettier-ignore
    expect(ranges(thirds())).toEqual([[0, 0, 60], [1, 60, 60], [2, 120, 60]]); // prettier-ignore
    const both = dividedAtSections(numbered(divided(chain(), 0)));
    expect(ranges(both)).toEqual([[0, 0, 60], [0, 60, 30], [1, 90, 30], [1, 120, 60]]); // prettier-ignore
    expect(dividedAtSections(both)).toBe(both);
  });

  it('a border moves between its neighbours only', () => {
    const s = thirds();
    expect(startLimits(s, 1)).toEqual([1, 119]);
    expect(ranges(withSegmentStart(s, 1, 75))).toEqual([[0, 0, 75], [1, 75, 45], [2, 120, 60]]); // prettier-ignore
    expect(ranges(withSegmentStart(s, 1, 500))[1]).toEqual([1, 119, 1]);
    expect(ranges(withSegmentStart(s, 1, -5))[1]).toEqual([1, 1, 119]);
    expect(withSegmentStart(s, 0, 5)).toBe(s);
  });

  it.each([1, 3, 7, 12])('every pixel can be a border, with %i LEDs per pixel', (group) => {
    const s = { ...divided(chain(), 0), group, perM: 97 };
    const [min, max] = startLimits(s, 1);
    for (let p = min; p <= max; p++) expect(segmentsOf(withSegmentStart(s, 1, p))[1]!.start).toBe(p);
  });

  it('borders keep their place when a length or the density changes, also after a very small value while typing', () => {
    const s = withSegmentStart(thirds(), 2, 150);
    const long = (length: number) => ({ ...s, sections: s.sections.map((q, k) => (k === 0 ? { ...q, length } : q)) });
    expect(ranges(long(0.05)).map((r) => r[2])).toEqual([3, 90, 30]);
    expect(ranges(long(2))).toEqual([[0, 0, 120], [1, 120, 90], [2, 210, 30]]); // prettier-ignore
    expect(ranges({ ...s, perM: 30 })).toEqual([[0, 0, 30], [1, 30, 45], [2, 75, 15]]); // prettier-ignore
  });

  it('a removed segment goes to the one before, the first one to the one behind', () => {
    expect(ranges(withoutSegment(thirds(), 1))).toEqual([[0, 0, 120], [2, 120, 60]]); // prettier-ignore
    expect(ranges(withoutSegment(thirds(), 0))).toEqual([[1, 0, 120], [2, 120, 60]]); // prettier-ignore
    expect(ranges(withoutSegment(chain(), 0))).toEqual([[9, 0, 180]]);
  });

  it('follows when sections are removed, split off, turned, added and joined', () => {
    const s = thirds();
    const removed = (section: number, strip = s) => ranges(removeSelected([strip], { ids: [1], section })[0]!);
    expect(removed(0)).toEqual([[1, 0, 60], [2, 60, 60]]); // prettier-ignore
    expect(removed(1)).toEqual([[0, 0, 60], [2, 60, 60]]); // prettier-ignore
    expect(removed(2)).toEqual([[0, 0, 60], [1, 60, 60]]); // prettier-ignore
    expect(removed(1, chain())).toEqual([[9, 0, 120]]); // one segment stays one
    expect(splitOff([s], 1, 1, 2, 'new').map(ranges)).toEqual([[[0, 0, 60], [2, 60, 60]], [[1, 0, 60]]]); // prettier-ignore

    const uneven = withSegmentStart(s, 1, 30);
    expect(removed(0, uneven)).toEqual([[1, 0, 60], [2, 60, 60]]); // prettier-ignore
    expect(splitOff([uneven], 1, 0, 2, 'new').map(ranges)[1]).toEqual([[0, 0, 30], [1, 30, 30]]); // prettier-ignore
    expect(ranges(flipped(uneven))).toEqual([[2, 0, 60], [1, 60, 90], [0, 150, 30]]); // prettier-ignore
    expect(flipped(flipped(s))).toEqual(s);

    const front = { ...s, sections: [...s.sections] };
    attach(front, line(300), 'first');
    expect(ranges(front)).toEqual([[0, 0, 120], [1, 120, 60], [2, 180, 60]]); // prettier-ignore
    expect(ranges(joined([s, chain(2)], 1, 2)[0]!)).toEqual([[0, 0, 60], [1, 60, 60], [2, 120, 240]]); // prettier-ignore
    expect(ranges(joined([chain(2), s], 2, 1)[0]!)).toEqual([[9, 0, 180], [0, 180, 60], [1, 240, 60], [2, 300, 60]]); // prettier-ignore
  });

  it('finds pixel and segment under the pointer and draws along the LEDs', () => {
    const s = thirds();
    expect(pixelNear(s, [151, 20])).toBe(90);
    expect([0, 59, 60, 179].map((p) => segmentAt(s, p))).toEqual([0, 0, 1, 2]);
    expect(segmentLines(withSegmentStart(s, 1, 30)).map((l) => l.map((p) => p.length))).toEqual([[30], [30, 60], [60]]);
  });

  it('becomes one WLED segment each; those without pixels are left out', () => {
    const items = [thirds(), chain(2)];
    const { seg } = wledState({ items, brightness: 9 });
    expect(seg).toMatchObject([
      { id: 0, start: 0, stop: 60, fx: 0, n: 's1 (1/3)', sel: true },
      { id: 1, start: 60, stop: 120, fx: 1, n: 's1 (2/3)', sel: false },
      { id: 2, start: 120, stop: 180, fx: 2, n: 's1 (3/3)' },
      { id: 3, start: 180, stop: 360, fx: 9, n: 's2' },
    ]);
    const short = { ...thirds(), sections: [line(0, 0.001), line(100), line(200)] };
    expect(wledState({ items: [short], brightness: 9 }).seg.map((s) => (s as { fx: number }).fx)).toEqual([1, 2]);
    expect(segmentCount([short, chain(2)])).toBe(3);
  });
});
