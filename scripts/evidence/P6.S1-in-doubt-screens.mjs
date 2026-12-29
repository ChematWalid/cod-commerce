/* global process */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag, group] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };
const t = poCatalogue(lang, ['carriers']);

const snap = (page, screen) => shoot(page, `doubt-${screen}-${tag}`, lang, { outDir, idle: false });
const button = (scope, id) => scope.getByRole('button', { name: t(id), exact: true });

async function noticeOf(page, key) {
  await page.goto(`${base}/cod-orders/${facts.orders[key]}`, { waitUntil: 'domcontentloaded' });
  const notice = visible(byTestId(page, 'carriers-parcel-doubt'));
  await notice.waitFor();
  await visible(byTestId(page, 'order-detail-items-table')).waitFor();
  return notice;
}

async function choices(page) {
  const notice = await noticeOf(page, 'unsure');
  for (const id of ['carriers.doubt-never-sent', 'carriers.doubt-has-it', 'carriers.dispatch-resend']) {
    await button(notice, id).waitFor();
  }
  await snap(page, 'choices');
}

async function answering(page, answerId, titleId) {
  await button(await noticeOf(page, 'unsure'), answerId).click();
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
  const notice = await noticeOf(page, 'foundlate');
  await notice.getByText('ELO-SYN-FOUND').waitFor();
  await button(notice, 'carriers.doubt-has-it').waitFor();
  await snap(page, 'found');
}

async function withoutTheKey(page) {
  const notice = await noticeOf(page, 'unsure');
  await notice.getByText(t('carriers.doubt-needs-permission'), { exact: true }).waitFor();
  if ((await button(notice, 'carriers.doubt-never-sent').count()) > 0) fail('a member without the key can answer');
  await snap(page, 'no-key');
}

const RUNS = {
  owner: [facts.owner, [choices, neverSent, carrierHasIt, found]],
  member: [facts.member, [withoutTheKey]],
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
