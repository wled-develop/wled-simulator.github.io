import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const pixels = (page: Page) => page.getByRole('status').first();
const parts = (page: Page) => page.getByTestId('parts').getByRole('listitem');
const message = (page: Page) => page.getByTestId('project-message');
async function choose(page: Page, entry: string) {
  await page.locator('.sim-menu summary').click();
  await page.getByRole('button', { name: entry, exact: true }).click();
}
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
    const [file] = await Promise.all([page.waitForEvent('download'), choose(page, 'Ansicht als Bild speichern')]);
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    const png = readFileSync(await file.path()).toString('base64');
    const result = await page.evaluate(async (data) => {
      const img = Object.assign(new Image(), { src: `data:image/png;base64,${data}` });
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      const to = c.getContext('2d')!;
      to.drawImage(img, 0, 0);
      return { size: [img.width, img.height], corner: [...to.getImageData(5, 5, 1, 1).data] };
    }, png);
    expect(result.size).toEqual([1280, 800]);
    expect(result.corner[3]).toBe(255); // the photo fills the whole picture
    if (own) expect(result.corner[0]! - result.corner[1]!).toBeGreaterThan(100);
  }
});

test('the open menu is accessible, fits on the screen and closes with Esc', async ({ page }) => {
  const summary = page.locator('.sim-menu summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  const list = page.locator('.sim-menu ul');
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
