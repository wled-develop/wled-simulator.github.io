import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

/** Pointer actions in units of the drawing area (1280 x 800) */
class Area {
  readonly page: Page;
  constructor(page: Page) {
    this.page = page;
  }
  get light(): Locator {
    return this.page.getByTestId('light');
  }
  get selection(): Locator {
    return this.page.getByTestId('selection');
  }
  part(name: string): Locator {
    return this.page.getByTestId('parts').getByRole('button', { name });
  }
  parts(): Locator {
    return this.page.getByTestId('parts').getByRole('listitem');
  }
  tool(name: string): Locator {
    return this.page.getByRole('group', { name: 'Zeichenwerkzeuge' }).getByRole('button', { name });
  }
  async at(x: number, y: number): Promise<[number, number]> {
    await this.light.scrollIntoViewIfNeeded(); // on phones the list is below the drawing area
    const b = (await this.light.boundingBox())!;
    return [b.x + (x * b.width) / 1280, b.y + (y * b.height) / 800];
  }
  async click(x: number, y: number, modifier?: 'Shift') {
    if (modifier) await this.page.keyboard.down(modifier);
    await this.page.mouse.click(...(await this.at(x, y)));
    if (modifier) await this.page.keyboard.up(modifier);
  }
  async drag(from: [number, number], to: [number, number]) {
    await this.page.mouse.move(...(await this.at(...from)));
    await this.page.mouse.down();
    await this.page.mouse.move(...(await this.at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2)));
    await this.page.mouse.move(...(await this.at(...to)));
    await this.page.mouse.up();
  }
  /** RGB on the canvas */
  color(x: number, y: number): Promise<number[]> {
    return this.light.evaluate(
      (c, [px, py]) => [...(c as HTMLCanvasElement).getContext('2d')!.getImageData(px!, py!, 1, 1).data].slice(0, 3),
      [Math.round(x), Math.round(y)],
    );
  }
}

let area: Area;
// paused from the start, so nothing depends on timing
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?lang=de');
  await expect(page.getByRole('status').first()).toContainText('736');
  area = new Area(page);
  await area.light.scrollIntoViewIfNeeded();
});

test('first click selects the strip, the second one a section; it moves and is deleted alone (SIM-12, SIM-15)', async ({ page }) => {
  await area.click(90, 300);
  await expect(area.selection).toHaveText('Deckenbogen');
  await area.click(90, 300);
  await expect(area.selection).toHaveText('Deckenbogen · 1. Linie');
  const cable = page.locator('.sim-cable');
  await expect(cable).toHaveCount(0);
  await area.drag([90, 300], [40, 380]);
  await expect(cable).toHaveCount(1);
  await page.keyboard.press('Delete');
  await area.part('Deckenbogen').click();
  await expect(page.getByRole('button', { name: /Abschnitt löschen/ })).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await area.part('Deckenbogen').click();
  await expect(page.getByRole('button', { name: /Abschnitt löschen/ })).toHaveCount(3);
  await expect(cable).toHaveCount(0);
  await page.getByRole('button', { name: 'Wiederholen' }).click();
  await expect(cable).toHaveCount(1);
});

test('several parts move and are deleted together (SIM-13)', async ({ page }) => {
  await area.drag([20, 560], [1250, 780]);
  await expect(area.selection).toHaveText('Sideboard');
  await area.click(600, 250, 'Shift');
  await expect(area.selection).toHaveText('2 ausgewählt');
  const numbers = () =>
    page.locator('.sim-number').evaluateAll((l) => l.map((t) => [Number(t.getAttribute('x')), Number(t.getAttribute('y'))]));
  const before = await numbers();
  await area.drag([600, 250], [640, 220]);
  const after = await numbers();
  const moved = after.map((p, i) => [Math.round(p[0]! - before[i]![0]!), Math.round(p[1]! - before[i]![1]!)]);
  expect(moved[0]).toEqual([0, 0]);
  expect(moved[2]).toEqual([0, 0]);
  expect(Math.abs(moved[1]![0]! - 40)).toBeLessThanOrEqual(2);
  expect(moved[3]).toEqual(moved[1]);
  await page.getByRole('button', { name: 'Auswahl löschen' }).click();
  await expect(area.parts()).toHaveCount(2);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(area.parts()).toHaveCount(4);
});

test('a line that begins at the end of a strip continues it, elsewhere it is a new strip (SIM-14)', async ({ page }) => {
  await area.tool('Linie').click();
  await page.mouse.move(...(await area.at(1095, 645)));
  await expect(page.locator('.sim-hot')).toHaveCount(1);
  await area.drag([1095, 645], [1200, 560]);
  await expect(area.parts()).toHaveCount(4);
  await expect(page.getByRole('button', { name: /Abschnitt löschen/ })).toHaveCount(3);
  await area.tool('Linie').click();
  await area.drag([640, 130], [900, 160]);
  await expect(area.parts()).toHaveCount(5);
  await expect(area.selection).toHaveText('Streifen 5');
});

test('rectangle: start point by click and drag, width and height separately (SIM-16, SIM-17)', async ({ page }) => {
  await area.click(600, 250);
  const start = page.getByLabel(/Startpunkt/);
  await expect(start).toHaveValue('0');
  await area.click(850, 500);
  await expect(start).toHaveValue('2');
  await area.drag([850, 500], [640, 506]);
  await expect(start).toHaveValue('2.5');
  await page.getByLabel(/Breite in m/).fill('2');
  await expect(page.getByTestId('sum')).toContainText('5,2 m, 312 LEDs');
  await expect(area.part('Fernseher')).toContainText('312 Pixel');
});

test('while paused the light follows the strip and dark strips stay visible (SIM-18)', async ({ page }) => {
  await area.part('Fernseher').click();
  const bright = (c: number[]) => Math.max(...c);
  // somewhere on the lower edge, over a few LEDs; on phones one screen pixel is more than 3 units
  // read at once: one call for each point takes longer than the time limit when the computer is busy
  const edge = (y: number) =>
    area.light.evaluate(
      (c, top) =>
        Math.max(
          ...(c as HTMLCanvasElement)
            .getContext('2d')!
            .getImageData(600, top, 12, 9)
            .data.filter((_, k) => k % 4 < 3),
        ),
      y - 4,
    );
  expect(await edge(500)).toBeGreaterThan(120);
  await area.drag([500, 500], [500, 560]);
  await expect.poll(() => edge(560)).toBeGreaterThan(120);
  await page.getByLabel('Lichtschein').fill('0');
  await page.getByRole('button', { name: '2 · Effekte' }).click();
  await area.part('Sideboard').click();
  await page.getByLabel('Effekt suchen').fill('solid');
  await page.getByRole('button', { name: 'Solid', exact: true }).click();
  await page.getByLabel('Farbe 1').fill('#000000');
  // all LEDs of the sideboard are off: its body is still lighter than the wall next to it
  const body = bright(await area.color(300, 654));
  expect(body).toBeGreaterThan(bright(await area.color(300, 670)) + 30);
});

test('effects: only fitting ones, defaults and controls from WLED (SIM-30, SIM-36)', async ({ page }) => {
  await page.getByRole('button', { name: '2 · Effekte' }).click();
  await area.part('Sideboard').click();
  const search = page.getByLabel('Effekt suchen');
  await search.fill('noise2d');
  await expect(page.getByText('Kein Effekt gefunden.')).toBeVisible();
  await search.fill('fire 2012');
  await page.getByRole('button', { name: 'Fire 2012' }).click();
  await expect(page.getByLabel('Cooling')).toBeVisible();
  await expect(page.getByLabel('Farbpalette')).toHaveValue('35');
  await area.part('Matrix').click();
  await search.fill('noise2d');
  await expect(page.getByRole('button', { name: /Noise2D/ })).toHaveAttribute('aria-pressed', 'true');
});

test('a strip is divided into segments with effects of their own (SIM-35)', async ({ page }) => {
  await page.getByRole('button', { name: '2 · Effekte' }).click();
  await area.part('Deckenbogen').click();
  await page.getByRole('button', { name: 'An den Abschnitten teilen' }).click();
  const segments = page.getByTestId('segments').getByRole('button');
  await expect(segments).toHaveCount(3);
  // a click in the picture chooses the segment
  await area.click(1190, 230);
  await expect(area.selection).toHaveText('Deckenbogen (3/3)');
  await page.getByLabel('Effekt suchen').fill('solid');
  await page.getByRole('button', { name: 'Solid', exact: true }).click();
  await expect(segments.nth(2)).toContainText('Solid');
  await expect(segments.nth(0)).not.toContainText('Solid');
  // the border is dragged along the strip, or typed
  await expect(page.getByLabel('Beginnt bei Pixel')).toHaveValue('125');
  await area.drag([1190, 190], [900, 85]);
  await expect(area.selection).toHaveText('Deckenbogen (3/3)');
  expect(Number(await page.getByLabel('Beginnt bei Pixel').inputValue())).toBeLessThan(110);
  await page.keyboard.press('Control+z');
  await expect(page.getByLabel('Beginnt bei Pixel')).toHaveValue('125');
  await page.getByLabel('Beginnt bei Pixel').fill('101');
  await expect(segments.nth(1)).toContainText('Pixel 25–100');
  await page.getByRole('button', { name: /In WLED übernehmen/ }).click();
  const preset = JSON.parse(await page.getByRole('textbox', { name: /Preset/ }).inputValue()) as { seg: { n?: string; stop: number }[] };
  expect(preset.seg.filter((s) => s.stop > 0).map((s) => s.n)).toEqual([
    'Matrix',
    'Fernseher',
    'Deckenbogen (1/3)',
    'Deckenbogen (2/3)',
    'Deckenbogen (3/3)',
    'Sideboard',
  ]);
  await page.getByRole('button', { name: '2 · Effekte' }).click();
  await area.part('Deckenbogen').click();
  await page.getByRole('button', { name: 'Segment entfernen' }).click();
  await expect(segments).toHaveCount(2);
});

test('an effect that flashes quickly is stopped with a warning until the visitor plays it (SIM-76)', async ({ page }) => {
  const warning = page.getByTestId('flash-warning');
  const stage = page.getByRole('region', { name: 'Zeichenfläche' });
  const play = stage.getByRole('button', { name: 'Abspielen' });
  const pause = stage.getByRole('button', { name: 'Pause' });
  await play.click();
  await page.getByRole('button', { name: '2 · Effekte' }).click();
  await area.part('Sideboard').click();
  await page.getByLabel('Effekt suchen').fill('strobe');
  await page.getByRole('button', { name: 'Strobe kann blitzen', exact: true }).click();
  await expect(page.getByLabel('Farbe 1')).toBeVisible();
  await expect(warning).toBeEmpty(); // one flash per second with the usual speed
  await expect(pause).toBeVisible();
  await page.getByRole('slider', { name: /Geschwindigkeit/ }).fill('255');
  await expect(warning).toContainText('Sideboard: Strobe');
  await expect(warning).toContainText('angehalten');
  // steady light while the slider is moved on
  const seen = new Set<string>();
  for (let v = 254; v > 244; v--) {
    await page.getByRole('slider', { name: /Geschwindigkeit/ }).fill(String(v));
    seen.add((await area.color(300, 650)).join());
  }
  expect([...seen]).toHaveLength(1);
  await play.click();
  await expect(pause).toBeVisible();
  await expect(warning).toContainText('Sideboard: Strobe');
  await expect(warning).not.toContainText('angehalten');
  // another effect asks again; without it the simulation goes on by itself
  const speed = page.getByRole('slider', { name: /Geschwindigkeit/ });
  await page.getByLabel('Effekt suchen').fill('blink');
  await page.getByRole('button', { name: 'Blink kann blitzen', exact: true }).click();
  await speed.fill('255');
  await expect(warning).toContainText('angehalten');
  await speed.fill('100');
  await expect(warning).toBeEmpty();
  await expect(pause).toBeVisible();
  await speed.fill('255');
  await expect(play).toBeVisible();
  await page.waitForTimeout(800); // until it is saved
  // the next visit does not begin with flashes
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(warning).toContainText('angehalten');
  await expect(play).toBeVisible();
});

test('export asks for what the simulator cannot know and shows the values for WLED (SIM-50, SIM-51)', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: /In WLED übernehmen/ }).click();
  await expect(page.getByText('Noch ohne GPIO: Matrix, Fernseher, Deckenbogen, Sideboard.')).toBeVisible();
  const pins = page.getByLabel('GPIO (Daten-Pin)');
  for (const [i, pin] of ['16', '17', '16', '4'].entries()) await pins.nth(i).fill(pin);
  await expect(page.getByText(/GPIO doppelt vergeben: Matrix, Deckenbogen/)).toBeVisible();
  await pins.nth(2).fill('18');
  await expect(page.getByText(/GPIO doppelt|Noch ohne GPIO/)).toHaveCount(0);
  await page.getByLabel('Erste LED').selectOption({ label: 'unten rechts' });
  await page.getByLabel('Verlegt').selectOption({ label: 'senkrecht (Spalte für Spalte)' });
  await expect(page.getByTestId('matrix-values')).toContainText('Bottom / Right');
  await expect(page.getByTestId('matrix-values')).toContainText('Vertical');
  await expect(page.getByTestId('output').nth(1)).toContainText(/Start256.*Length204.*Data GPIO17/);
  await page.getByRole('button', { name: 'Text kopieren' }).click();
  await expect(page.getByText('Kopiert.')).toBeVisible();
  const preset = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())) as { seg: { n?: string }[] };
  expect(preset.seg.slice(0, 4).map((s) => s.n)).toEqual(['Matrix', 'Fernseher', 'Deckenbogen', 'Sideboard']);
});

test('several panels and matrices, on several outputs (SIM-07)', async ({ page }) => {
  const status = page.getByRole('status').first();
  await area.part('Matrix').click();
  await page.getByLabel('Panels nebeneinander').fill('2');
  await expect(page.getByTestId('matrix-sum')).toContainText('2 Panels ergeben zusammen 32 × 16 = 512 Pixel');
  await expect(status).toContainText('992');
  await expect(page.getByTestId('panel-number')).toHaveText(['P0', 'P1']);
  // a corner of the drawing: first panel and first LED
  await area.click(1190, 480);
  await expect(page.getByLabel('Erstes Panel')).toHaveValue('2');
  await expect(page.getByLabel('Erste LED')).toHaveValue('2');

  await area.tool('Matrix').click();
  await area.drag([60, 560], [160, 660]);
  await expect(area.selection).toHaveText('Matrix 5');
  await page.getByLabel('Höhe (Pixel)').fill('8');
  await page.getByLabel('Breite (Pixel)').fill('8');
  await expect(status).toContainText(/1\.056/);
  await expect.poll(async () => Math.max(...(await area.color(66, 566)))).toBeGreaterThan(0);

  await page.getByRole('button', { name: /In WLED übernehmen/ }).click();
  await page.getByLabel('Ausgänge für diese Matrix').first().fill('2');
  await page.getByLabel('Ausgang 2: GPIO (Daten-Pin)').fill('5');
  await expect(page.getByTestId('output').nth(1)).toContainText(/Matrix \(2\/2\).*Start256.*Length256.*Data GPIO5/);
  await expect(page.getByTestId('output-line')).toHaveCount(3);
  await expect(page.getByTestId('gap')).toContainText('40 × 16');
  await expect(page.getByTestId('start-limit')).toHaveCount(0);
  await expect(page.getByTestId('output').nth(3)).toContainText(/Fernseher.*Start640/);
  await expect(page.getByTestId('panel-total')).toContainText('3');
  await expect(page.getByTestId('matrix-values').first()).toContainText(/Panel 0: Offset X \/ Y16 \/ 0.*Panel 1: Offset X \/ Y0 \/ 0/);
  await expect(page.getByTestId('matrix-values').nth(1)).toContainText('Panel 2: Offset X / Y32 / 0');
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('photo slider: middle is the unchanged photo, left pale, right dark (SIM-33)', async ({ page }) => {
  const slider = page.getByLabel(/Foto: links blass/);
  const corner = () => area.light.evaluate((c) => [...(c as HTMLCanvasElement).getContext('2d')!.getImageData(5, 795, 1, 1).data]);
  await slider.fill('4');
  await expect(slider).toHaveValue('0');
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('-1');
  await slider.fill('4');
  await expect.poll(async () => (await corner())[3]).toBeLessThan(3);
  await slider.fill('-80');
  await expect.poll(async () => (await corner())[0]).toBeGreaterThan(240);
  await slider.fill('80');
  await expect.poll(async () => (await corner())[0]).toBeLessThan(20);
});

test('a second finger does not disturb a drag (SIM-72)', async ({ page }) => {
  const x = () => page.locator('.sim-number').nth(1).getAttribute('x');
  const before = Number(await x());
  await page.mouse.move(...(await area.at(600, 250)));
  await page.mouse.down();
  await page.mouse.move(...(await area.at(660, 250)));
  const svg = page.locator('.sim-stage svg');
  await svg.dispatchEvent('pointermove', { pointerId: 99, clientX: 5, clientY: 5 });
  await svg.dispatchEvent('pointerup', { pointerId: 99, clientX: 5, clientY: 5 });
  await page.mouse.move(...(await area.at(680, 250)));
  await page.mouse.up();
  expect(Math.abs(Number(await x()) - before - 80)).toBeLessThan(5);
});

test('typing in a field never deletes parts (SIM-12)', async ({ page }) => {
  await area.part('Sideboard').click();
  await page.getByLabel('Name', { exact: true }).fill('ab');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await expect(area.parts()).toHaveCount(4);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('a');
});

for (const lang of ['de', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`steps 2 and 3, ${lang} ${theme}: accessible, no horizontal scrolling`, async ({ page }) => {
      test.setTimeout(60_000); // three axe scans, 18-28 s with all tests running
      await page.addInitScript((t) => localStorage.setItem('wled-theme', t), theme);
      await page.goto(`/?lang=${lang}`);
      await expect(page.getByRole('status').first()).toContainText('736');
      await page.getByTestId('parts').getByRole('button').first().click();
      for (const step of [0, 1, 2]) {
        await page.locator('.sim-steps button').nth(step).click();
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(
          0,
        );
      }
    });
  }
}

test('strings, single LEDs and sealed blocks look different, dark ones stay visible, and a click on an LED selects', async ({ page }) => {
  const strip = (type: string, y: number, perM: number, group: number, color: string) => ({
    ...{ kind: 'strip', name: type, type, effect: 0, settings: {}, reverse: false, colors: [color, '#000000', '#000000'] },
    ...{ gpio: null, clockGpio: null, colorOrder: 'GRB', group, perM, segments: [] },
    sections: [{ shape: 'line', points: [[100, y], [500, y]], length: 2, reversed: false, start: 0, width: 1, height: 1 }], // prettier-ignore
  });
  const all = (color: string) => [
    strip('string-ws2811-12v', 300, 10, 1, color),
    strip('apa106-5v', 400, 10, 1, color),
    strip('pixel-ws2818-12v', 500, 30, 3, color),
  ];
  const open = async (color: string) => {
    const project = { app: 'wled-simulator', format: 3, items: all(color), brightness: 255, photoLevel: 100, glow: 0, photo: null };
    const file = { name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) };
    await page.getByTestId('project-file').setInputFiles(file);
    await expect(area.part('pixel-ws2818-12v')).toBeVisible();
  };
  // second LED: below the cable, on the cable, and the upper LED in the block
  const places = [
    [130, 315 + 4],
    [130, 400 + 4],
    [130, 500 - 3],
  ] as const;
  await open('#ff0000');
  for (const [x, y] of places)
    await expect.poll(async () => (await area.color(x, y))[0]! - (await area.color(x, y))[1]!).toBeGreaterThan(200);
  // nothing but the string leaves its line
  expect((await area.color(130, 419))[0]).toBeLessThan(60);
  await open('#000000');
  for (const [x, y] of places) await expect.poll(async () => Math.min(...(await area.color(x, y)))).toBeGreaterThan(100);
  await area.click(130, 320);
  await expect(area.selection).toContainText('string-ws2811-12v');
});
