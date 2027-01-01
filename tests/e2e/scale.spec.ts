import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Drag in units of the drawing area (1280 x 800) */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const light = page.getByTestId('light');
  await light.scrollIntoViewIfNeeded();
  const b = (await light.boundingBox())!;
  const at = ([x, y]: [number, number]) => [b.x + (x * b.width) / 1280, b.y + (y * b.height) / 800] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]));
  await page.mouse.move(...at(to));
  await page.mouse.up();
}
async function serious(page: Page) {
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  return axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id);
}
const tool = (page: Page, name: string) => page.getByRole('group', { name: 'Zeichenwerkzeuge' }).getByRole('button', { name, exact: true });
const length = async (page: Page) => Number(await page.getByLabel(/Länge in m/).inputValue());

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?lang=de');
  await expect(page.getByRole('status').first()).toContainText('736');
});

test('a known distance in the photo gives new strips their length (SIM-06)', async ({ page }) => {
  await tool(page, 'Maßstab').click();
  await drag(page, [300, 200], [700, 200]);
  const known = page.getByLabel('Wirkliche Länge der Strecke in m');
  await expect(known).toBeFocused();
  await page.keyboard.type('2');
  await expect(page.locator('.sim-stage')).toContainText('2 m');
  expect(await serious(page)).toEqual([]);
  await page.getByRole('button', { name: 'Fertig' }).click();

  await tool(page, 'Linie').click();
  await drag(page, [640, 130], [1040, 130]);
  await expect(page.getByTestId('measured')).toBeVisible();
  expect(Math.abs((await length(page)) - 2)).toBeLessThan(0.05);
  // the length follows the drawing ...
  await drag(page, [1040, 130], [840, 130]);
  expect(Math.abs((await length(page)) - 1)).toBeLessThan(0.05);
  // ... until the visitor types one
  await page.getByLabel(/Länge in m/).fill('5');
  await expect(page.getByTestId('measured')).toHaveCount(0);
  await drag(page, [840, 130], [900, 130]);
  expect(await length(page)).toBe(5);
  await page.getByRole('button', { name: 'Länge aus dem Foto messen' }).click();
  expect(Math.abs((await length(page)) - 1.3)).toBeLessThan(0.05);
});

test('one end of the distance can be moved; existing strips are measured on request; it is saved (SIM-06, SIM-60)', async ({ page }) => {
  const sum = page.getByTestId('sum');
  await tool(page, 'Maßstab').click();
  await drag(page, [300, 200], [700, 200]);
  await page.keyboard.type('4');
  await drag(page, [700, 200], [500, 200]);
  // a new line asks for its length again
  const known = page.getByLabel('Wirkliche Länge der Strecke in m');
  await known.blur();
  await drag(page, [300, 420], [500, 420]);
  await expect(known).toBeFocused();
  await page.keyboard.type('4');
  await expect(known).toHaveValue('4');
  await page.getByRole('button', { name: /Alle Streifen so messen/ }).click();
  await page.getByRole('button', { name: 'Fertig' }).click();
  await page.getByTestId('parts').getByRole('button', { name: 'Fernseher' }).click();
  const measured = await sum.textContent();
  expect(measured).not.toContain('3,4 m');
  await page.waitForFunction(() => /"scale":\{.*"length":4/.test(localStorage.getItem('wled-simulator-project') ?? ''));
  await page.reload();
  await page.getByTestId('parts').getByRole('button', { name: 'Fernseher' }).click();
  await expect(sum).toHaveText(measured!);
  await expect(page.getByTestId('measured')).toBeVisible();
});

test('LED type: list with drawings, search and keyboard (SIM-20)', async ({ page }) => {
  await page.getByTestId('parts').getByRole('button', { name: 'Sideboard' }).click();
  const picker = page.getByRole('button', { name: /LED-Typ/ });
  await expect(picker.locator('svg')).toBeVisible();
  await picker.click();
  const list = page.getByRole('listbox', { name: 'LED-Typ' });
  await expect(list.getByRole('option').first().locator('svg')).toBeVisible();
  await expect(list.getByRole('option', { selected: true })).toHaveCount(1);
  const box = (await list.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(await serious(page)).toEqual([]);
  await page.keyboard.type('ws2811 24');
  await expect(list.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(list).toHaveCount(0);
  await expect(picker).toBeFocused();
  await expect(picker).toContainText('WS2811 · 24 V');
  await expect(page.getByTestId('sum')).toContainText('Je 6 LEDs leuchten gemeinsam');
  // the same type again keeps the visitor's own values
  await page.getByLabel('LEDs pro Meter').fill('84');
  await picker.click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('LEDs pro Meter')).toHaveValue('84');
  // leaving with Tab closes the list
  await picker.click();
  await page.keyboard.press('Tab');
  await expect(list).toHaveCount(0);
  await picker.click();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(picker).toContainText('WS2811 · 24 V');
});

test('pixel chain: blocks per metre are entered, each one is a pixel', async ({ page }) => {
  await page.getByTestId('menu-project').locator('summary').click();
  await page.getByRole('button', { name: 'Leer neu beginnen' }).click();
  await tool(page, 'Linie').click();
  await drag(page, [200, 300], [700, 300]);
  await page.getByRole('button', { name: /LED-Typ/ }).click();
  await page.getByRole('option', { name: /Pixel-Kette/ }).click();
  await expect(page.getByLabel('LEDs pro Meter')).toHaveCount(0);
  await expect(page.getByLabel('Blöcke pro Meter')).toHaveValue('10');
  await page.getByLabel('Blöcke pro Meter').fill('5');
  await page.getByLabel(/Länge in m/).fill('1');
  await expect(page.getByTestId('sum')).toContainText('1 m, 15 LEDs. WLED steuert 5 Pixel');
  await expect(page.getByTestId('sum')).toContainText('5 Pixel pro Meter');
  // the LED type decides on the LEDs per pixel (SIM-24)
  await expect(page.getByLabel(/LEDs je Pixel/)).toHaveCount(0);
  const picker = page.getByRole('button', { name: /LED-Typ/ });
  await picker.click();
  await page.getByRole('option', { name: /Lichterkette.*12 V/ }).click();
  await expect(page.getByTestId('sum')).toContainText('10 LEDs. WLED steuert 10 Pixel');
  await picker.click();
  await page.keyboard.type('ws2811 24');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('sum')).toContainText('Je 6 LEDs leuchten gemeinsam');
});
