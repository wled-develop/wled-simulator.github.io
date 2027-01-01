import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const ID = '20270101120000abcDEF1234';
const API = 'https://wled-api.myhome-control.de/wled-simulator/share.php';
const STORE = `https://raw.githubusercontent.com/wled-development/wled-simulator-store/main/${ID}.json`;
const parts = (page: Page) => page.getByTestId('parts').getByRole('listitem');
const message = (page: Page) => page.getByTestId('project-message');
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Projekt per Link teilen' });
const openDialog = async (page: Page) => {
  await page.getByTestId('menu-project').locator('summary').click();
  await page.getByRole('button', { name: 'Link zum Teilen erstellen …' }).click();
};
/** server and store as one: what was sent comes back when the link is opened */
async function mockServer(page: Page, sent: string[], status = 200) {
  await page.route(API, async (route) => {
    sent.push(route.request().postData()!);
    await route.fulfill({ status, body: status === 200 ? ID : 'ERROR', headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.route(STORE, (route) =>
    sent.length
      ? route.fulfill({ body: sent.at(-1)!, headers: { 'Access-Control-Allow-Origin': '*' } })
      : route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } }),
  );
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?lang=de');
  await expect(page.getByRole('status').first()).toContainText('736');
});

test('shares a project by link; the photo only when ticked (SIM-61 to SIM-63)', async ({ page, context }) => {
  const sent: string[] = [];
  await mockServer(page, sent);
  const photo = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 400, height: 250 });
    c.getContext('2d')!.fillRect(0, 0, 400, 250);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await page.locator('.sim-file input').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
  await expect(page.getByAltText('Ihr Foto')).toBeVisible();

  await openDialog(page);
  await expect(dialog(page)).toContainText('öffentlich gespeichert');
  await expect(dialog(page).getByRole('checkbox')).not.toBeChecked();
  expect(sent).toHaveLength(0); // nothing leaves the browser before the confirmation
  const { violations } = await new AxeBuilder({ page }).include('.sim-dialog').analyze();
  expect(violations).toEqual([]);
  await dialog(page).getByRole('button', { name: 'Link erstellen' }).click();
  const link = dialog(page).getByLabel('Ihr Link zum Teilen');
  await expect(link).toHaveValue(new RegExp(`\\?link=${ID}$`));
  expect((JSON.parse(sent[0]!) as { photo: unknown }).photo).toBeNull();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await dialog(page).getByRole('button', { name: 'Kopieren' }).click();
  await expect(dialog(page)).toContainText('Link kopiert');
  // Del in the dialog must not remove parts
  await page.keyboard.press('Delete');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(parts(page)).toHaveCount(4);

  await openDialog(page);
  await dialog(page).getByRole('checkbox').check();
  await expect(dialog(page)).toContainText('für jeden sichtbar und lässt sich nicht zuverlässig wieder löschen');
  await dialog(page).getByRole('button', { name: 'Link erstellen' }).click();
  await expect(link).toBeVisible();
  expect((JSON.parse(sent[1]!) as { photo: string }).photo).toMatch(/^data:image\/jpeg/);
});

test('an opened link leaves the own project alone until something is changed (SIM-61)', async ({ page }) => {
  const sent: string[] = [];
  await mockServer(page, sent);
  await openDialog(page);
  await dialog(page).getByRole('button', { name: 'Link erstellen' }).click();
  await expect(dialog(page).getByLabel('Ihr Link zum Teilen')).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Schließen' }).click();
  // the own project is empty now, the shared one has four parts
  await page.getByTestId('menu-project').locator('summary').click();
  await page.getByRole('button', { name: 'Leer neu beginnen' }).click();
  await expect(parts(page)).toHaveCount(0);

  await page.goto(`/?lang=de&link=${ID}`);
  await expect(message(page)).toContainText('Geteiltes Projekt geöffnet');
  await expect(parts(page)).toHaveCount(4);
  await page.goto('/?lang=de');
  await expect(parts(page)).toHaveCount(0);

  await page.goto(`/?lang=de&link=${ID}`);
  await expect(parts(page)).toHaveCount(4);
  await parts(page).first().getByRole('button').first().click();
  await page.getByRole('button', { name: 'Auswahl löschen' }).click();
  await expect(parts(page)).toHaveCount(3);
  await expect(page).toHaveURL(/\?lang=de$/);
  await page.reload();
  await expect(parts(page)).toHaveCount(3);
});

test('once sent, the dialog stays until the link is there', async ({ page }) => {
  let answer = () => {};
  const waiting = new Promise<void>((done) => (answer = done));
  await page.route(API, async (route) => {
    await waiting;
    await route.fulfill({ body: ID, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await openDialog(page);
  await dialog(page).getByRole('button', { name: 'Link erstellen' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Abbrechen' })).toBeDisabled();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeVisible();
  answer();
  await expect(dialog(page).getByLabel('Ihr Link zum Teilen')).toBeVisible();
});

test('says why a link could not be created or opened', async ({ page }) => {
  await mockServer(page, [], 429);
  await openDialog(page);
  await dialog(page).getByRole('button', { name: 'Link erstellen' }).click();
  await expect(dialog(page)).toContainText('warten Sie eine Minute');
  await page.unrouteAll();
  await mockServer(page, []);
  await page.goto(`/?lang=de&link=${ID}`);
  await expect(message(page)).toContainText('kein lesbares Projekt');
  await expect(parts(page)).toHaveCount(4);
});
