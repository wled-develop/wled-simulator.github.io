import { describe, expect, it } from 'vitest';
import { importConfig } from '../../src/core/import';
import { isStrip, LED_TYPES, pixelCount } from '../../src/core/model';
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

  it('adds the outputs as strips if the matrix is not a single panel on the first output', () => {
    const cases = [[panel(), panel({ x: 32 })], [panel({ x: 1 })], [panel({ h: 1, w: 256 })], [panel({ h: 9 })], []];
    for (const panels of cases) {
      const result = read([bus(0, 256)], { panels })!;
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
      writeProject({ items: [], brightness: 1, photoLevel: 0, glow: 0, photo: null, scale: null, importNotes: [] }, '1'),
    ])
      expect(importConfig(json, names)).toBeNull();
  });

  it('gives a project that can be saved and opened again', () => {
    const { items, notes } = read(Array.from({ length: 200 }, (_, i) => bus(i * 9, 9)))!;
    expect(items).toHaveLength(100);
    const view = { items, brightness: 200, photoLevel: 0, glow: 60, photo: null, scale: null, importNotes: notes };
    expect(readProject(writeProject(view, '16.1.0'))).toEqual({ project: view });
  });
});
