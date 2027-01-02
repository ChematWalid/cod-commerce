/* global URL, fetch, localStorage, process */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag, group] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };
const NOTE = 'Asked the courier twice';
const t = poCatalogue(lang, ['inventory']);

const snap = (page, screen) => shoot(page, `missing-${screen}-${tag}`, lang, { outDir, idle: false });
const button = (scope, id) => visible(scope.getByRole('button', { name: t(id), exact: true }));
const rowOf = (page, number) => visible(byTestId(page, 'inventory-missing-units').filter({ hasText: number }));
const dialogOf = (page) => byTestId(page, 'inventory-dialog');

async function openMissing(page, query = '') {
  await page.goto(`${base}/inventory/missing${query}`, { waitUntil: 'domcontentloaded' });
  await byTestId(page, 'inventory-missing-page').waitFor();
}

async function list(page) {
  await openMissing(page);
  await rowOf(page, facts.screens).waitFor();
  await snap(page, 'list');
}

async function byCarrier(page) {
  await openMissing(page);
  await visible(byTestId(page, 'inventory-missing-total').filter({ hasText: facts.courier })).click();
  await button(page, 'inventory.every-carrier').waitFor();
  await rowOf(page, facts.screens).waitFor();
  await snap(page, 'by-carrier');
}

async function writtenOff(page) {
  await openMissing(page, '?kind=written-off');
  await rowOf(page, facts.settled).waitFor();
  await snap(page, 'written-off');
}

async function openDialog(page) {
  await openMissing(page);
  await rowOf(page, facts.screens)
    .getByRole('button', { name: t('inventory.settle') })
    .click();
  const dialog = dialogOf(page);
  await dialog.getByRole('status').waitFor();
  return dialog;
}

const locationPick = (dialog) => dialog.getByRole('combobox', { name: t('inventory.location'), exact: true });
const choose = (dialog, id) => dialog.getByRole('radio', { name: t(id), exact: true }).check();

async function dialog(page) {
  const opened = await openDialog(page);
  await button(opened, 'inventory.settle-save').click();
  await opened.getByText(t('inventory.settle-choose')).waitFor();
  await snap(page, 'dialog-asks');
  await choose(opened, 'inventory.outcome-restock');
  await opened.getByText(t('inventory.settle-choose')).waitFor({ state: 'detached' });
  await locationPick(opened)
    .filter({ hasText: t('inventory.location-origin') })
    .waitFor();
  await snap(page, 'dialog');
}

async function dialogLocation(page) {
  const opened = await openDialog(page);
  await choose(opened, 'inventory.outcome-restock');
  await locationPick(opened).click();
  await page.getByRole('option', { name: facts.depot, exact: true }).click();
  await locationPick(opened).filter({ hasText: facts.depot }).waitFor();
  await snap(page, 'dialog-location');
}

async function settleOneElsewhere(page) {
  const status = await page.evaluate(
    async ([origin, id, key]) => {
      const headers = { 'vendure-token': localStorage.getItem('vendure-selected-channel-token') ?? '' };
      const listed = await fetch(`${origin}/inventory/missing`, { credentials: 'include', headers });
      const { items } = await listed.json();
      const seen = items.find((item) => item.id === id).units;
      const answer = await fetch(`${origin}/inventory/missing/${id}/settle`, {
        method: 'POST',
        credentials: 'include',
        headers: { ...headers, 'content-type': 'application/json', 'idempotency-key': key },
        body: JSON.stringify({ from: 'missing', outcome: 'restock', quantity: 1, seen }),
      });
      return answer.status;
    },
    [new URL(base).origin, facts.units, randomUUID()],
  );
  if (status !== 200) fail(`a colleague's settlement answered ${status}`);
}

async function changed(page) {
  const opened = await openDialog(page);
  const before = await opened.getByRole('status').innerText();
  await choose(opened, 'inventory.outcome-written-off');
  await opened.getByLabel(t('inventory.settle-units')).fill('1');
  await opened.getByLabel(t('inventory.note')).fill(NOTE);
  await settleOneElsewhere(page);
  await button(opened, 'inventory.settle-save').click();
  await opened.getByText(t('inventory.code-missing-changed')).waitFor();
  await opened.getByRole('status').filter({ hasNotText: before }).waitFor();
  if ((await opened.getByLabel(t('inventory.note')).inputValue()) !== NOTE) fail('the note is lost');
  await snap(page, 'changed');
}

async function empty(page) {
  await openMissing(page);
  await page.getByText(t('inventory.no-missing-title')).waitFor();
  await snap(page, 'empty');
}

async function viewOnly(page) {
  await openMissing(page);
  await rowOf(page, facts.screens).waitFor();
  if ((await page.getByRole('button', { name: t('inventory.settle') }).count()) > 0) fail('a member may settle');
  if ((await page.getByText(t('inventory.col-value'), { exact: true }).count()) > 0) fail('a value shows');
  await snap(page, 'view-only');
}

async function noKey(page) {
  await page.goto(`${base}/inventory/missing`, { waitUntil: 'domcontentloaded' });
  await byTestId(page, 'shell-forbidden').locator('*').first().waitFor();
  await snap(page, 'no-key');
}

const RUNS = {
  owner: [
    [facts.owner, facts.demo, [list, byCarrier, writtenOff, dialog, dialogLocation, changed]],
    [facts.otherOwner, undefined, [empty]],
  ],
  'view-only': [[facts.member, facts.demo, [viewOnly]]],
  'no-key': [[facts.member, facts.demo, [noKey]]],
};

const browser = await chromium.launch();
try {
  for (const [email, channelToken, steps] of RUNS[group]) {
    const { page, context } = await signedIn(browser, { base, lang, vp, email, channelToken });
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
