/* global process */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag, group] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };
const t = poCatalogue(lang, ['order-ops', 'carriers']);

const snap = (page, screen) => shoot(page, `short-${screen}-${tag}`, lang, { outDir, idle: false });
const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const rowOf = (page, key) =>
  visible(byTestId(page, 'order-ops-order-row').filter({ hasText: facts.orders[key].number }));
const openShortList = (page) => open(page, '/cod-orders?tab=all&stock=short');
const tick = (page, key) => rowOf(page, key).getByTestId('order-ops-order-select').click();

async function list(page) {
  await openShortList(page);
  for (const key of ['first', 'second']) await rowOf(page, key).waitFor();
  await visible(byTestId(page, 'order-ops-filter-chip')).waitFor();
  await snap(page, 'list');
}

async function orderPage(page) {
  await open(page, `/cod-orders/${facts.orders.first.id}`);
  await byTestId(page, 'order-detail-line-stock').waitFor();
  await snap(page, 'order');
}

async function memberOrderPage(page) {
  await open(page, `/cod-orders/${facts.orders.first.id}`);
  const line = byTestId(page, 'order-detail-line-stock');
  await line.waitFor();
  if (/\d/u.test(await line.innerText())) fail('a member who may not see stock is shown a number');
  await snap(page, 'order-no-number');
}

async function confirmDialog(page) {
  await openShortList(page);
  await rowOf(page, 'first').getByTestId('order-ops-row-confirm').click();
  await byTestId(page, 'order-ops-confirm-warning')
    .getByRole('button', { name: t('order-ops.warn-confirm-anyway') })
    .waitFor();
  await snap(page, 'confirm');
}

async function bulkDialog(page) {
  await openShortList(page);
  for (const key of ['first', 'second']) await tick(page, key);
  await visible(byTestId(page, 'order-ops-bulk-status')).click();
  const dialog = byTestId(page, 'order-ops-bulk-dialog');
  await dialog.getByRole('radio', { name: t('order-ops.status-confirmed') }).click();
  await byTestId(dialog, 'order-ops-bulk-stock-warning').getByText(facts.orders.second.number).waitFor();
  await snap(page, 'bulk');
}

async function withoutTheKey(page) {
  await open(page, `/cod-orders/${facts.orders.first.id}`);
  await visible(byTestId(page, 'order-detail-items-table')).waitFor();
  await page.waitForLoadState('networkidle');
  if ((await byTestId(page, 'order-detail-line-stock').count()) > 0) fail('the stock is shown without the key');
  await snap(page, 'no-key');
}

async function dispatchResult(page) {
  await open(page, `/cod-orders/${facts.orders.second.id}`);
  await byTestId(page, 'order-ops-detail-dispatch').click();
  const dialog = byTestId(page, 'carriers-dispatch');
  await dialog.getByRole('combobox').click();
  await page.getByRole('option', { name: facts.account }).click();
  await dialog.getByRole('button', { name: t('carriers.dispatch-submit'), exact: true }).click();
  await visible(dialog.getByText(t('carriers.reason-stock-short'))).waitFor();
  await snap(page, 'dispatch');
}

const RUNS = {
  before: [
    [facts.owner, [list, orderPage, confirmDialog, bulkDialog]],
    [facts.member, [memberOrderPage]],
  ],
  'without-key': [[facts.member, [withoutTheKey]]],
  after: [[facts.owner, [dispatchResult]]],
};

const browser = await chromium.launch();
try {
  for (const [email, steps] of RUNS[group]) {
    const { page, context } = await signedIn(browser, { base, lang, vp, email, channelToken: facts.channelToken });
    if (vp === 'mobile') await page.setViewportSize(PHONE);
    for (const step of steps) {
      await step(page).catch((error) => {
        finding(`${tag} ${step.name}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
        process.exitCode = 1;
      });
    }
    await context.close();
  }
} finally {
  await browser.close();
}
