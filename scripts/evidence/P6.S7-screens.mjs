/* global process, console */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { withOneCushionMore } from './lib/demo-pack.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag, group] = process.argv.slice(2);
const { email, store, orders, arriving } = JSON.parse(readFileSync(factsFile, 'utf8'));
const api = base.replace(/\/dashboard\/?$/, '');
const [lang, vp] = tag.split('-');
const t = poCatalogue(lang, ['order-ops', 'returns', 'catalog']);

const snap = (page, name, options = {}) =>
  shoot(page, `dashboard-${name}-${tag}`, lang, { outDir, idle: false, ...options });
const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const packDialog = (page) => byTestId(page, 'order-form-pack-dialog');
const lines = (page) => byTestId(page, 'order-form-lines-list');
const choiceOf = (page, position, { label }) =>
  packDialog(page).locator('fieldset').nth(position).locator('button[aria-pressed]').filter({ hasText: label });

async function fillBuyer(page) {
  const box = (id) => page.getByRole('textbox', { name: t(`order-ops.${id}`) }).first();
  const select = (id) => page.getByRole('combobox', { name: t(`order-ops.${id}`) }).first();
  await box('form-name').fill('Amina Buyer');
  await box('form-phone').fill('0555123457');
  await select('form-wilaya').selectOption('16');
  await select('form-commune').selectOption('1601');
}

async function pickPack(page) {
  await byTestId(page, 'order-form-add-products').click();
  const picker = byTestId(page, 'order-form-product-picker');
  await page.getByRole('searchbox', { name: t('order-ops.form-picker-search') }).fill(store.pack.title);
  await picker.getByText(store.pack.title).first().waitFor();
  await picker.getByRole('checkbox').first().click();
  await page.getByRole('button', { name: t('order-ops.form-picker-add').split('{')[0].trim() }).click();
}

const reasonOf = (page) => lines(page).getByText(t('order-ops.form-line-choice-needed'));

async function newOrder(page) {
  await open(page, '/cod-orders/create');
  await pickPack(page);
  await choiceOf(page, 0, store.dress.variants[0]).click();
  await choiceOf(page, 1, store.cushion.variants[0]).click();
  await snap(page, 'pack-dialog');
  await packDialog(page)
    .getByRole('button', { name: t('order-ops.pack-use-choice'), exact: true })
    .click();
  await packDialog(page).waitFor({ state: 'detached' });
  await fillBuyer(page);
  await page.locator('[data-testid="order-form-submit"]:not([disabled])').waitFor();
  await withOneCushionMore(api, store, async () => {
    await lines(page)
      .getByRole('button', { name: t('order-ops.form-quantity-more') })
      .click();
    await reasonOf(page).waitFor();
    await snap(page, 'line-refused');
  });
}

async function orderPage(page) {
  await open(page, `/cod-orders/${orders.short}`);
  const items = visible(byTestId(page, 'order-detail-items-table'));
  await items.locator('[data-testid="order-detail-line-stock"]').first().waitFor();
  if (!(await items.innerText()).includes(store.cushion.title)) fail('the page does not say what to pack');
  await snap(page, 'order-page');
}

async function goodsBack(page) {
  await open(page, `/cod-orders/${orders.back}`);
  await byTestId(page, 'order-detail-more-actions').click();
  await page.getByRole('menuitem', { name: t('order-ops.action-open-return') }).click();
  await page.getByRole('button', { name: t('order-ops.paid-in-full-yes') }).click();
  const products = byTestId(page, 'order-goods-back').getByRole('group');
  await products.nth(3).waitFor();
  if ((await products.count()) !== 4) fail(`${await products.count()} products can come back, wanted 4`);
  await products.nth(1).locator('input').fill('1');
  await snap(page, 'goods-back');
}

async function processReturn(page) {
  await open(page, `/tracking/returns?returnId=${arriving.returnId}`);
  const dialog = byTestId(page, 'returns-dialog');
  await dialog.getByText(t('returns.damaged')).first().waitFor();
  if (!(await dialog.innerText()).includes(store.pack.title)) fail('the return does not name the pack');
  await snap(page, 'process-return');
}

async function heldOrder(page) {
  await open(page, '/cod-orders/spam');
  const held = visible(page.locator('[data-hold-id]'));
  await held.getByText(store.cushion.title).first().waitFor();
  await snap(page, 'held-order');
}

async function soldOutTab(page) {
  await open(page, `/stores/${store.storeId}/products`);
  await visible(page.getByRole('tab', { name: t('catalog.tab-sold-out'), exact: true })).click();
  await page.getByRole('button', { name: t('catalog.stop-orders'), exact: true }).waitFor();
  const row = page.locator(`[data-testid="catalog-product-row"][data-product-id="${store.pack.id}"]`);
  await row.getByText(t('catalog.follows-its-products'), { exact: true }).waitFor();
  if ((await row.innerText()).includes(t('catalog.orders-stopped'))) fail('the pack says its orders are stopped');
  await snap(page, 'sold-out-tab');
}

async function packEditor(page) {
  await open(page, `/stores/${store.storeId}/products/${store.pack.id}`);
  const why = page.getByText(t('catalog.editor-pack-short'), { exact: true });
  await why.waitFor();
  const keepSelling = page.getByRole('switch', { name: t('catalog.editor-out-of-stock-orders'), exact: true });
  if ((await keepSelling.count()) !== 0) fail('a pack has a switch to keep selling');
  await why.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await snap(page, 'pack-editor', { whole: false });
}

const GROUPS = {
  orders: [newOrder, orderPage, goodsBack, processReturn, heldOrder],
  'sold-out': [soldOutTab, packEditor],
};

const browser = await chromium.launch();
let failed = false;
const { page } = await signedIn(browser, { base, lang, vp, email, channelToken: store.channelToken });
for (const walk of GROUPS[group]) {
  try {
    await walk(page);
  } catch (error) {
    failed = true;
    const said = error.message.split('\n').slice(0, 4).join(' ');
    console.error(`EVIDENCE FINDING: dashboard ${tag} ${walk.name}: ${said}`);
  }
}
await browser.close();
if (failed) process.exit(1);
