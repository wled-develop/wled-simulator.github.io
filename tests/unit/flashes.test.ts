// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { useApp } from '../../src/app/store';
import { newMatrix, newSection, newStrip, type Item } from '../../src/core/model';
import { dividedAtSections, withLook } from '../../src/core/segments';
import { canFlash, flashCounter } from '../../src/engine/flashes';
import { Simulation } from '../../src/engine/simulation';
import { screenColor, wireColor } from '../../src/render/light';

/** flashes of `perSecond` between two levels for 3 s, in steps of 25 ms */
const tooMany = (perSecond: number, from: number, to: number) => {
  const add = flashCounter();
  return Array.from({ length: 120 }, (_, i) => add(((i * 25 * perSecond) / 1000) % 1 < 0.5 ? from : to, i * 25)).some(Boolean);
};

describe('warning about rapid flashing (SIM-76)', () => {
  it('counts like WCAG 2.3.1: more than three flashes per second with enough contrast', () => {
    expect(tooMany(2, 0, 1)).toBe(false);
    expect(tooMany(5, 0, 1)).toBe(true);
    expect(tooMany(5, 0.3, 0.38)).toBe(false); // too little contrast
    expect(tooMany(5, 0.85, 1)).toBe(false); // both pictures bright
  });

  it('judges the real settings of every segment and leaves the running effects alone', async () => {
    const s = await Simulation.load();
    const id = (name: string) => s.effects.find((e) => e.name === name)!.id;
    const look = (i: Item, index: number, name: string, sx: number) =>
      withLook(i, index, (l) => ({ ...l, effect: id(name), settings: { ...s.effectDefaults(id(name), {}), sx } }));
    const flashing = (...items: Item[]) => {
      for (let next = s.unchecked(items); next; next = s.unchecked(items)) next();
      return s.flashing(items);
    };
    const line = newSection('line', [[0, 0], [9, 0]]); // prettier-ignore
    const strip = dividedAtSections(newStrip(1, 'a', [line, line]));
    expect(canFlash(id('Strobe'))).toBe(true);
    expect(canFlash(id('Rainbow'))).toBe(false);
    expect(flashing(look(strip, 1, 'Strobe', 128))).toEqual([]);
    expect(flashing(look(strip, 1, 'Strobe', 255))).toEqual([{ name: 'a (2/2)', effect: 'Strobe' }]);
    const matrix = newMatrix(2, 'm', [[0, 0], [9, 9]]); // prettier-ignore
    expect(flashing(look(matrix, 0, 'Blink', 255), look(matrix, 0, 'Noise2D', 128))).toEqual([{ name: 'm', effect: 'Blink' }]);
    const short = newStrip(3, 'b', [{ ...line, length: 0.2 }]);
    expect(flashing(look(short, 0, 'Strobe', 255))).toHaveLength(1);
    // the engine for defaults still answers as before
    expect(s.effectDefaults(id('Fire 2012'), {})).toMatchObject({ pal: 35, m12: 1 });
  });

  it('gives a steady picture while a slider is moved (SIM-76)', async () => {
    const s = await Simulation.load();
    const line = newSection('line', [[0, 0], [9, 0]], 1); // prettier-ignore
    const strobe = (sx: number, color = '#ffffff'): Item => ({
      ...newStrip(2, 'b', [line]),
      effect: 23,
      settings: { ...s.effectDefaults(23, {}), sx },
      colors: [color, '#000000', '#000000'],
    });
    const first = { ...newStrip(1, 'a', [line]), effect: 0 };
    const picture = () => [...s.pixels()].join();
    // not looked at yet: WLED does not calculate any picture, it follows afterwards
    s.sync({ items: [first, strobe(200)], brightness: 255 }, true, true);
    const before = picture();
    for (let sx = 200; sx < 256; sx++) {
      s.sync({ items: [first, strobe(sx)], brightness: 255 }, true, true);
      expect(picture()).toBe(before);
    }
    s.sync({ items: [first, strobe(255)], brightness: 255 }, true);
    expect(s.pixels()[0]).not.toBe(0);
    // looked at, but not accepted: these pixels are replaced, the preset keeps the effect
    const items = [first, strobe(255, '#ff8000')];
    for (let next = s.unchecked(items); next; next = s.unchecked(items)) next();
    expect(s.steady(items, [])).toEqual([{ start: 60, length: 60, color: '#ff8000' }]);
    expect(s.steady(items, ['Strobe'])).toEqual([]);
    expect(s.preset()).toContain('"fx":23');
    expect(screenColor(wireColor('#ff8000'), 255)!.map((v, k) => Math.abs(v - [255, 128, 0][k]!) < 3)).toEqual([true, true, true]);
  });

  it('pauses until the visitor accepts the effect; another effect asks again, a harmless one goes on', () => {
    const app = () => useApp.getState();
    const strobe = [{ name: 'a', effect: 'Strobe' }];
    useApp.setState({ running: true, flashing: [], flashAccepted: [], flashStopped: false });
    app().warn([]);
    expect(app().running).toBe(true);
    app().warn(strobe);
    expect(app()).toMatchObject({ running: false, flashStopped: true, flashing: strobe });
    app().warn([]); // slower again
    expect(app()).toMatchObject({ running: true, flashStopped: false, flashing: [] });
    app().warn(strobe);
    app().play(true);
    app().warn([{ name: 'b', effect: 'Strobe' }]);
    expect(app()).toMatchObject({ running: true, flashAccepted: ['Strobe'] });
    app().warn([...strobe, { name: 'c', effect: 'Blink' }]);
    expect(app().running).toBe(false);
    useApp.setState({ flashStopped: false }); // paused by the visitor: stays paused
    app().warn([]);
    expect(app().running).toBe(false);
  });
});
