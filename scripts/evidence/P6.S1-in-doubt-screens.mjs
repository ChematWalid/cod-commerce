/* global process */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag, group] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };
const t = poCatalogue(lang, ['carriers', 'order-ops']);

const snap = (page, screen) => shoot(page, `doubt-${screen}-${tag}`, lang, { outDir, idle: false });
const button = (scope, id) => scope.getByRole('button', { name: t(id), exact: true });

async function noticeOf(page, orderId) {
  await page.goto(`${base}/cod-orders/${orderId}`, { waitUntil: 'domcontentloaded' });
  const notice = visible(byTestId(page, 'carriers-parcel-doubt'));
  await notice.waitFor();
  await visible(byTestId(page, 'order-detail-items-table')).waitFor();
  return notice;
}

async function choices(page) {
  const notice = await noticeOf(page, facts.orders.unsure);
  for (const id of ['carriers.doubt-never-sent', 'carriers.doubt-has-it', 'carriers.dispatch-resend']) {
    await button(notice, id).waitFor();
  }
  await snap(page, 'choices');
}

async function answering(page, answerId, titleId) {
  await button(await noticeOf(page, facts.orders.unsure), answerId).click();
  const dialog = page.getByRole('dialog', { name: t(titleId), exact: true });
  await dialog.waitFor();
  return dialog;
}

async function neverSent(page) {
  await answering(page, 'carriers.doubt-never-sent', 'carriers.doubt-never-sent-title');
  await snap(page, 'never-sent');
}

async function carrierHasIt(page) {
  const dialog = await answering(page, 'carriers.doubt-has-it', 'carriers.doubt-has-it-title');
  await button(dialog, 'carriers.doubt-has-it').click();
  await dialog.getByText(t('carriers.doubt-number-missing'), { exact: true }).waitFor();
  await snap(page, 'has-it');
}

async function found(page) {
  const notice = await noticeOf(page, facts.orders.foundlate);
  await notice.getByText('ELO-SYN-FOUND').waitFor();
  await button(notice, 'carriers.doubt-has-it').waitFor();
  await snap(page, 'found');
}

async function withoutTheKey(page) {
  const notice = await noticeOf(page, facts.orders.unsure);
  await notice.getByText(t('carriers.doubt-needs-permission'), { exact: true }).waitFor();
  if ((await button(notice, 'carriers.doubt-never-sent').count()) > 0) fail('a member without the key can answer');
  await snap(page, 'no-key');
}

async function cancelling(page, titleId, orderId = facts.orders.unsure) {
  await noticeOf(page, orderId);
  await byTestId(page, 'order-detail-more-actions').click();
  await page.getByRole('menuitem', { name: t('order-ops.action-cancel'), exact: true }).click();
  const dialog = page.getByRole('dialog', { name: t(titleId), exact: true });
  await dialog.waitFor();
  return dialog;
}

async function cancelQuestion(page) {
  const dialog = await cancelling(page, 'carriers.cancel-question-title');
  await button(dialog, 'carriers.cancel-question-yes').waitFor();
  await snap(page, 'cancel-question');
}

async function cancelForm(page) {
  const dialog = await cancelling(page, 'carriers.cancel-question-title');
  await dialog.getByTestId('carriers-cancel-never-sent').click();
  await byTestId(page, 'order-detail-cancel-dialog').waitFor();
  await snap(page, 'cancel-form');
}

async function cancelShipped(page) {
  const question = await cancelling(page, 'carriers.cancel-question-title', facts.orders.sent[tag]);
  await button(question, 'carriers.cancel-question-yes').click();
  const answer = page.getByRole('dialog', { name: t('carriers.doubt-has-it-title'), exact: true });
  await answer.getByRole('textbox', { name: t('carriers.shipment-tracking-number') }).fill(`ELO-SYN-${tag}`);
  await button(answer, 'carriers.doubt-has-it').click();
  const shipped = page.getByRole('dialog', { name: t('carriers.cancel-shipped-title'), exact: true });
  await shipped.getByText(t('carriers.cancel-shipped-take-back'), { exact: true }).waitFor();
  await visible(byTestId(page, 'carriers-parcel-doubt')).waitFor({ state: 'detached' });
  await snap(page, 'cancel-shipped');
}

async function cancelNeedsAnswer(page) {
  await cancelling(page, 'carriers.cancel-needs-answer-title');
  await snap(page, 'cancel-needs-answer');
}

async function filter(page) {
  await page.goto(`${base}/cod-orders?tab=all&parcel=in-doubt`, { waitUntil: 'domcontentloaded' });
  await visible(byTestId(page, 'order-ops-filter-chip')).waitFor();
  await visible(byTestId(page, 'order-ops-order-row')).waitFor();
  await snap(page, 'filter');
}

async function stock(page) {
  await page.goto(`${base}/inventory?q=${encodeURIComponent('Synthetic lamp')}`, { waitUntil: 'domcontentloaded' });
  await visible(byTestId(page, 'inventory-units-in-doubt')).waitFor();
  await snap(page, 'stock');
}

const RUNS = {
  owner: [
    facts.owner,
    [choices, neverSent, carrierHasIt, found, cancelQuestion, cancelForm, filter, stock, cancelShipped],
  ],
  member: [facts.member, [withoutTheKey, cancelNeedsAnswer]],
};

const browser = await chromium.launch();
try {
  const [email, steps] = RUNS[group];
  const { page, context } = await signedIn(browser, { base, lang, vp, email, channelToken: facts.channelToken });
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
