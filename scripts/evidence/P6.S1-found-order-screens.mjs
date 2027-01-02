/* global process */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';

const [base, outDir, factsFile, tag, group] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };
const t = poCatalogue(lang, ['carriers', 'order-ops', 'customers', 'inventory']);

const snap = (page, screen) => shoot(page, `found-order-${screen}-${tag}`, lang, { outDir, idle: false });
const open = (page, orderId) => page.goto(`${base}/cod-orders/${orderId}`, { waitUntil: 'domcontentloaded' });

async function noticeWithButton(page) {
  await open(page, facts.orders.first);
  const notice = visible(byTestId(page, 'carriers-parcel-doubt'));
  const make = notice.getByRole('button', { name: t('carriers.doubt-make-order'), exact: true });
  await make.waitFor();
  return make;
}

async function notice(page) {
  await noticeWithButton(page);
  await snap(page, 'notice');
}

async function dialog(page) {
  await (await noticeWithButton(page)).click();
  await page.getByRole('dialog', { name: t('carriers.doubt-make-order-title'), exact: true }).waitFor();
  await snap(page, 'dialog');
}

async function card(page, orderId, screen) {
  await open(page, orderId);
  await visible(byTestId(page, 'order-found-parcel-card')).waitFor();
  await snap(page, screen);
}

const first = (page) => card(page, facts.orders.first, 'first');
const made = (page) => card(page, facts.orders.made, 'made');

async function customer(page) {
  await page.goto(`${base}/cod-orders/customers/${facts.customer}`, { waitUntil: 'domcontentloaded' });
  const spent = page.getByText(t('customers.kpi-spent'), { exact: true }).locator('..');
  await spent.locator(`a[href*="/cod-orders/${facts.orders.made}"]`).waitFor();
  await snap(page, 'customer');
}

async function byHandButton(page, orderId = facts.orders.byHand) {
  await open(page, orderId);
  const waiting = visible(byTestId(page, 'carriers-parcel-doubt'));
  const button = waiting.getByRole('button', { name: t('carriers.doubt-by-hand'), exact: true });
  await button.waitFor();
  return button;
}

async function byHandNotice(page) {
  await byHandButton(page);
  await snap(page, 'by-hand-notice');
}

async function byHandDialog(page) {
  await (await byHandButton(page)).click();
  const asked = page.getByRole('dialog', { name: t('carriers.doubt-by-hand-title'), exact: true });
  await asked.getByText(t('carriers.by-hand-gone'), { exact: true }).click();
  await asked.getByText(t('carriers.by-hand-gone-hint'), { exact: true }).waitFor();
  await snap(page, 'by-hand-dialog');
}

async function byHandCounted(page) {
  await (await byHandButton(page, facts.orders.shelved)).click();
  const asked = page.getByRole('dialog', { name: t('carriers.doubt-by-hand-title'), exact: true });
  await asked.getByText(t('carriers.by-hand-back'), { exact: true }).click();
  const counted = byTestId(page, 'carriers-by-hand-counted');
  await counted.getByText(t('carriers.by-hand-back-later'), { exact: true }).click();
  await snap(page, 'by-hand-counted');
}

async function byHandHistory(page) {
  await open(page, facts.orders.byHand);
  await visible(byTestId(page, 'order-detail-timeline-list')).getByText(facts.note, { exact: true }).waitFor();
  await snap(page, 'by-hand-history');
}

async function byHandRemoved(page) {
  await page.goto(`${base}/inventory?q=Synthetic%20bookend`, { waitUntil: 'domcontentloaded' });
  await visible(page.getByText(t('inventory.flag-removed'), { exact: true })).waitFor();
  await snap(page, 'by-hand-removed');
}

const RUNS = {
  before: [notice, dialog, byHandNotice, byHandDialog, byHandCounted],
  after: [first, made, byHandHistory, byHandRemoved],
  customer: [customer],
};

const browser = await chromium.launch();
try {
  const session = { base, lang, vp, email: facts.owner, channelToken: facts.channelToken };
  const { page, context } = await signedIn(browser, session);
  if (vp === 'mobile') await page.setViewportSize(PHONE);
  for (const step of RUNS[group]) {
    await step(page).catch((error) => {
      finding(`${tag} ${step.name}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
      process.exitCode = 1;
    });
  }
  await context.close();
} finally {
  await browser.close();
}
