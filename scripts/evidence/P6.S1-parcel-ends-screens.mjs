/* global process, document */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };
const CARRIER_WORD = 'Livrée';
const t = poCatalogue(lang, ['tracking', 'order-ops']);

const STILL_LOADING = '[data-slot="skeleton"], .animate-pulse, [aria-busy="true"]';

async function snap(page, screen) {
  await page.waitForFunction(
    (loading) => ![...document.querySelectorAll(loading)].some((element) => element.checkVisibility()),
    STILL_LOADING,
  );
  await shoot(page, `ends-${screen}-${tag}`, lang, { outDir, idle: false });
}

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const shown = (scope, text) => visible(scope.getByText(text, { exact: true })).waitFor();
const button = (scope, id) => scope.getByRole('button', { name: t(id), exact: true });

async function openDrawer(page, key) {
  const { id, number } = facts.orders[key];
  await open(page, `/tracking?view=all&orderId=%22${id}%22`);
  const drawer = byTestId(page, 'tracking-drawer');
  await visible(drawer.getByText(number)).waitFor();
  await drawer.getByRole('tab', { name: t('tracking.tab-history'), exact: true }).waitFor();
  return drawer;
}

async function openCorrection(page, key, happened) {
  const drawer = await openDrawer(page, key);
  await button(drawer, 'tracking.correct-end').click();
  const dialog = byTestId(page, 'tracking-correct-end');
  await dialog.getByLabel(t('tracking.correct-what')).click();
  await page.getByRole('option', { name: t(happened), exact: true }).click();
  await shown(dialog, t(happened));
  await page.getByRole('option').first().waitFor({ state: 'hidden' });
  return dialog;
}

async function possibleFrom(page) {
  const drawer = await openDrawer(page, 'reported');
  const day = byTestId(drawer, 'tracking-correctable-from').locator(`time[datetime="${facts.possibleFrom}"]`);
  await day.waitFor();
  if ((await button(drawer, 'tracking.correct-end').count()) > 0) fail('the end can be corrected before its day');
  await snap(page, 'possible-from');
}

async function lostDialog(page) {
  const drawer = await openDrawer(page, 'travelling');
  await button(drawer, 'tracking.mark-lost').click();
  const dialog = byTestId(page, 'tracking-mark-lost');
  await dialog.getByLabel(t('tracking.lost-reason')).fill(facts.lostReason);
  await button(dialog, 'tracking.lost-confirm').waitFor();
  await snap(page, 'lost-dialog');
}

async function carrierWord(page) {
  const dialog = await openCorrection(page, 'silent', 'tracking.correct-on-the-way');
  await shown(dialog, CARRIER_WORD);
  await dialog.getByLabel(t('tracking.correct-reason')).waitFor();
  await snap(page, 'carrier-word');
}

async function countedSince(page) {
  const dialog = await openCorrection(page, 'asked', 'tracking.correct-delivered');
  await button(dialog, 'tracking.correct-save').click();
  const stays = t('tracking.undo-shelf-stays').replace('{name}', '');
  await visible(byTestId(dialog, 'tracking-undone').getByText(stays)).waitFor();
  await button(dialog, 'tracking.correct-undo-save').waitFor();
  await snap(page, 'counted-since');
}

async function corrected(page) {
  const drawer = await openDrawer(page, 'counted');
  await drawer.getByRole('tab', { name: t('tracking.tab-history'), exact: true }).click();
  const corrections = drawer.getByRole('region', { name: t('tracking.corrections'), exact: true });
  await shown(corrections, t('tracking.counted-since'));
  await snap(page, 'corrected');
}

async function lostParcel(page) {
  const drawer = await openDrawer(page, 'lost');
  await shown(drawer, facts.lostReason);
  await button(drawer, 'tracking.correct-end').waitFor();
  await snap(page, 'lost-parcel');
}

async function ordersList(page) {
  await open(page, '/cod-orders?tab=all');
  const row = visible(byTestId(page, 'order-ops-order-row').filter({ hasText: facts.orders.lost.number }));
  await shown(row, t('order-ops.status-returned-lost'));
  await snap(page, 'orders-list');
}

async function lostOrder(page) {
  await open(page, `/cod-orders/${facts.orders.lost.id}`);
  const pills = page.getByRole('list', { name: t('order-ops.detail-pills'), exact: true });
  await shown(pills, t('order-ops.tracking-lost'));
  await shown(page, t('order-ops.detail-stages-title'));
  await snap(page, 'lost-order');
}

async function returnReversed(page) {
  await open(page, `/cod-orders/${facts.orders.undone.id}`);
  await shown(page, t('order-ops.event-return-reversed'));
  await snap(page, 'return-reversed');
}

async function silenceDays(page) {
  await open(page, `/stores/${facts.storeId}/settings/statuses`);
  const field = byTestId(page, 'order-ops-silence-days');
  await field.getByRole('textbox', { name: t('order-ops.silence-days') }).waitFor();
  await visible(byTestId(page, 'order-ops-status-add')).waitFor();
  await visible(byTestId(page, 'order-ops-reason-add')).waitFor();
  await snap(page, 'silence-days');
}

const withoutTheKeys = (key, screen) =>
  async function memberDrawer(page) {
    const drawer = await openDrawer(page, key);
    for (const id of ['tracking.correct-end', 'tracking.mark-lost']) {
      if ((await button(drawer, id).count()) > 0) fail(`${screen}: a member without the key is offered ${id}`);
    }
    await snap(page, screen);
  };

const OWNER_STEPS = [
  ...[possibleFrom, lostDialog, carrierWord, countedSince, corrected],
  ...[lostParcel, ordersList, lostOrder, returnReversed, silenceDays],
];
const MEMBER_STEPS = [withoutTheKeys('silent', 'member-ended'), withoutTheKeys('travelling', 'member-travelling')];

const browser = await chromium.launch();
try {
  for (const [email, steps] of [
    [facts.owner, OWNER_STEPS],
    [facts.member, MEMBER_STEPS],
  ]) {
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
