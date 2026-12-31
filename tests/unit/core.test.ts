import { describe, expect, it } from 'vitest';
import {
  attach,
  canJoin,
  drawTo,
  endNear,
  flipped,
  guessSize,
  joined,
  moveSection,
  moveSectionHandle,
  removeSelected,
  reordered,
  splitOff,
  toggled,
} from '../../src/core/edit';
import { along, dist, firstPoint, lastPoint, matrixLeds, outline, path, sectionLeds, startAt } from '../../src/core/geometry';
import { pixelSpots } from '../../src/core/leds';
import {
  inWledOrder,
  LED_TYPES,
  ledCount,
  newMatrix,
  newSection,
  newStrip,
  pixelCount,
  setRectSize,
  type Pt,
  type Strip,
} from '../../src/core/model';
import { sampleItems } from '../../src/core/sample';
import { engineConfig, openPoints, outputs, TYPE_NAMES, wledState } from '../../src/core/wled';

const line = (a: Pt, b: Pt, length = 1) => newSection('line', [a, b], length);
/** 100 units per metre: down, then right, then a cable of 50 units, then right again */
const chain = () => newStrip(1, 'chain', [line([0, 0], [0, 100]), line([0, 100], [100, 100]), line([150, 100], [250, 100])]);
const rect = (start = 0) => {
  const s = newSection('rect', [
    [0, 0],
    [200, 100],
  ]);
  setRectSize(s, 2, 1);
  s.start = start;
  return s;
};
const sample = () => sampleItems({ matrix: 'M', tv: 'T', ceiling: 'C', sideboard: 'S' });

describe('sizes and pixels', () => {
  it('counts pixels from length, density and LEDs per pixel, rounded up (SIM-05, SIM-20)', () => {
    const s = newStrip(1, 's', [line([0, 0], [1, 0], 1.7), line([1, 0], [2, 0], 0.7)]);
    expect(pixelCount(s)).toBe(144); // 2.4 m x 60, no rounding error from 1.7 + 0.7
    expect(pixelCount({ ...s, perM: 50 })).toBe(120);
    const uneven = { ...s, perM: 144, sections: [line([0, 0], [1, 0], 1.3)] };
    expect([ledCount(uneven), pixelCount(uneven)]).toEqual([188, 188]); // 187.2, as in the Calculator
    expect(pixelCount({ ...s, perM: 84, group: 6 })).toBe(34); // 201.6 / 6 = 33.6
    expect(pixelCount({ ...s, perM: 1, sections: [line([0, 0], [1, 0], 0.05)] })).toBe(1);
  });

  it('spreads the LEDs of a rectangle by the entered width and height, not by the drawing (SIM-17)', () => {
    const s = rect();
    setRectSize(s, 3, 1); // drawn 2:1, really 3:1
    const top = sectionLeds(s, 80).filter((p) => p[1] < 0.01);
    expect(s.length).toBe(8);
    expect(top).toHaveLength(30);
  });

  it('gives every pixel its place, over all sections of a strip (SIM-10)', () => {
    const spots = pixelSpots([{ ...chain(), perM: 10 }]);
    expect(spots).toHaveLength(30);
    expect(spots.map((s) => s.points[0]).slice(9, 11)).toEqual([
      [0, 95],
      [5, 100],
    ]);
    expect(spots[20]!.points[0]).toEqual([155, 100]);
  });

  it('draws COB without gaps, but never across a cable', () => {
    const cob: Strip = { ...chain(), type: 'cob-rgb-24v', perM: 24, group: 12 };
    const spots = pixelSpots([cob]);
    expect(spots).toHaveLength(6);
    const ends = (n: number) => spots[n]!.lines!.map((l) => l.at(-1)![0]);
    expect(spots[4]!.lines![0]![0]![0]).toBeGreaterThan(150);
    expect(Math.max(...ends(3))).toBeLessThanOrEqual(100);
    expect(spots[0]!.lines![0]!.at(-1)).toEqual(spots[1]!.points[0]);
  });
});

describe('shapes', () => {
  it('starts a rectangle at any point of its outline, corners and edge middles snap (SIM-16)', () => {
    expect(outline(rect(2))[0]).toEqual([200, 100]);
    expect(outline(rect(2.5))[0]).toEqual([100, 100]);
    expect(outline(rect(2.5))).toHaveLength(6);
    expect(startAt(rect(), [190, 5])).toBe(1);
    expect(startAt(rect(), [104, 103])).toBe(2.5);
    expect(startAt(rect(), [3, 4])).toBe(0);
    expect(startAt(rect(), [200, 30])).toBeCloseTo(1.3);
  });

  it('moves the start of a circle along the circle', () => {
    const c = newSection('circle', [
      [0, 50],
      [100, 50],
    ]);
    c.start = startAt(c, [50, 0]);
    expect(dist(outline(c)[0]!, [50, 0])).toBeLessThan(1e-9);
  });

  it('draws an arc through its middle point', () => {
    const arc = drawTo(newSection('arc', []), [0, 100], [200, 100]);
    const o = outline(arc);
    expect(o).toHaveLength(65);
    expect(Math.min(...o.map((p) => dist(p, arc.points[1]!)))).toBeLessThan(3);
  });

  it('keeps the corner where drawing began as the start of a rectangle', () => {
    const r = drawTo(newSection('rect', []), [200, 100], [50, 20]);
    expect(r.points).toEqual([
      [50, 20],
      [200, 100],
    ]);
    expect(outline(r)[0]).toEqual([200, 100]);
  });

  it('places the points in the middle of equal pieces', () => {
    expect(
      along(
        [
          [0, 0],
          [100, 0],
        ],
        4,
      ).map((p) => p[0]),
    ).toEqual([12.5, 37.5, 62.5, 87.5]);
  });
});

describe('editing', () => {
  it('continues a strip at both ends; the data always runs through (SIM-14)', () => {
    const items = [chain()];
    expect(endNear(items, [255, 108], 26)).toMatchObject({ end: 'last', point: [250, 100] });
    expect(endNear(items, [300, 200], 26)).toBeNull();
    const s = chain();
    expect(attach(s, line([250, 100], [250, 0]), 'last')).toBe(3);
    expect(attach(s, line([0, 0], [80, 0]), 'first')).toBe(0);
    expect(firstPoint(s)).toEqual([80, 0]);
    expect(path(s.sections[0]!).at(-1)).toEqual(path(s.sections[1]!)[0]);
    expect(lastPoint(s)).toEqual([250, 0]);
  });

  it('guesses the length of a new section from the scale of its strip', () => {
    const s = line([250, 100], [250, 350]);
    guessSize(s, chain());
    expect(s.length).toBe(2.5);
    const r = drawTo(newSection('rect', []), [0, 0], [300, 100]);
    guessSize(r, null);
    expect(r).toMatchObject({ width: 0.75, height: 0.25, length: 2 });
  });

  it('moves one section only; near its neighbour it snaps back (SIM-15)', () => {
    const away = moveSection(chain(), 0, [-40, -40]);
    expect(away.sections[0]!.points).toEqual([
      [-40, -40],
      [-40, 60],
    ]);
    expect(away.sections[1]).toEqual(chain().sections[1]);
    expect(moveSection(away, 0, [35, 45]).sections[0]!.points[1]).toEqual([0, 100]);
  });

  it('moves connected points together and closes a cable near the neighbour', () => {
    const s = moveSectionHandle(chain(), 0, 1, [20, 130]);
    expect(s.sections[0]!.points[1]).toEqual([20, 130]);
    expect(s.sections[1]!.points[0]).toEqual([20, 130]);
    expect(moveSectionHandle(chain(), 2, 0, [108, 95]).sections[2]!.points[0]).toEqual([100, 100]);
  });

  it('deletes groups, single sections and strips without sections (SIM-12, SIM-13)', () => {
    const items = [chain(), newStrip(2, 'b', [line([0, 0], [9, 0])]), newStrip(3, 'c', [line([0, 0], [9, 0])])];
    expect(removeSelected(items, { ids: [1, 3], section: null }).map((i) => i.id)).toEqual([2]);
    expect((removeSelected(items, { ids: [1], section: 1 })[0] as Strip).sections).toHaveLength(2);
    expect(removeSelected(items, { ids: [2], section: 0 }).map((i) => i.id)).toEqual([1, 3]);
    expect(toggled(toggled({ ids: [1], section: 2 }, 3), 1)).toEqual({ ids: [3], section: null });
  });

  it('turns the data direction, joins equal types only and splits again (SIM-11)', () => {
    const s = chain();
    const f = flipped(s);
    expect([firstPoint(f), lastPoint(f)]).toEqual([lastPoint(s), firstPoint(s)]);
    expect(flipped(f)).toEqual(s);
    const other = newStrip(2, 'b', [line([0, 0], [9, 0])]);
    expect(canJoin(s, other)).toBe(true);
    expect(canJoin(s, { ...other, type: 'cob-rgb-24v' })).toBe(false);
    expect((joined([s, other], 1, 2) as Strip[]).map((i) => i.sections.length)).toEqual([4]);
    expect((splitOff([s, other], 1, 1, 7, 'new') as Strip[]).map((i) => [i.id, i.sections.length])).toEqual([
      [1, 2],
      [7, 1],
      [2, 1],
    ]);
  });

  it('keeps matrices in front of strips', () => {
    const items = inWledOrder(sample());
    expect(reordered(items, 1, 1)).toBe(items);
    expect(reordered(items, 2, 1).map((i) => i.id)).toEqual([1, 3, 2, 4]);
  });
});

describe('WLED configuration', () => {
  it('lays strips behind the matrix, in state and outputs (SIM-35, SIM-50)', () => {
    const items = sample();
    expect(outputs(items).map((o) => [o.start, o.length])).toEqual([
      [0, 256],
      [256, 204],
      [460, 132],
      [592, 144],
    ]);
    const { seg } = wledState({ items, brightness: 9 }) as { seg: object[] };
    expect(seg[0]).toMatchObject({
      start: 0,
      stop: 16,
      startY: 0,
      stopY: 16,
      col: [
        [255, 128, 0],
        [0, 0, 0],
        [0, 64, 255],
      ],
    });
    expect(seg[1]).toMatchObject({ start: 256, stop: 460, startY: 0, stopY: 1 });
    expect(engineConfig([])).toBeNull();
  });

  it('reports missing and doubled pins, also for the clock line (SIM-51)', () => {
    const strip = (id: number, extra: Partial<Strip>) => ({ ...newStrip(id, `${id}`, [line([0, 0], [9, 0])]), ...extra });
    const items = [
      strip(1, { gpio: 16 }),
      strip(2, { gpio: 4, type: 'apa102-5v' }),
      strip(3, { gpio: 5, type: 'apa102-5v', clockGpio: 16 }),
      strip(4, { gpio: 18, perM: 2049 }),
    ];
    const open = openPoints(items);
    expect(open.noPin.map((i) => i.id)).toEqual([2]);
    expect(open.samePin.map((i) => i.id)).toEqual([1, 3]);
    expect(open.tooLong.map((i) => i.id)).toEqual([4]);
  });
});

it('knows the name of every LED type in WLED (SIM-22)', () => {
  for (const t of LED_TYPES) expect(TYPE_NAMES[t.wledType], t.id).toBeTruthy();
});

describe('matrix wiring', () => {
  it('follows first LED, direction and zigzag (SIM-07)', () => {
    const m = {
      ...newMatrix(1, 'm', [
        [0, 0],
        [30, 20],
      ]),
      cols: 3,
      rows: 2,
    };
    const cells = (x: object) => matrixLeds({ ...m, ...x }).map(([a, b]) => `${(a - 5) / 10}${(b - 5) / 10}`);
    expect(cells({})).toEqual(['00', '10', '20', '21', '11', '01']);
    expect(cells({ firstLed: 2, vertical: true, serpentine: false })).toEqual(['21', '20', '11', '10', '01', '00']);
  });
});
