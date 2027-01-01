// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { matrixLeds } from '../../src/core/geometry';
import { pixelSpots } from '../../src/core/leds';
import { newMatrix, newSection, newStrip, type Matrix, type Project } from '../../src/core/model';
import { dividedAtSections, withLook, withSegmentStart } from '../../src/core/segments';
import { sampleItems } from '../../src/core/sample';
import { Engine } from '../../src/engine/engine';
import { FRAME_MS, MAX_SEGMENTS, Simulation } from '../../src/engine/simulation';
import { glowColor, ledColor, screenColor } from '../../src/render/light';

const sample = (): Project => ({ items: sampleItems({ matrix: 'M', tv: 'T', ceiling: 'C', sideboard: 'S' }), brightness: 200 });
const lit = (s: Simulation) => s.pixels().filter((p) => p !== 0).length;

describe('simulation', () => {
  it('runs the example; when paused it shows a picture at once', async () => {
    const s = await Simulation.load();
    expect(s.sync(sample(), true)).toBe(true);
    expect(s.pixels()).toHaveLength(736);
    expect(lit(s)).toBeGreaterThan(300);
  });

  it('runs as many parts as it accepts, even with very long names, and refuses more', async () => {
    const s = await Simulation.load();
    const strip = sample().items[1]!;
    const items = Array.from({ length: MAX_SEGMENTS + 1 }, (_, i) => ({ ...strip, id: i + 1, name: 'ü'.repeat(500) }));
    expect(s.sync({ items: items.slice(1), brightness: 200 }, true)).toBe(true);
    expect(s.pixels()).toHaveLength(MAX_SEGMENTS * 204);
    expect(lit(s)).toBeGreaterThan(MAX_SEGMENTS * 200);
    expect(s.sync({ items, brightness: 200 }, true)).toBe(false);
  });

  it('has the same limit for segments as the engine', async () => {
    const engine = await Engine.load();
    engine.configure({ leds: [{ start: 0, len: 400 }] });
    engine.setState({ seg: Array.from({ length: 80 }, (_, id) => ({ id, start: id * 5, stop: id * 5 + 5 })) });
    const seg = engine.getState().seg as { stop: number }[];
    expect(seg.filter((s) => s.stop > 0)).toHaveLength(MAX_SEGMENTS);
  });

  it('refuses an empty drawing and more pixels than WLED can handle', async () => {
    const s = await Simulation.load();
    s.sync(sample(), false);
    expect(s.preset()).not.toBeNull();
    expect(s.sync({ items: [], brightness: 200 }, false)).toBe(false);
    expect(s.preset()).toBeNull(); // never the text of an older drawing
    const long = newStrip(1, 'long', [
      newSection(
        'line',
        [
          [0, 0],
          [9, 0],
        ],
        200,
      ),
    ]);
    expect(s.sync({ items: [{ ...long, perM: 144 }], brightness: 200 }, false)).toBe(false);
  });

  it('loads the effect defaults of WLED and keeps the palette if the effect has none', async () => {
    const s = await Simulation.load();
    const id = (name: string) => s.effects.find((e) => e.name === name)!.id;
    expect(s.effectDefaults(id('Fire 2012'), {})).toMatchObject({ pal: 35, m12: 1 });
    expect(s.effectDefaults(id('Solid'), { pal: 11 })).toMatchObject({ pal: 11, sx: 128 });
  });

  it.each([0, 1, 2, 3].flatMap((firstLed) => [true, false].flatMap((v) => [true, false].map((z) => [firstLed, v, z] as const))))(
    'shows the matrix the right way round for every wiring: corner %i, vertical %s, zigzag %s',
    async (firstLed, vertical, serpentine) => {
      const s = await Simulation.load();
      const m: Matrix = {
        ...newMatrix(1, 'm', [
          [0, 0],
          [60, 40],
        ]),
        cols: 6,
        rows: 4,
        firstLed,
        vertical,
        serpentine,
        effect: 0,
        colors: ['#ff0000', '#000000', '#000000'],
      };
      s.sync({ items: [m], brightness: 255 }, false);
      // light one LED through WLED's own coordinates: segment of 1 x 1 at column 4, row 1
      const seg = JSON.parse(s.preset()!) as { seg: object[] };
      expect(seg.seg[0]).toMatchObject({ stop: 6, stopY: 4 });
      const single = { ...m, settings: { start: 4, stop: 5, startY: 1, stopY: 2 } };
      s.sync({ items: [single], brightness: 255 }, false);
      for (let i = 0; i < 5; i++) s.frame(FRAME_MS);
      const leds = matrixLeds(m);
      const on = [...s.pixels()].flatMap((p, i) => (p ? [leds[i]] : []));
      expect(on).toEqual([[45, 15]]);
    },
  );

  const wirings = [0, 1, 2, 3].flatMap((first) => [true, false].flatMap((vertical) => [true, false].map((serpentine) => ({ first, vertical, serpentine })))); // prettier-ignore
  it.each(wirings)('shows a picture across several panels, next to another matrix and a strip: %o', async (wiring) => {
    const s = await Simulation.load();
    const base = { effect: 0, colors: ['#ff0000', '#000000', '#000000'] as Matrix['colors'] };
    const other = { ...newMatrix(1, 'other', [[500, 0], [540, 80]]), ...base, cols: 4, rows: 8, settings: { start: 0, stop: 1, startY: 7, stopY: 8 } }; // prettier-ignore
    // 2 x 3 panels of 5 x 2 pixels, 10 units per pixel; in WLED's field behind the 4 columns of the other matrix
    const m = { ...newMatrix(2, 'm', [[0, 0], [100, 60]]), ...base, cols: 5, rows: 2, firstLed: 1, panels: { across: 2, down: 3, ...wiring } }; // prettier-ignore
    const single = { ...m, settings: { start: 4 + 7, stop: 4 + 8, startY: 3, stopY: 4 } };
    const strip = { ...newStrip(3, 's', [newSection('line', [[0, 700], [300, 700]], 0.05)]), ...base }; // prettier-ignore
    const items = [other, single, strip];
    expect(s.sync({ items, brightness: 255 }, false)).toBe(true);
    for (let i = 0; i < 5; i++) s.frame(FRAME_MS);
    const spots = pixelSpots(items);
    expect(s.pixels()).toHaveLength(spots.length);
    const on = [...s.pixels()].flatMap((p, i) => (p ? spots[i]!.points : []));
    expect(on).toEqual([[505, 75], [75, 35], [50, 700], [150, 700], [250, 700]]); // prettier-ignore
  });

  it('refuses matrices that WLED would switch off', async () => {
    const s = await Simulation.load();
    const m = { ...newMatrix(1, 'm', [[0, 0], [9, 9]]), cols: 8, rows: 8 }; // prettier-ignore
    const items = Array.from({ length: 19 }, (_, i) => ({ ...m, id: i + 1 }));
    expect(s.sync({ items: items.slice(1), brightness: 9 }, true)).toBe(true);
    expect(s.sync({ items, brightness: 9 }, true)).toBe(false);
  });

  it('removes a segment that is no longer there and shows a new one at once while paused (SIM-35)', async () => {
    const s = await Simulation.load();
    const line = newSection('line', [[0, 0], [9, 0]], 1); // prettier-ignore
    const solid = { ...newStrip(1, 's', [line, line]), effect: 0, colors: ['#ff0000', '#000000', '#000000'] as Matrix['colors'] };
    const two = withLook(dividedAtSections(solid), 1, (l) => ({ ...l, colors: ['#0000ff', '#000000', '#000000'] }));
    const ends = () => [s.pixels()[0], s.pixels()[119]];
    const stops = () => (JSON.parse(s.preset()!) as { seg: { stop: number }[] }).seg.map((q) => q.stop).filter(Boolean);
    s.sync({ items: [two], brightness: 255 }, true);
    expect(ends()).toEqual([0xff0000, 0xff]);
    expect(stops()).toEqual([60, 120]);
    s.sync({ items: [solid], brightness: 255 }, true);
    expect(ends()).toEqual([0xff0000, 0xff0000]);
    expect(stops()).toEqual([120]);
    s.sync({ items: [two], brightness: 255 }, true);
    expect(ends()).toEqual([0xff0000, 0xff]);
  });

  it('while paused an effect does not start from nothing when its border moves (SIM-35)', async () => {
    const s = await Simulation.load();
    const line = newSection('line', [[0, 0], [9, 0]], 1); // prettier-ignore
    const fire = dividedAtSections({ ...newStrip(1, 's', [line, line]), effect: 66, settings: s.effectDefaults(66, {}) });
    s.sync({ items: [fire], brightness: 255 }, true);
    const before = lit(s);
    s.sync({ items: [withSegmentStart(fire, 1, 50)], brightness: 255 }, true);
    expect(lit(s)).toBeGreaterThan(before / 2);
  });

  it('writes a preset without device-wide transition settings that switches off other segments', async () => {
    const s = await Simulation.load();
    s.sync(sample(), false);
    const preset = JSON.parse(s.preset()!) as { seg: { stop: number }[] };
    expect(preset).not.toHaveProperty('transition');
    expect(preset).not.toHaveProperty('bs');
    expect(preset.seg.filter((q) => q.stop > 0)).toHaveLength(4);
    expect(preset.seg.some((q) => q.stop === 0)).toBe(true);
  });
});

describe('screen colours', () => {
  it('undo the gamma correction, apply brightness and mix in white', () => {
    expect(screenColor(0, 255)).toBeNull();
    expect(screenColor(0xff0000, 255)).toEqual([255, 0, 0]);
    expect(screenColor(0x37, 255)).toEqual([0, 0, 127]); // 55 on the wire is half brightness for the eye
    expect(screenColor(0xff000000, 255)).toEqual([255, 255, 255]);
    expect(screenColor(0xff0000, 55)).toEqual([127, 0, 0]);
  });

  it('a dim LED never looks darker than one that is off', () => {
    const off: [number, number, number] = [69, 75, 89];
    expect(ledColor(null, off)).toBe('rgb(69,75,89)');
    expect(ledColor([255, 0, 0], off)).toBe('rgb(255,0,0)');
    for (let v = 1; v < 256; v++) {
      const drawn = ledColor([v, v, v], off).match(/\d+/g)!.map(Number);
      drawn.forEach((c, i) => expect(c).toBeGreaterThanOrEqual(off[i]!));
    }
  });
  it('a dim LED gives a faint glow, not a dark one that hides the photo', () => {
    expect(glowColor([255, 128, 0])).toBe('rgba(255,128,0,1.000)');
    expect(glowColor([20, 0, 0])).toBe('rgba(255,0,0,0.078)');
    expect(glowColor([0, 0, 0])).toBe('transparent');
  });
});
