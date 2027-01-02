/* global process */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './dashboard-shots.mjs';

const [base, outDir, factsFile, tag, group] = process.argv.slice(2);
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };

export const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
export const t = poCatalogue(lang, ['inventory', 'returns', 'carriers', 'order-ops']);

export const shotsNamed =
  (prefix) =>
  (page, screen, options = {}) =>
    shoot(page, `${prefix}-${screen}-${tag}`, lang, { outDir, idle: false, ...options });

export const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
export const button = (scope, id) => visible(scope.getByRole('button', { name: t(id), exact: true }));
export const beginning = (id) => t(id).split('{')[0].trim();
export const dialogOf = (page) => byTestId(page, 'inventory-dialog');

export async function openMovements(page, search) {
  await open(page, `/inventory/movements${search}`);
  await visible(byTestId(page, 'inventory-movement')).waitFor();
}

export const openMenuOf = (row) => row.getByRole('button', { name: beginning('inventory.more-of') }).click();

const isDataRead = (route) => route.request().resourceType() !== 'document';

export async function whileLoading(page, { api, path }, shot) {
  await page.route(api, (route) => (isDataRead(route) ? undefined : route.fallback()));
  await open(page, path);
  await visible(page.getByRole('status').filter({ hasText: t('inventory.loading') })).waitFor();
  await shot();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
}

export async function afterFailedLoad(page, { api, path }, shot) {
  await page.route(api, (route) => (isDataRead(route) ? route.fulfill({ status: 500, json: {} }) : route.fallback()));
  await open(page, path);
  await button(page, 'inventory.retry').waitFor();
  await shot();
  await page.unrouteAll({ behavior: 'wait' });
}

export async function openForbidden(page, path) {
  await open(page, path);
  await byTestId(page, 'shell-forbidden').locator('*').first().waitFor();
}

export async function runGroup(groups) {
  const [email, channelToken, steps] = groups[group];
  const browser = await chromium.launch();
  try {
    const { page, context } = await signedIn(browser, { base, lang, vp, email, channelToken });
    if (vp === 'mobile') await page.setViewportSize(PHONE);
    for (const step of steps) {
      await step(page).catch((error) => {
        finding(`${tag} ${step.name}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
        process.exitCode = 1;
      });
    }
    await context.close();
  } finally {
    await browser.close();
  }
}
