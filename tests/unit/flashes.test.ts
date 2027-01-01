// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { useApp } from '../../src/app/store';
import { newMatrix, newSection, newStrip, type Item } from '../../src/core/model';
import { dividedAtSections, withLook } from '../../src/core/segments';
import { canFlash, flashCounter } from '../../src/engine/flashes';
import { Simulation } from '../../src/engine/simulation';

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
