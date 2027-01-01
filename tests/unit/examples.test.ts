// @vitest-environment node
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { calculatorDensity, calculatorUrl } from '../../src/core/calculator';
import { exampleItems, SCENES } from '../../src/core/examples';
import { AREA, LED_TYPES, ledCount, ledType, newMatrix, newStrip, newSection, type Strip } from '../../src/core/model';
import { PRODUCTS, productHints } from '../../src/core/products';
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
    expect(url(matrix)).toBe('https://wled-calculator.github.io/?led=ws2812b-5v&n=256&lang=en');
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

  it('only knows existing LED types and links to the shop', () => {
    for (const p of PRODUCTS.products) {
      expect(p.url).toMatch(/^https:\/\/shop\.myhome-control\.de\//);
      for (const id of p.when.typesAll ?? []) expect(LED_TYPES.map((t) => t.id)).toContain(id);
    }
  });
  it('fits the drawing', () => {
    const plain = strip('ws2812b-5v', 60);
    expect(ids([])).toEqual([]);
    expect(ids([plain])).toEqual(['controller-v43', 'controller-mini']);
    expect(ids([plain, strip('tm1814-rgbw-12v', 60)])).toEqual(['controller-mini']);
    expect(ids(Array.from({ length: 5 }, () => plain))).toEqual(['controller-v43']);
    // a clock line needs an output of its own
    expect(ids(Array.from({ length: 3 }, () => strip('apa102-5v', 60)))).toEqual(['controller-v43']);
    expect(ids([plain], [{ ...PRODUCTS.products[0]!, enabled: false }])).toEqual([]);
  });
});
