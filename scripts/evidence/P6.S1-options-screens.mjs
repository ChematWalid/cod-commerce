/* global process */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };
const t = poCatalogue(lang, ['inventory', 'catalog']);

const snap = (page, screen, options = {}) =>
  shoot(page, `options-${screen}-${tag}`, lang, { outDir, idle: false, ...options });
const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const beginning = (id) => t(id).split('{')[0].trim();
const ending = (id) => t(id).split('}').at(-1).trim();
const rowOf = (page, name) => visible(byTestId(page, 'inventory-variant').filter({ hasText: name }));
const dialogOf = (page) => byTestId(page, 'inventory-dialog');

async function openEditor(page, productId) {
  await open(page, `/stores/active/products/${productId}`);
  await byTestId(page, 'catalog-option-name').waitFor();
}

async function save(page) {
  await byTestId(page, 'catalog-editor-save').click();
}

async function become(page) {
  await openEditor(page, facts.tunic);
  await byTestId(page, 'catalog-option-name').fill('Size');
  await byTestId(page, 'catalog-option-name').press('Enter');
  const value = page.locator('[data-testid="catalog-option-value"][data-option-index="0"]');
  for (const size of ['S', 'M', 'L']) {
    await value.fill(size);
    await value.press('Enter');
  }
  await save(page);
  await byTestId(page, 'catalog-reset-confirm').click();
  const dialog = byTestId(page, 'catalog-become-dialog');
  await dialog.getByText(t('catalog.become-others-at-zero')).waitFor();
  await dialog.getByRole('combobox').click();
  await page.getByRole('option', { name: 'S' }).click();
  await dialog.getByRole('combobox').filter({ hasText: 'S' }).waitFor();
  await snap(page, 'become');
}

async function hasStock(page) {
  await openEditor(page, facts.gilet);
  await page
    .getByRole('listitem')
    .filter({ hasText: /^S[^\p{L}]*$/u })
    .getByRole('button')
    .last()
    .click();
  await save(page);
  await byTestId(page, 'catalog-stock-refusal').waitFor();
  await snap(page, 'has-stock');
}

async function openMove(page) {
  await open(page, '/inventory?q=Synthetic%20gilet');
  await rowOf(page, 'gilet - S')
    .getByRole('button', { name: beginning('inventory.more-of') })
    .click();
  await page.getByRole('menuitem', { name: t('inventory.move-to-option') }).click();
  const dialog = dialogOf(page);
  await dialog.getByRole('combobox', { name: t('inventory.move-to') }).click();
  return dialog;
}

async function fillMove(page, dialog, option) {
  await page.getByRole('option', { name: option }).click();
  await dialog.getByRole('textbox').first().fill('5');
}

async function move(page) {
  const dialog = await openMove(page);
  await fillMove(page, dialog, 'gilet - M');
  await snap(page, 'move');
}

async function moveRefused(page) {
  const dialog = await openMove(page);
  await fillMove(page, dialog, 'gilet - L');
  await dialog.getByRole('button', { name: t('inventory.move'), exact: true }).click();
  await dialog.getByText(ending('inventory.code-option-prices-differ-named')).waitFor();
  await snap(page, 'move-refused');
}

async function removed(page) {
  await open(page, '/inventory?q=Synthetic%20fleece');
  await rowOf(page, 'fleece - S').getByText(t('inventory.flag-removed')).waitFor();
  await snap(page, 'removed');
}

async function movements(page) {
  await open(page, '/inventory/movements');
  await visible(page.getByText(beginning('inventory.entry-to-option')).filter({ hasText: 'gilet' })).waitFor();
  await snap(page, 'movements', { whole: vp === 'mobile' });
}

const browser = await chromium.launch();
try {
  const { page, context } = await signedIn(browser, { base, lang, vp, email: facts.owner, channelToken: facts.demo });
  if (vp === 'mobile') await page.setViewportSize(PHONE);
  for (const step of [become, hasStock, move, moveRefused, removed, movements]) {
    await step(page).catch((error) => {
      finding(`${tag} ${step.name}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
      process.exitCode = 1;
    });
  }
  await context.close();
} catch (error) {
  fail(error.message);
} finally {
  await browser.close();
}
