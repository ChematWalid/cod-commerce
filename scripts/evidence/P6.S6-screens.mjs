/* global process, console */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, chromium, loaded, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { digitsOf } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
if (!base || !outDir || !factsFile || !tag)
  throw new Error('usage: P6.S6-screens.mjs <dashboard-url> <out-dir> <facts.json> <ar|en>-<desktop|mobile>');
mkdirSync(outDir, { recursive: true });
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const t = poCatalogue(lang, ['order-ops', 'tracking', 'returns', 'customers']);
const REASON = lang === 'ar' ? 'أُعيد العدّ' : 'Counted again';
const TYPED_ON_RETURN = '500';

async function snap(page, name, options = {}) {
  await loaded(page);
  await shoot(page, `${name}-${tag}`, lang, { outDir, idle: false, ...options });
}

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const beforeValue = (id) => t(id).split('{')[0].trim();
const button = (scope, id) => scope.getByRole('button', { name: t(id), exact: true });
const shown = (scope, id) => visible(scope.getByText(t(id), { exact: true })).waitFor();
const dialogOf = (page) => byTestId(page, 'order-acceptance');
const cashField = (dialog) => dialog.getByLabel(t('order-ops.acceptance-cash'));

async function askKept(page, key) {
  await open(page, `/cod-orders/${facts.orders[key].id}?ask=kept`);
  const dialog = dialogOf(page);
  await dialog.waitFor();
  return dialog;
}

async function typeQuotedCash(dialog) {
  const hint = dialog.getByText(beforeValue('order-ops.acceptance-cash-hint'));
  await hint.waitFor();
  await cashField(dialog).fill(digitsOf(await hint.innerText()));
}

async function openMenu(page, key) {
  await open(page, `/cod-orders/${facts.orders[key].id}`);
  await byTestId(page, 'order-detail-more-actions').click();
}

const menuEntry = (page, id) => page.getByRole('menuitem', { name: t(id), exact: true });

async function openDrawer(page, key) {
  const { id, number } = facts.orders[key];
  await open(page, `/tracking?view=all&orderId=%22${id}%22`);
  const drawer = byTestId(page, 'tracking-drawer');
  await visible(drawer.getByText(number)).waitFor();
  return drawer;
}

async function emptyDialog(page) {
  await cashField(await askKept(page, 'undone')).waitFor();
  await snap(page, 'dialog-empty');
}

async function oneRefused(page) {
  const dialog = await askKept(page, 'undone');
  await button(dialog, 'order-ops.form-quantity-less').click();
  await typeQuotedCash(dialog);
  await snap(page, 'dialog-one-refused');
}

async function packDialog(page) {
  const dialog = await askKept(page, 'packed');
  await button(dialog, 'order-ops.form-quantity-less').last().click();
  await typeQuotedCash(dialog);
  await snap(page, 'dialog-pack');
}

async function exchangeDialog(page) {
  const dialog = await askKept(page, 'swapped');
  await button(dialog, 'order-ops.form-quantity-less').click();
  await shown(dialog, 'order-ops.acceptance-owed');
  await snap(page, 'dialog-exchange');
}

async function returnedDialog(page) {
  const dialog = await askKept(page, 'came_back');
  await dialog.getByLabel(t('order-ops.acceptance-paid')).fill(TYPED_ON_RETURN);
  await snap(page, 'dialog-returned-parcel');
}

async function nothingPaidDialog(page) {
  const dialog = await askKept(page, 'came_back');
  await button(dialog, 'order-ops.acceptance-unpaid').click();
  await shown(dialog, 'order-ops.acceptance-unpaid-title');
  await snap(page, 'dialog-nothing-paid');
}

async function everythingKeptDialog(page) {
  const dialog = await askKept(page, 'undone');
  await button(dialog, 'order-ops.acceptance-undo').click();
  await shown(dialog, 'order-ops.acceptance-undo-title');
  await snap(page, 'dialog-everything-kept');
}

async function everythingKeptOrder(page) {
  await open(page, `/cod-orders/${facts.orders.whole.id}`);
  await shown(page, 'order-ops.event-acceptance');
  await snap(page, 'order-everything-kept');
}

async function backUnpaidOrder(page) {
  await open(page, `/cod-orders/${facts.orders.unpaid_back.id}`);
  await byTestId(page, 'order-acceptance-card').waitFor();
  await snap(page, 'order-back-unpaid');
}

async function correctionDialog(page) {
  const dialog = await askKept(page, 'kept');
  await button(dialog, 'order-ops.form-quantity-less').click();
  await typeQuotedCash(dialog);
  await dialog.getByLabel(t('order-ops.acceptance-reason')).fill(REASON);
  await snap(page, 'dialog-correction');
}

async function undoConfirmation(page) {
  const dialog = await askKept(page, 'kept');
  await button(dialog, 'order-ops.acceptance-undo').click();
  await shown(dialog, 'order-ops.acceptance-undo-title');
  await dialog.getByLabel(t('order-ops.acceptance-reason')).fill(REASON);
  await snap(page, 'dialog-undo');
}

async function contradictedReturns(page) {
  const dialog = await askKept(page, 'back');
  await button(dialog, 'order-ops.form-quantity-more').click();
  await typeQuotedCash(dialog);
  await dialog.getByLabel(t('order-ops.acceptance-reason')).fill(REASON);
  await button(dialog, 'order-ops.save').click();
  await shown(dialog, 'order-ops.undo-returns');
  await snap(page, 'dialog-contradicted-returns');
}

async function partlyAcceptedOrder(page) {
  await open(page, `/cod-orders/${facts.orders.kept.id}`);
  await byTestId(page, 'order-acceptance-card').waitFor();
  await shown(page, 'order-ops.exchange-collected');
  await snap(page, 'order-partly-accepted');
}

async function returnedExchange(page) {
  await open(page, `/cod-orders/${facts.orders.refused.id}`);
  await shown(page, 'order-ops.exchange-void-paid');
  await snap(page, 'order-returned-exchange-paid');
}

const menuWith = (key, entryId, name) =>
  async function menu(page) {
    await openMenu(page, key);
    await menuEntry(page, entryId).waitFor();
    await snap(page, name, { whole: false });
  };

async function paidBeforeGoodsBack(page) {
  await openMenu(page, 'undone');
  await menuEntry(page, 'order-ops.action-open-return').click();
  await byTestId(page, 'order-paid-in-full').waitFor();
  await snap(page, 'paid-in-full-goods-back');
}

async function paidBeforeExchange(page) {
  await open(page, `/cod-orders/create?exchange=${facts.orders.undone.id}`);
  await byTestId(page, 'order-paid-in-full').waitFor();
  await snap(page, 'paid-in-full-exchange');
}

const listWith = (path, rowTestId, markId, name) =>
  async function list(page) {
    await open(page, path);
    const row = visible(byTestId(page, rowTestId).filter({ hasText: facts.orders.kept.number }));
    await shown(row, markId);
    await snap(page, name);
  };

const drawerWith = (key, textId, name) =>
  async function drawer(page) {
    await shown(await openDrawer(page, key), textId);
    await snap(page, name);
  };

async function customerOrders(page) {
  await open(page, `/cod-orders/customers/${facts.customer}`);
  await shown(page, 'customers.order-partly-accepted');
  await snap(page, 'customer-orders');
}

async function paidOneArrived(page) {
  await open(page, `/tracking/returns?returnId=${facts.shortReturn}`);
  const dialog = byTestId(page, 'returns-dialog');
  await button(dialog, 'returns.choose-paid').waitFor();
  await snap(page, 'return-short');
  await button(dialog, 'returns.choose-paid').click();
  await button(dialog, 'returns.choose-refused').waitFor();
  try {
    await snap(page, 'return-paid-one-arrived');
  } finally {
    await button(dialog, 'returns.choose-refused').click();
    await button(dialog, 'returns.choose-paid').waitFor();
  }
}

async function noPermission(page) {
  await shown(await askKept(page, 'undone'), 'order-ops.acceptance-not-allowed');
  await snap(page, 'dialog-no-permission');
}

const OWNER_WALKS = {
  ...{ emptyDialog, oneRefused, packDialog, exchangeDialog, returnedDialog, nothingPaidDialog, backUnpaidOrder },
  ...{ everythingKeptDialog, everythingKeptOrder },
  ...{ correctionDialog, undoConfirmation, contradictedReturns, partlyAcceptedOrder, returnedExchange },
  menuRecord: menuWith('undone', 'order-ops.action-record-acceptance', 'menu-record'),
  menuCorrect: menuWith('kept', 'order-ops.action-correct-acceptance', 'menu-correct'),
  ...{ paidBeforeGoodsBack, paidBeforeExchange },
  ordersList: listWith('/cod-orders?tab=all', 'order-ops-order-row', 'order-ops.chip-partly-accepted', 'orders-list'),
  trackingList: listWith('/tracking?view=delivered', 'tracking-row', 'tracking.partly-accepted', 'tracking-list'),
  drawerDelivered: drawerWith('undone', 'tracking.ask-kept', 'drawer-delivered'),
  drawerReturned: drawerWith('came_back', 'tracking.ask-paid', 'drawer-returned'),
  drawerPartial: drawerWith('partial', 'tracking.says-partly-accepted', 'drawer-carrier-says-partial'),
  ...{ customerOrders, paidOneArrived },
};

const browser = await chromium.launch();
let failed = false;

async function walkAs(email, walks) {
  const { page, context } = await signedIn(browser, { base, lang, vp, email, channelToken: facts.channelToken });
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
  await walkAs(facts.owner, OWNER_WALKS);
  await walkAs(facts.member, { noPermission });
} finally {
  await browser.close();
}
if (failed) process.exit(1);
