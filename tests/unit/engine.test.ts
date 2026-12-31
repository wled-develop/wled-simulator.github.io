// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseEffect } from '../../src/engine/effects';
import { Engine } from '../../src/engine/engine';

type Seg = { id: number; stop: number; [key: string]: unknown };
const segments = (e: Engine) => e.getState().seg as Seg[];
const run = (e: Engine, frames: number) => {
  for (let i = 0; i < frames; i++) e.frame(24);
};
const strip = async (len: number, extra = {}) => {
  const e = await Engine.load();
  e.configure({ leds: [{ start: 0, len, ...extra }] });
  return e;
};

describe('WLED engine', () => {
  it('offers the effects of the official build, the classic ones included (without Image, which needs a file)', async () => {
    const effects = (await Engine.load()).effects();
    expect(effects).toHaveLength(218);
    expect(effects.find((e) => e.name === 'Fire 2012')?.id).toBe(66);
    expect(effects.filter((e) => e.audio)).toHaveLength(37);
  });

  it('keeps segments, effect settings and colours of a WLED state', async () => {
    const e = await strip(300);
    const seg = [
      {
        id: 0,
        start: 0,
        stop: 100,
        fx: 9,
        sx: 140,
        ix: 90,
        pal: 0,
        col: [
          [255, 0, 0],
          [0, 0, 0],
          [0, 0, 0],
        ],
      },
      { id: 1, start: 100, stop: 300, grp: 3, rev: true, mi: true, fx: 28, sx: 90, pal: 11 },
    ];
    e.setState({ on: true, bri: 200, transition: 0, seg });
    run(e, 5);
    expect(e.getState()).toMatchObject({ on: true, bri: 200 });
    expect(segments(e).filter((s) => s.stop > 0)).toMatchObject(seg);
  });

  it('switches off segments that a preset does not use (stop: 0 entries)', async () => {
    const e = await strip(300);
    e.setState({
      transition: 0,
      seg: [0, 1, 2, 3, 4, 5].map((id) => ({ id, start: id * 50, stop: id * 50 + 50, fx: 0, col: ['FF0000'] })),
    });
    const source = await strip(300);
    source.setState({
      transition: 0,
      seg: [
        { id: 0, start: 0, stop: 150, fx: 0, col: ['0000FF'] },
        { id: 1, start: 150, stop: 300, fx: 0, col: ['0000FF'] },
      ],
    });
    e.setState({ seg: segments(source), transition: 0 });
    run(e, 5);
    expect(new Set(e.pixels())).toEqual(new Set([0x0000ff]));
  });

  it('loads the default settings of an effect like the WLED app (fxdef)', async () => {
    const e = await Engine.load();
    e.configure({ leds: [{ start: 0, len: 256 }], panels: [{ x: 0, y: 0, w: 16, h: 16, s: true }] });
    e.setState({ seg: [{ id: 0, fx: 66, fxdef: true }] });
    expect(segments(e)[0]).toMatchObject({ m12: 1 });
  });

  it('maps a zigzag matrix to the wiring order and puts strips behind it', async () => {
    const e = await Engine.load();
    const count = e.configure({
      leds: [
        { start: 0, len: 16 },
        { start: 16, len: 10 },
      ],
      panels: [{ x: 0, y: 0, w: 4, h: 4, s: true }],
    });
    expect(count).toBe(26);
    // left column red, strip behind the matrix green
    const seg = [
      { id: 0, start: 0, stop: 1, startY: 0, stopY: 4, fx: 0, col: ['FF0000'] },
      { id: 1, start: 16, stop: 26, startY: 0, stopY: 1, fx: 0, col: ['00FF00'] },
    ];
    e.setState({ transition: 0, seg });
    run(e, 5);
    const lit = [...e.pixels()].map((p, i) => (p === 0xff0000 ? i : -1)).filter((i) => i >= 0);
    expect(lit).toEqual([0, 7, 8, 15]);
    expect([...e.pixels().slice(16)].every((p) => p === 0x00ff00)).toBe(true);
  });

  it('computes the white channel of RGBW strips like WLED', async () => {
    const e = await strip(4, { type: 30, rgbwm: 2 }); // SK6812 RGBW, "accurate"
    e.setState({ transition: 0, seg: [{ id: 0, fx: 0, col: ['FFFFFF'] }] });
    run(e, 3);
    expect(e.pixels()[0]).toBe(0xff000000);
  });

  it('fades the brightness over the transition time', async () => {
    const e = await strip(10);
    e.setState({ bri: 255, transition: 0 });
    run(e, 3);
    e.setState({ bri: 55, transition: 10 }); // 1 s
    run(e, 20);
    expect(e.brightness()).toBeGreaterThan(60);
    expect(e.brightness()).toBeLessThan(250);
    run(e, 40);
    expect(e.brightness()).toBe(55);
  });

  it('is fast enough for 2000 LEDs', async () => {
    const e = await strip(2000);
    e.setState({
      transition: 0,
      seg: Array.from({ length: 10 }, (_, id) => ({
        id,
        start: id * 200,
        stop: id * 200 + 200,
        fx: [101, 207, 72, 75, 63, 9, 76, 110, 42, 38][id],
      })),
    });
    const start = performance.now();
    run(e, 500);
    expect((performance.now() - start) / 500).toBeLessThan(5); // ms per frame; about 0.1 on a desktop
  });

  it('runs at the same speed on every screen (144 Hz, 60 Hz, test step)', async () => {
    const changes = async (steps: number[]) => {
      const e = await Engine.load();
      e.configure({ seed: 5, leds: [{ start: 0, len: 300 }] });
      e.setState({ transition: 0, seg: [{ id: 0, fx: 20, sx: 255, col: ['FF0000'] }] }); // Sparkle: one new pixel per frame
      let last = '';
      let count = 0;
      for (let t = 0, i = 0; t < 5000; i++) {
        const ms = steps[i % steps.length]!;
        e.frame(ms);
        t += ms;
        const now = e.pixels().join();
        if (now !== last) count++;
        last = now;
      }
      return count;
    };
    const [fast, normal, test] = await Promise.all([changes([7]), changes([16, 17, 17]), changes([24])]);
    expect(fast).toBeGreaterThan(190);
    expect(Math.abs(normal! - fast!)).toBeLessThanOrEqual(8);
    expect(Math.abs(test! - fast!)).toBeLessThanOrEqual(12);
  });

  it('shows the running time in clock effects', async () => {
    const e = await Engine.load();
    e.configure({ time: 1000, leds: [{ start: 0, len: 256 }], panels: [{ x: 0, y: 0, w: 16, h: 16, s: true }] });
    e.setState({ transition: 0, seg: [{ id: 0, fx: 220, fxdef: true }] });
    run(e, 10);
    const before = e.pixels().join();
    run(e, 500); // 12 s
    expect(e.pixels().join()).not.toBe(before);
  });

  it('dims with the nightlight', async () => {
    const e = await strip(10);
    e.setState({ bri: 200, transition: 0, nl: { on: true, dur: 1, mode: 1, tbri: 0 } });
    run(e, 1300); // 31 s of one minute
    expect(e.brightness()).toBeLessThan(150);
  });

  it('rejects unusable input', async () => {
    const e = await Engine.load();
    expect(() => e.configure({ leds: [] })).toThrow();
    expect(() => e.configure({ leds: [{ start: 0, len: 0 }] })).toThrow();
  });
});

describe('effect description', () => {
  it('reads name, controls and use', () => {
    expect(parseEffect(1, 'A@!,Width,,,,Smooth;!;!;1')).toEqual({
      id: 1,
      name: 'A',
      controls: ['!', 'Width', '', '', '', 'Smooth'],
      colors: ['!'],
      palette: true,
      strip: true,
      matrix: false,
      audio: false,
    });
    expect(parseEffect(4, 'D@!;,!;;1')).toMatchObject({ colors: ['', '!'], palette: false });
    expect(parseEffect(2, 'B@!;;!;2f')).toMatchObject({ strip: false, matrix: true, audio: true });
    expect(parseEffect(3, 'C@!;;!;12')).toMatchObject({ strip: true, matrix: true });
    expect(parseEffect(4, 'RSVD')).toBeNull();
  });
});
