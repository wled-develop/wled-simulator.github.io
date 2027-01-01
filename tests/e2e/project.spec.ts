import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const pixels = (page: Page) => page.getByRole('status').first();
const parts = (page: Page) => page.getByTestId('parts').getByRole('listitem');
const message = (page: Page) => page.getByTestId('project-message');
async function choose(page: Page, entry: string, menu = 'project') {
  await page.getByTestId(`menu-${menu}`).locator('summary').click();
  await page.getByRole('button', { name: entry, exact: true }).click();
}
/** the light at the upper edge of the TV strip */
const lightAt = (page: Page) =>
  page.getByTestId('light').evaluate((c) => [...(c as HTMLCanvasElement).getContext('2d')!.getImageData(640, 250, 1, 1).data]);
/** a real photo made in the browser: 2000 x 1000, plain red */
async function addPhoto(page: Page) {
  const data = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 2000, height: 1000 });
    const to = c.getContext('2d')!;
    to.fillStyle = '#ff0000';
    to.fillRect(0, 0, 2000, 1000);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await page.locator('.sim-file input').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
  await expect(page.getByAltText('Ihr Foto')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?lang=de');
  await expect(pixels(page)).toContainText('736');
});

test('the project is still there after a reload (SIM-60)', async ({ page }) => {
  await addPhoto(page);
  await choose(page, 'Leer neu beginnen');
  await expect(parts(page)).toHaveCount(0);
  await expect(page.getByAltText('Ihr Foto')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig', exact: true }).click();
  await expect(parts(page)).toHaveCount(4);
  await page.reload();
  await expect(pixels(page)).toContainText('736');
  await expect(page.getByAltText('Ihr Foto')).toBeVisible();
  await choose(page, 'Eigenes Foto entfernen');
  await page.reload();
  await expect(page.getByAltText('Beispielraum mit Fernseher und Sideboard')).toBeVisible();
});

test('saves a project file and opens it again, with the photo made smaller (SIM-60, SIM-63)', async ({ page }) => {
  await addPhoto(page);
  const [file] = await Promise.all([page.waitForEvent('download'), choose(page, 'Als Datei speichern')]);
  expect(file.suggestedFilename()).toMatch(/^wled-simulator-\d{4}-\d\d-\d\d\.json$/);
  const path = await file.path();
  const photo = (JSON.parse(readFileSync(path, 'utf8')) as { photo: string }).photo;
  const width = await page.evaluate(async (src) => {
    const img = Object.assign(new Image(), { src });
    await img.decode();
    return img.naturalWidth;
  }, photo);
  expect(width).toBe(1600);
  expect(photo).toMatch(/^data:image\/jpeg/);
  await choose(page, 'Leer neu beginnen');
  await page.getByTestId('project-file').setInputFiles(path);
  await expect(message(page)).toContainText('Projekt geöffnet');
  await expect(parts(page)).toHaveCount(4);
  await expect(page.getByAltText('Ihr Foto')).toBeVisible();
});

test('a wrong file changes nothing and says why', async ({ page }) => {
  await page
    .getByTestId('project-file')
    .setInputFiles({ name: 'cfg.json', mimeType: 'application/json', buffer: Buffer.from('{"nw":{}}') });
  await expect(message(page)).toContainText('kein lesbares Projekt');
  await expect(parts(page)).toHaveCount(4);
});

test('saves the view with photo and light as a picture (SIM-64)', async ({ page }) => {
  for (const own of [false, true]) {
    if (own) await addPhoto(page);
    // until all effects have been looked at for flashes the page shows another still picture
    await expect(async () => {
      const before = await lightAt(page);
      expect(before[3]).toBeGreaterThan(200);
      await page.waitForTimeout(400);
      expect(await lightAt(page)).toEqual(before);
    }).toPass();
    const [file] = await Promise.all([page.waitForEvent('download'), choose(page, 'Ansicht als Bild speichern')]);
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    const png = readFileSync(await file.path()).toString('base64');
    const result = await page.evaluate(async (data) => {
      const img = Object.assign(new Image(), { src: `data:image/png;base64,${data}` });
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      const to = c.getContext('2d')!;
      to.drawImage(img, 0, 0);
      return {
        size: [img.width, img.height],
        corner: [...to.getImageData(5, 5, 1, 1).data],
        tv: [...to.getImageData(640, 250, 1, 1).data],
      };
    }, png);
    // the light is part of the picture: same colour as on the page, at the TV strip
    const light = await lightAt(page);
    expect(light[3]).toBeGreaterThan(200);
    for (const i of [0, 1, 2]) expect(Math.abs(result.tv[i]! - light[i]!)).toBeLessThan(60);
    expect(result.size).toEqual([1280, 800]);
    expect(result.corner[3]).toBe(255); // the photo fills the whole picture
    if (own) expect(result.corner[0]! - result.corner[1]!).toBeGreaterThan(100);
  }
});

for (const name of ['examples', 'project']) {
  test(`the open menu "${name}" is accessible, fits on the screen and closes with Esc`, async ({ page }) => {
    const menu = page.getByTestId(`menu-${name}`);
    const summary = menu.locator('summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    const list = menu.locator('ul');
    await expect(list).toBeVisible();
    const box = (await list.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(summary).toBeFocused();
  });
}

test('examples bring their own picture, which survives a reload and "undo" (SIM-71)', async ({ page }) => {
  await choose(page, 'Treppe', 'examples');
  const stairs = page.getByAltText('Treppe mit acht Stufen');
  await expect(stairs).toBeVisible();
  await expect(parts(page)).toHaveCount(1);
  await expect(pixels(page)).toContainText('144');
  await page.waitForFunction(() => localStorage.getItem('wled-simulator-project')?.includes('"scene":"stairs"'));
  await page.reload();
  await expect(stairs).toBeVisible();
  await choose(page, 'Dachkante und Haustür', 'examples');
  await expect(parts(page)).toHaveCount(3);
  await page.getByRole('button', { name: 'Rückgängig', exact: true }).click();
  await expect(stairs).toBeVisible();
});

test('hands LED type and number over to the Calculator and names matching controllers (SIM-74, SIM-75)', async ({ page }) => {
  await choose(page, 'Treppe', 'examples');
  await parts(page).first().getByRole('button').click();
  const target = 'https://wled-calculator.github.io/?led=cob-rgb-24v&n=1728&d=240&lang=de';
  await expect(page.getByTestId('calculator')).toHaveAttribute('href', target);
  await page.getByRole('button', { name: /In WLED übernehmen/ }).click();
  await expect(page.getByTestId('calculator')).toHaveAttribute('href', target);
  await expect(page.getByTestId('products').getByRole('link')).toHaveCount(2);
  // far more than the 13 A of the V43; the mini does not power the LEDs
  await choose(page, 'Matrix aus 4 Panels', 'examples');
  await page.getByRole('button', { name: /In WLED übernehmen/ }).click();
  await expect(page.getByTestId('calculator')).toHaveAttribute('href', /n=1024&d=30/);
  await expect(page.getByText('setzt dabei 30 LEDs/m an')).toBeVisible();
  await expect(page.getByTestId('products').getByRole('link')).toHaveText(/mini/);
});

test('a file with too many segments does not lock the page, not even after a reload', async ({ page }) => {
  const [file] = await Promise.all([page.waitForEvent('download'), choose(page, 'Als Datei speichern')]);
  const project = JSON.parse(readFileSync(await file.path(), 'utf8')) as { items: object[] };
  // each one different and with an effect that has to be looked at for flashes
  const look = (sx: number) => ({ effect: 101, settings: { sx: sx % 256, ix: sx >> 8 } });
  project.items = Array.from({ length: 300 }, (_, k) => ({ ...project.items[1]!, ...look(k) }));
  await page
    .getByTestId('project-file')
    .setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await expect(page.getByText('höchstens 32 Segmente')).toBeVisible();
  await page.waitForFunction(() => localStorage.getItem('wled-simulator-project') !== null);
  await page.reload();
  await expect(parts(page)).toHaveCount(300);
  await choose(page, 'Wohnzimmer mit TV-Wand', 'examples');
  await expect(pixels(page)).toContainText('736');
});

test('takes over the LED outputs from a WLED configuration (SIM-52, SIM-54)', async ({ page }) => {
  const bus = { rev: false, skip: 0, order: 1, type: 22 };
  const config = {
    nw: { ins: [{ ssid: 'my-wifi' }] },
    hw: {
      led: {
        ins: [
          { ...bus, start: 0, len: 256, pin: [2] },
          { ...bus, start: 256, len: 144, pin: [4], rev: true },
        ],
        matrix: { mpc: 1, panels: [{ b: false, r: false, v: false, s: true, x: 0, y: 0, h: 16, w: 16 }] },
      },
    },
  };
  await page
    .getByTestId('project-file')
    .setInputFiles({ name: 'cfg.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(config)) });
  await expect(message(page)).toContainText('LED-Ausgänge aus WLED übernommen');
  await expect(message(page).getByRole('listitem')).toHaveText(/Reversed/);
  await expect(parts(page)).toHaveCount(2);
  await expect(pixels(page)).toContainText('400');
  await page.waitForFunction(() => localStorage.getItem('wled-simulator-project')?.includes('"gpio":4'));
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('my-wifi');
  // the deviations are still known where the values for the device are shown (SIM-53)
  await page.reload();
  const warning = page.getByTestId('import-warning');
  await page.getByRole('button', { name: /In WLED übernehmen/ }).click();
  await expect(warning).toContainText('Reversed');
  await choose(page, 'Wohnzimmer mit TV-Wand', 'examples');
  await page.getByRole('button', { name: /In WLED übernehmen/ }).click();
  await expect(warning).toHaveCount(0);
  await page.getByRole('button', { name: /Zeichnen/ }).click();
  await page.getByRole('button', { name: 'Rückgängig', exact: true }).click();
  await expect(parts(page)).toHaveCount(2);
});

test('an imported strip keeps its pixels when type or density are corrected (TODO 162)', async ({ page }) => {
  const config = { hw: { led: { ins: [{ start: 0, len: 300, pin: [16], order: 0, type: 22 }] } } };
  await page
    .getByTestId('project-file')
    .setInputFiles({ name: 'cfg.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(config)) });
  await parts(page).getByRole('button').first().click();
  const sum = page.getByTestId('sum');
  await expect(sum).toContainText('Zusammen 5 m, 300 LEDs. WLED steuert 300 Pixel');
  await page.getByLabel('LEDs pro Meter').fill('30');
  await expect(sum).toContainText('Zusammen 10 m, 300 LEDs. WLED steuert 300 Pixel');
});
