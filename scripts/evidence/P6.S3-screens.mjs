/* global process, console */
import { mkdirSync, readFileSync } from 'node:fs';
import {
  byTestId,
  chromium,
  loaded,
  poCatalogue,
  shoot,
  signedIn,
  switchOff,
  visible,
} from './lib/dashboard-shots.mjs';
import { digitsOf } from './lib/p3-s4-browser.mjs';
import { openRoleEditor, shootRoleKeys } from './lib/role-editor-shots.mjs';
import { stockEntryWalks } from './P6.S3-stock-screens.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
if (!base || !outDir || !factsFile || !tag)
  throw new Error('usage: P6.S3-screens.mjs <dashboard-url> <out-dir> <facts.json> <ar|en>-<desktop|mobile>');
mkdirSync(outDir, { recursive: true });
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const t = poCatalogue(lang, ['finance', 'returns', 'order-ops', 'inventory', 'tracking', 'rbac']);
const SHORT_BY = 500;
const KEPT_FEES = 300;
const EDITED_ROLE = 'Demo orders clerk';
const CASH_KEYS = [
  'finance.carrier-cash.view',
  'finance.collections.record',
  'finance.collections.undo',
  'finance.carrier-charges.pay',
  'finance.carrier-balance.correct',
  'finance.wallets.view',
  'finance.entries.record',
  'finance.transfers.record',
  'finance.wallets.correct',
  'finance.wallets.manage',
  'finance.settings.edit',
];
const DUE_KEYS = [
  'finance.refunds.view',
  'finance.refunds.record',
  'finance.refunds.correct',
  'finance.compensations.record',
  'finance.compensations.correct',
];

async function snap(page, name, options = {}) {
  await loaded(page);
  await shoot(page, `${name}-${tag}`, lang, { outDir, idle: false, ...options });
}

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const openTab = (page, address) => open(page, `/finance/wallets?tab=${address}`);
const shown = (scope, id) => visible(scope.getByText(t(id), { exact: true })).waitFor();
const rowWith = (page, testId, text) => visible(byTestId(page, testId).filter({ hasText: text }));
const numberOf = (key) => facts.orders[key].number;
const action = (scope, id) => visible(scope.getByRole('button', { name: t(id) }));
const dialogOf = (page) => byTestId(page, 'finance-dialog');
const openDetails = (scope, id) => visible(scope.locator('summary').filter({ hasText: t(id) })).click();

async function wallets(page) {
  await openTab(page, 'wallets');
  await visible(byTestId(page, 'finance-wallet')).waitFor();
  await byTestId(page, 'finance-money-map').waitFor();
  await snap(page, 'wallets', { whole: false });
}

async function ledger(page) {
  await openTab(page, 'wallets');
  await visible(byTestId(page, 'finance-ledger-row')).waitFor();
  await loaded(page);
  await page
    .getByRole('region', { name: t('finance.ledger'), exact: true })
    .evaluate((section) => section.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await snap(page, 'ledger', { whole: false });
}

const tabWith = (address, testId, name) =>
  async function tab(page) {
    await openTab(page, address);
    await visible(byTestId(page, testId)).waitFor();
    await snap(page, name);
  };

async function carrierDialog(page, actionId) {
  await openTab(page, 'carrier-cash');
  await action(rowWith(page, 'finance-carrier', facts.courierName), actionId).click();
  const dialog = dialogOf(page);
  await dialog.waitFor();
  return dialog;
}

async function collectionDifference(page) {
  const dialog = await carrierDialog(page, 'finance.record-collection');
  await shown(dialog, 'finance.expected');
  const expected = Number(digitsOf(await dialog.locator('dl dd').last().innerText()));
  await dialog.getByLabel(t('finance.amount-received')).fill(String(expected - SHORT_BY));
  await dialog.getByLabel(t('finance.reason-delivery-fees')).fill(String(KEPT_FEES));
  await dialog.getByLabel(t('finance.reason-other')).fill(String(SHORT_BY - KEPT_FEES));
  await shown(dialog, 'finance.all-explained');
  await snap(page, 'collection-difference');
}

async function collectionOptions(page) {
  const dialog = await carrierDialog(page, 'finance.record-collection');
  await shown(dialog, 'finance.expected');
  await openDetails(dialog, 'finance.more-options');
  await dialog.getByLabel(t('finance.charges-taken-out')).waitFor();
  await visible(dialog.getByText(numberOf('waiting'))).waitFor();
  await dialog.getByLabel(t('finance.received-on')).fill(facts.yesterday);
  await dialog
    .getByRole('status')
    .filter({ hasText: t('finance.received-on') })
    .waitFor();
  await snap(page, 'collection-options');
}

const TYPED_NOTE = 'Agreed with the courier on the phone';
const TYPING_DELAY_MS = 60;

const intoNoWallet = (name, needId) =>
  async function writingOff(page) {
    const dialog = await carrierDialog(page, 'finance.record-collection');
    await shown(dialog, 'finance.expected');
    await openDetails(dialog, 'finance.more-options');
    await dialog.getByRole('combobox', { name: t('finance.into-wallet'), exact: true }).click();
    await page.getByRole('option', { name: t('finance.not-into-wallet'), exact: true }).click();
    await dialog.locator('textarea').pressSequentially(TYPED_NOTE, { delay: TYPING_DELAY_MS });
    await shown(dialog, needId);
    if ((await dialog.locator('textarea').inputValue()) !== TYPED_NOTE) throw new Error('the note lost what was typed');
    await snap(page, name);
  };

async function refundGivenElsewhere(page) {
  await openTab(page, 'to-give-back&refunds=settled');
  await rowWith(page, 'finance-refund', numberOf('overpaid')).waitFor();
  await snap(page, 'refund-given-elsewhere');
}

async function openingBalance(page) {
  const dialog = await carrierDialog(page, 'finance.opening-balance');
  await shown(dialog, 'finance.code-opening-balance-after-money');
  await snap(page, 'opening-balance');
}

async function openCharges(page) {
  await openTab(page, `carrier-cash&carrier=%22${facts.courier}%22`);
  await visible(byTestId(page, 'finance-charge')).waitFor();
}

async function charges(page) {
  await openCharges(page);
  await action(page, 'finance.billed-another').waitFor();
  await action(page, 'finance.see-lost-parcel').waitFor();
  await snap(page, 'charges');
}

async function billedAnother(page) {
  await openCharges(page);
  await action(page, 'finance.billed-another').click();
  await dialogOf(page).getByLabel(t('finance.really-billed')).fill('180');
  await snap(page, 'charge-billed-another');
}

async function lostParcelOfCharge(page) {
  await openCharges(page);
  await action(page, 'finance.see-lost-parcel').click();
  const parcel = rowWith(page, 'finance-compensation', numberOf('lost_given_back'));
  await openDetails(parcel, 'finance.history');
  await snap(page, 'charge-lost-parcel');
}

async function payRefund(page) {
  await openTab(page, 'to-give-back');
  await action(rowWith(page, 'finance-refund', numberOf('back')), 'finance.pay-refund').click();
  await dialogOf(page).getByLabel(t('finance.when')).waitFor();
  await snap(page, 'refund-pay');
}

const refundsWith = (state, key, name) =>
  async function refunds(page) {
    await openTab(page, `to-give-back&refunds=${state}`);
    await openDetails(rowWith(page, 'finance-refund', numberOf(key)), 'finance.history');
    await snap(page, name);
  };

async function lostReceived(page) {
  await openTab(page, 'lost-parcels&lost=settled');
  await openDetails(rowWith(page, 'finance-compensation', numberOf('lost_received')), 'finance.history');
  await snap(page, 'lost-received');
}

async function lostFound(page) {
  await openTab(page, 'lost-parcels');
  await action(rowWith(page, 'finance-compensation', numberOf('lost_found')), 'finance.give-it-back').click();
  await dialogOf(page).getByLabel(t('finance.when')).waitFor();
  await snap(page, 'lost-found-again');
}

async function returnLink(page) {
  await open(page, `/tracking/returns?returnId=${facts.returnId}`);
  await shown(byTestId(page, 'returns-dialog'), 'returns.see-refunds');
  await snap(page, 'return-refunds-link');
}

async function exchangeLink(page) {
  await open(page, `/cod-orders/${facts.orders.swapped.id}`);
  await shown(byTestId(page, 'order-exchange-card'), 'order-ops.exchange-see-refunds');
  await snap(page, 'exchange-refunds-link');
}

async function goodsAlreadyPaid(page) {
  await open(page, '/inventory?panel=add');
  const panel = byTestId(page, 'inventory-add');
  await panel.getByLabel(t('inventory.search-product')).fill(facts.product);
  await panel.getByRole('button', { name: facts.product }).first().click();
  await panel.getByLabel(t('inventory.quantity')).fill('10');
  await panel.getByLabel(t('inventory.price')).fill('1900');
  await switchOff(panel, t('inventory.from-wallet'));
  await snap(page, 'stock-already-paid');
}

async function roleEditor(page) {
  await openRoleEditor(page, { base, t, role: EDITED_ROLE });
  for (const [name, keys] of Object.entries({ 'role-cash-keys': CASH_KEYS, 'role-due-keys': DUE_KEYS })) {
    await shootRoleKeys(page, { lang, keys, startsAtFirstKey: true }, () => snap(page, name, { whole: false }));
  }
}

async function emptyTab(page) {
  await openTab(page, 'to-give-back');
  await shown(page, 'finance.no-refunds-owed');
  await snap(page, 'empty-tab');
}

async function noPermission(page) {
  await open(page, '/finance/wallets');
  await byTestId(page, 'shell-forbidden').locator('*').first().waitFor();
  await snap(page, 'no-permission');
}

async function savedPayoutLink(page) {
  await open(page, `/tracking?view=all&q=${encodeURIComponent(numberOf('paid'))}&payout=withdrawn`);
  const filter = page.getByRole('combobox', { name: t('tracking.filter-payout'), exact: true });
  await shown(page.getByRole('alert'), 'tracking.error-forbidden');
  await filter.filter({ hasText: t('tracking.payout-withdrawn') }).waitFor();
  await snap(page, 'tracking-payout-refused');
  await filter.click();
  await page.getByRole('option', { name: t('tracking.any'), exact: true }).click();
  await rowWith(page, 'tracking-row', numberOf('paid')).waitFor();
  await filter.waitFor({ state: 'detached' });
  if (page.url().includes('payout=')) throw new Error('the cleared filter is still in the address');
  await snap(page, 'tracking-payout-cleared');
}

const OWNER_WALKS = {
  ...{ wallets, ledger },
  carrierCash: tabWith('carrier-cash', 'finance-payout', 'carrier-cash'),
  toGiveBack: tabWith('to-give-back', 'finance-refund', 'to-give-back'),
  lostParcels: tabWith('lost-parcels', 'finance-compensation', 'lost-parcels'),
  writeOffNote: intoNoWallet('write-off-note', 'finance.code-write-off-note-required'),
  ...{ collectionDifference, collectionOptions, openingBalance, charges, billedAnother, lostParcelOfCharge, payRefund },
  refundsOverpaid: refundsWith('overpaid', 'overpaid', 'refunds-overpaid'),
  refundsToReview: refundsWith('to-review', 'reviewed', 'refunds-to-review'),
  ...{ refundGivenElsewhere, lostReceived, lostFound, returnLink, exchangeLink, goodsAlreadyPaid, roleEditor },
  ...stockEntryWalks({ open, openTab, snap, t, facts }),
};

const browser = await chromium.launch();
let failed = false;

async function walkAs(email, channelToken, walks) {
  const { page, context } = await signedIn(browser, { base, lang, vp, email, channelToken });
  for (const [name, walk] of Object.entries(walks)) {
    try {
      await walk(page);
    } catch (error) {
      failed = true;
      console.error(`EVIDENCE FINDING: ${tag} ${name}: ${error.message.split('\n').slice(0, 4).join(' ')}`);
    }
  }
  await context.close();
}

try {
  await walkAs(facts.owner, facts.channelToken, OWNER_WALKS);
  await walkAs(facts.otherOwner, facts.otherChannelToken, { emptyTab });
  await walkAs(facts.collector, facts.channelToken, {
    writeOffRefused: intoNoWallet('write-off-refused', 'finance.code-write-off-not-allowed'),
  });
  await walkAs(facts.member, facts.channelToken, { noPermission, savedPayoutLink });
} finally {
  await browser.close();
}
if (failed) process.exit(1);
