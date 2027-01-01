// @vitest-environment node
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { calculatorDensity, calculatorUrl } from '../../src/core/calculator';
import { exampleItems, SCENES } from '../../src/core/examples';
import { AREA, LED_TYPES, ledCount, ledType, newMatrix, newStrip, newSection, type Strip } from '../../src/core/model';
import { maxCurrent, PRODUCTS, productHints } from '../../src/core/products';
import { exceeded, openPoints } from '../../src/core/wled';
import { Simulation } from '../../src/engine/simulation';
import de from '../../src/app/locales/de.json';

const items = (scene: (typeof SCENES)[number]) => exampleItems(scene, (k) => k);
const strip = (type: string, perM: number, length = 2): Strip => ({
  ...newStrip(1, 's', [
    newSection(
      'line',
      [
        [0, 0],
        [9, 0],
      ],
      length,
    ),
  ]),
  type,
  perM,
  group: ledType(type).group,
});
const matrix = newMatrix(1, 'm', [
  [0, 0],
  [9, 9],
]);

describe.each(SCENES)('example %s (SIM-71)', (scene) => {
  it('fits on the drawing area and on one WLED device', () => {
    const all = items(scene);
    expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
    for (const i of all) {
      expect(i.settings).not.toHaveProperty('sx'); // otherwise the page takes the settings as complete and shows 0 for the others
      expect(Object.keys(de.example.part)).toContain(i.name);
      const { perM, group } = ledType(i.type);
      if (i.kind === 'strip') {
        expect(perM).toContain(i.perM);
        expect(i.group).toBe(group);
      }
      for (const [x, y] of i.kind === 'strip' ? i.sections.flatMap((s) => s.points) : i.points) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(AREA.width);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(AREA.height);
      }
    }
    expect(exceeded(all)).toBeNull();
    expect(openPoints(all).tooLong).toEqual([]);
  });

  it('lights up and never flashes quickly (SIM-76)', async () => {
    const s = await Simulation.load();
    const all = items(scene);
    expect(s.sync({ items: all, brightness: 200 }, true)).toBe(true);
    expect(s.pixels().some((p) => p !== 0)).toBe(true);
    for (let look = s.unchecked(all); look; look = s.unchecked(all)) look();
    expect(s.flashing(all)).toEqual([]);
  });
});

describe('Calculator link (SIM-74)', () => {
  const url = (i: Parameters<typeof calculatorUrl>[1]) => calculatorUrl('https://wled-calculator.github.io/', i, 'en');

  it('contains type, number of LEDs, density and language', () => {
    expect(url(strip('ws2815-12v', 60))).toBe('https://wled-calculator.github.io/?led=ws2815-12v&n=120&d=60&lang=en');
    expect(url(matrix)).toBe('https://wled-calculator.github.io/?led=ws2812b-5v&n=256&d=30&lang=en');
    // all LEDs, not only the pixels
    expect(url({ ...matrix, type: 'ws2811-24v' })).toContain('led=ws2811-24v&n=1536&');
  });
  it('takes the next smaller density if the Calculator does not know the own one', () => {
    expect(calculatorDensity(strip('ws2815-12v', 100))).toBe(96);
    expect(calculatorDensity(strip('ws2815-12v', 10))).toBe(30);
    expect(calculatorDensity(strip('apa106-5v', 10))).toBeNull();
  });

  // like sync-leds --check: only where the neighbouring repo is there, not in the CI
  const state = join(process.cwd(), '../wled-calculator.github.io/src/app/state.ts');
  it.skipIf(!existsSync(state))('is understood by the Calculator for every LED type', async () => {
    const calc = (await import(/* @vite-ignore */ pathToFileURL(state).href)) as {
      defaultState: (s: 'eu') => object;
      queryToState: (q: string, base: object) => { led: string; mode: string; count: number; ledsPerM: number | null };
    };
    for (const t of LED_TYPES) {
      const i = strip(t.id, t.perM.at(-1) ?? 20, 3.3);
      const read = calc.queryToState(new URL(url(i)).search, calc.defaultState('eu'));
      expect(read).toMatchObject({ led: t.id, mode: 'count', count: ledCount(i), ledsPerM: t.perM.at(-1) ?? null });
    }
  });
});

describe('product hints (SIM-75)', () => {
  const ids = (...a: Parameters<typeof productHints>) => productHints(...a).map((p) => p.id);
  const plain = strip('ws2812b-5v', 60);
  const both = ['controller-v43', 'controller-mini'];

  it('only knows existing LED types and conditions, and links to the shop', () => {
    for (const id of PRODUCTS.types) expect(LED_TYPES.map((t) => t.id)).toContain(id);
    for (const p of PRODUCTS.products) {
      expect(p.url).toMatch(/^https:\/\/shop\.myhome-control\.de\//);
      expect(Object.keys(p.when).sort()).toEqual(['currentMax', 'oneVoltage', 'outputsMax']);
    }
  });
  it('needs LED types named by the shop, one voltage and few enough outputs', () => {
    expect(ids([])).toEqual([]);
    expect(ids([plain])).toEqual(both);
    expect(ids([plain, strip('tm1814-rgbw-12v', 60)])).toEqual([]);
    // only the mini takes parts with different voltages: it does not power the LEDs
    expect(ids([plain, strip('ws2815-12v', 60)])).toEqual(['controller-mini']);
    expect(ids(Array.from({ length: 4 }, () => strip('ws2812b-5v', 60, 0.5)))).toEqual(both);
    expect(ids(Array.from({ length: 5 }, () => strip('ws2812b-5v', 60, 0.5)))).toEqual([]);
    // a clock line needs an output of its own
    const clocked = strip('apa102-5v', 60, 0.5);
    expect(ids([clocked, clocked])).toEqual(both);
    expect(ids([clocked, clocked, clocked])).toEqual([]);
    expect(ids([plain], [{ ...PRODUCTS.products[0]!, enabled: false }])).toEqual([]);
  });
  it('offers no controller with a power path above 13 A, like the Calculator', () => {
    expect(maxCurrent([plain])).toBeCloseTo((30.8 / 150 / 5) * 120, 5);
    expect(ids([strip('ws2812b-5v', 60, 5.2)])).toEqual(both); // 12.8 A
    expect(ids([strip('ws2812b-5v', 60, 5.4)])).toEqual(['controller-mini']); // 13.3 A
    expect(ids(items('panels'))).toEqual(['controller-mini']); // 42 A
    const small = { ...matrix, type: 'ws2811-24v' };
    expect(maxCurrent([small])).toBeCloseTo((6 * ((ledType('ws2811-24v').maxPower150 / 150) * 256)) / 24, 5);
    expect(ids([small])).toEqual(['controller-mini']); // 1536 LEDs, 13.9 A
  });
});
