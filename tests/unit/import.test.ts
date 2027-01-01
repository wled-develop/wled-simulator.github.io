import { describe, expect, it } from 'vitest';
import { sharedProject } from '../../src/app/share';
import { joined, splitOff } from '../../src/core/edit';
import { importConfig } from '../../src/core/import';
import {
  isStrip,
  LED_TYPES,
  newMatrix,
  pixelCount,
  retyped,
  setRectSize,
  totalLength,
  type Matrix,
  type Strip,
} from '../../src/core/model';
import { readProject, writeProject } from '../../src/core/project';
import { engineConfig, outputs } from '../../src/core/wled';

const names = { strip: (n: number) => `S${n}`, matrix: (n: number) => `M${n}` };
const bus = (start: number, len: number, more: object = {}) => ({
  start,
  len,
  pin: [16],
  order: 0,
  rev: false,
  skip: 0,
  type: 22,
  ...more,
});
const panel = (more: object = {}) => ({ b: false, r: false, v: false, s: true, x: 0, y: 0, h: 8, w: 32, ...more });
const read = (ins: unknown, matrix?: object) => importConfig(JSON.stringify({ hw: { led: { total: 1, ins, matrix } } }), names);

describe('import of a WLED configuration (SIM-52)', () => {
  it('takes over outputs, pins, colour order and the matrix', () => {
    const result = read([bus(0, 256, { pin: [2], order: 1 }), bus(256, 300, { pin: [4, 5], type: 51 }), bus(556, 77, { type: 30 })], {
      mpc: 1,
      panels: [panel({ b: true, r: true, v: true, s: false })],
    })!;
    expect(result.notes).toEqual([]);
    expect(outputs(result.items)).toMatchObject([
      { name: 'M1', start: 0, length: 256, gpio: 2, clockGpio: null, colorOrder: 'RGB', type: 'WS281x RGB' },
      { name: 'S2', start: 256, length: 300, gpio: 4, clockGpio: 5, colorOrder: 'GRB', type: 'APA102 RGB' },
      { name: 'S3', start: 556, length: 77, gpio: 16, clockGpio: null, type: 'SK6812/WS2814 RGBW' },
    ]);
    expect(engineConfig(result.items)!.panels).toEqual([{ x: 0, y: 0, w: 32, h: 8, b: true, r: true, v: true, s: false }]);
  });

  it('gives all four corners back', () => {
    for (const b of [false, true])
      for (const r of [false, true]) {
        const { items } = read([bus(0, 256)], { panels: [panel({ b, r })] })!;
        expect(engineConfig(items)!.panels).toMatchObject([{ b, r }]);
      }
  });

  it('keeps the exact number of LEDs for every type', () => {
    for (const type of new Set(LED_TYPES.map((t) => t.wledType))) {
      const wrong: number[] = [];
      for (let len = 1; len <= 2100; len++) if (pixelCount(read([bus(0, len, { type })])!.items[0]!) !== len) wrong.push(len);
      expect(wrong).toEqual([]);
    }
  });

  it('keeps the pixels of the device when type or density are corrected (TODO 162)', () => {
    const strip = read([bus(0, 300)])!.items[0] as Strip;
    expect([totalLength(strip), pixelCount(strip)]).toEqual([5, 300]);
    const other = retyped(strip, { type: 'ws2811-24v', perM: 60, group: 6 });
    expect([totalLength(other), pixelCount(other)]).toEqual([30, 300]);
    expect(totalLength(retyped(other, { type: strip.type, perM: 30, group: 1 }))).toBe(10);
  });

  it('keeps them for every type and for densities that no whole centimetre fits', () => {
    for (const perM of [1, 10, 30, 74, 96, 144, 332, 528, 999])
      for (let pixels = 1; pixels <= 1200; pixels++) {
        const strip = { ...(read([bus(0, pixels)])!.items[0] as Strip) };
        expect(pixelCount(retyped(strip, { perM }))).toBe(pixels);
      }
  });

  it('keeps them across several sections and rectangles', () => {
    const imported = read([bus(0, 300)])!.items[0] as Strip;
    const line = imported.sections[0]!;
    const rect = { ...line, shape: 'rect' as const };
    setRectSize(rect, 0.6, 0.4);
    const strip = { ...imported, sections: [{ ...line, length: 3 }, rect] };
    expect(pixelCount(strip)).toBe(300);
    const next = retyped(strip, { perM: 144 });
    expect(pixelCount(next)).toBe(300);
    const [a, b] = next.sections;
    expect(a!.length).toBeCloseTo(1.25, 2);
    expect(b!.length).toBeCloseTo(2 * (b!.width + b!.height), 3);
    expect(b!.width / b!.height).toBeCloseTo(1.5, 1);
  });

  it('keeps them for types that group LEDs, and leaves lengths that would vanish or miss the count', () => {
    const imported = read([bus(0, 300)])!.items[0] as Strip;
    for (const group of [3, 6, 12])
      for (const perM of [30, 144, 999, 2000]) {
        const strip = retyped(imported, { perM, group });
        // kept by the new length, or the length stayed as it was
        expect(pixelCount(strip) === 300 || totalLength(strip) === 5).toBe(true);
      }
    const one = read([bus(0, 1)])!.items[0] as Strip;
    expect(totalLength(retyped(one, { perM: 2000 }))).toBe(totalLength(one));
    const line = imported.sections[0]!;
    const short = { ...imported, devicePixels: 150, sections: [2.45, 2.45, 0.1].map((length) => ({ ...line, length })) };
    expect(retyped({ ...short, perM: 30 }, { perM: 2000 }).sections.every((s) => s.length > 0)).toBe(true);
    const rect = { ...line, shape: 'rect' as const };
    setRectSize(rect, 2.45, 0.05);
    const flat = { ...imported, perM: 30, devicePixels: 300, sections: [{ ...line, length: 5 }, rect] };
    const next = retyped(flat, { perM: 2000 }).sections[1]!;
    expect(next.width > 0 && next.height > 0).toBe(true);
  });

  it('keeps them when imported strips are joined or split', () => {
    const items = read([bus(0, 150), bus(150, 150)])!.items;
    const [first, second] = items as [Strip, Strip];
    const both = joined(items, first.id, second.id)[0] as Strip;
    expect(both.devicePixels).toBe(300);
    expect(pixelCount(retyped(both, { perM: 30 }))).toBe(300);
    const parts = splitOff([both], both.id, 1, 9, 'x') as Strip[];
    expect(parts.map((p) => p.devicePixels)).toEqual([150, 150]);
    const drawn = { ...second, devicePixels: 12 };
    expect((joined([first, drawn], first.id, drawn.id)[0] as Strip).devicePixels).toBeUndefined();
  });

  it('leaves the length once the visitor has changed it, and a measured one', () => {
    const strip = read([bus(0, 300)])!.items[0] as Strip;
    const section = strip.sections[0]!;
    const shorter = { ...strip, sections: [{ ...section, length: 2 }] };
    expect(totalLength(retyped(shorter, { perM: 30 }))).toBe(2);
    const measured = { ...strip, sections: [{ ...section, measured: true }] };
    expect(totalLength(retyped(measured, { perM: 30 }))).toBe(5);
  });

  it('keeps that number in the project, but not in a shared link', () => {
    const project = {
      items: read([bus(0, 300)])!.items,
      brightness: 128,
      photoLevel: 0,
      glow: 50,
      photo: null,
      scene: 'living' as const,
      scale: null,
      importNotes: [],
    };
    const back = readProject(writeProject(project, '16.1.0'));
    expect('project' in back && back.project.items[0]).toMatchObject({ devicePixels: 300 });
    expect(sharedProject(project, false)).not.toContain('devicePixels');
  });

  it('takes over LED data only (SIM-54)', () => {
    const config = {
      nw: { ins: [{ ssid: 'secret', psk: 'secret' }] },
      if: { mqtt: { user: 'secret' } },
      hw: { led: { ins: [bus(0, 5, { text: 'secret' })] } },
    };
    expect(JSON.stringify(importConfig(JSON.stringify(config), names))).not.toContain('secret');
  });

  it('says what it could not take over', () => {
    expect(read([bus(0, 5), bus(5, 1, { type: 41 }), bus(6, 9, { type: 80 })])).toMatchObject({ items: [{}], notes: ['skipped'] });
    expect(read([bus(0, 5, { type: 24 })])!.notes).toEqual(['type']);
    expect(read([bus(0, 5, { type: 29 })])).toMatchObject({ items: [{ type: 'sk6812-rgbw-5v' }], notes: ['type'] });
    const clock = read([bus(0, 5, { type: 50, pin: [1, 3] })])!;
    expect(clock).toMatchObject({ items: [{ gpio: 1, clockGpio: 3 }], notes: ['type'] });
    expect(read([bus(5, 5), bus(0, 5)])).toMatchObject({ notes: [] }); // only listed in another order
    for (const start of [0, 9]) expect(read([bus(0, 5), bus(start, 5)])!.notes).toEqual(['order']);
    for (const more of [{ rev: true }, { skip: 1 }, { order: 16 }]) expect(read([bus(0, 5, more)])!.notes).toEqual(['extras']);
  });

  it('mentions a colour order for single LED ranges', () => {
    const config = (com: object[]) => JSON.stringify({ hw: { com, led: { ins: [bus(0, 5)] } } });
    expect(importConfig(config([]), names)!.notes).toEqual([]);
    expect(importConfig(config([{ start: 0, len: 2, order: 1 }]), names)!.notes).toEqual(['extras']);
  });

  const wirings = [0, 1, 2, 3].flatMap((first) =>
    [false, true].flatMap((vertical) => [false, true].map((serpentine) => ({ first, vertical, serpentine }))),
  );
  it.each(wirings)('takes over several panels in any usual order: %o (SIM-07)', (wiring) => {
    const m: Matrix = { ...newMatrix(1, 'M1', [[0, 0], [9, 9]]), cols: 8, rows: 4, firstLed: 3, panels: { across: 3, down: 2, ...wiring } }; // prettier-ignore
    const { panels } = engineConfig([m])!;
    const result = read([bus(0, 192), bus(192, 5)], { mpc: 6, panels })!;
    expect(result.notes).toEqual([]);
    expect(engineConfig(result.items)!.panels).toEqual(panels);
    expect(result.items).toMatchObject([{ panels: { across: 3, down: 2 } }, { name: 'S2' }]);
  });

  it('takes over a matrix on several outputs (SIM-07)', () => {
    const two = [panel(), panel({ x: 32 })];
    const result = read([bus(0, 256, { pin: [4] }), bus(256, 256, { pin: [5] }), bus(512, 9)], { mpc: 2, panels: two })!;
    expect(result.notes).toEqual([]);
    expect(outputs(result.items).map((o) => [o.name, o.start, o.length, o.gpio])).toEqual([
      ['M1 (1/2)', 0, 256, 4],
      ['M1 (2/2)', 256, 256, 5],
      ['S2', 512, 9, 16],
    ]);
    const other = [bus(256, 256, { type: 30 }), bus(256, 256, { order: 1 }), bus(257, 256), bus(256, 255)];
    for (const second of other) expect(read([bus(0, 256), second], { mpc: 2, panels: two })!.notes).toContain('matrix');
    expect(read([bus(0, 100), bus(100, 156)], { panels: [panel()] })!.notes).toEqual(['matrix']); // not whole rows
  });

  it('counts as many panels as WLED does (mpc)', () => {
    expect(read([bus(0, 256)], { panels: [panel(), panel({ x: 32 })] })!.notes).toEqual([]);
    expect(read([bus(0, 256)], { mpc: 2, panels: [panel()] })!.notes).toEqual([]);
  });

  it('adds the outputs as strips if the simulator cannot show the matrix', () => {
    const cases = [
      [panel(), panel({ x: 32 })], // more LEDs than the output
      [panel({ w: 16 }), panel({ w: 16, x: 16, r: true })], // different wiring
      [panel({ w: 16 }), panel({ w: 16, x: 17 })], // gap
      [panel({ w: 16 }), panel({ w: 16 })], // same place
      [panel({ x: 1 })],
      [panel({ h: 1, w: 256 })],
      [panel({ h: 9 })],
      [],
    ];
    for (const panels of cases) {
      const result = read([bus(0, 256)], { mpc: Math.max(1, panels.length), panels })!;
      expect(result.notes).toEqual(['matrix']);
      expect(result.items.every(isStrip)).toBe(true);
    }
  });

  it('copes with missing and broken values', () => {
    expect(read([{}])).toMatchObject({ items: [{ gpio: null, colorOrder: 'GRB', type: 'ws2812b-5v' }], notes: [] });
    expect(read([bus(0, 5, { pin: [255], order: 9 })])).toMatchObject({ items: [{ gpio: null, colorOrder: 'GRB' }] });
    for (const len of [0, -1, 1.5, 'x', 1e9]) expect(read([bus(0, 5, { len })])).toBeNull();
    for (const ins of [undefined, null, [], {}, 'x']) expect(read(ins)).toBeNull();
    for (const json of [
      '',
      'x',
      'null',
      '[]',
      '{}',
      '{"hw":null}',
      writeProject({ items: [], brightness: 1, photoLevel: 0, glow: 0, photo: null, scene: 'living', scale: null, importNotes: [] }, '1'),
    ])
      expect(importConfig(json, names)).toBeNull();
  });

  it('gives a project that can be saved and opened again', () => {
    const { items, notes } = read(Array.from({ length: 200 }, (_, i) => bus(i * 9, 9)))!;
    expect(items).toHaveLength(100);
    const view = {
      items,
      brightness: 200,
      photoLevel: 0,
      glow: 60,
      photo: null,
      scene: 'living' as const,
      scale: null,
      importNotes: notes,
    };
    expect(readProject(writeProject(view, '16.1.0'))).toEqual({ project: view });
  });
});

it('reads the LED settings of a real controller with WLED 16.1.0 (V43, 30 LEDs on GPIO 16)', () => {
  // as in its cfg.json, without all other settings
  const output = { start: 0, len: 30, pin: [16], order: 0, rev: false, skip: 0, type: 22, ref: false, rgbwm: 0, freq: 0 };
  const ins = [{ ...output, maxpwr: 850, ledma: 55, drv: 0, text: '' }];
  const led = { total: 30, maxpwr: 850, cct: false, cr: false, ic: false, cb: 0, fps: 42, rgbwm: 255, ins };
  const read = importConfig(JSON.stringify({ rev: [1, 0], hw: { led } }), { strip: (n) => `S${n}`, matrix: (n) => `M${n}` })!;
  expect(read.notes).toEqual([]);
  expect(read.items).toHaveLength(1);
  expect(read.items[0]).toMatchObject({ name: 'S1', type: 'ws2812b-5v', gpio: 16, clockGpio: null, colorOrder: 'GRB' });
  expect(pixelCount(read.items[0]!)).toBe(30);
});
