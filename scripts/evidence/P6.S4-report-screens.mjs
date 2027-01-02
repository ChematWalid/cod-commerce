/* global process */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, loaded, poCatalogue, shoot, visible, walkScreens } from './lib/dashboard-shots.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
if (!base || !outDir || !factsFile || !tag)
  throw new Error('usage: P6.S4-report-screens.mjs <dashboard-url> <out-dir> <facts.json> <ar|en>-<desktop|mobile>');
mkdirSync(outDir, { recursive: true });
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang] = tag.split('-');
const t = poCatalogue(lang, ['profit']);

const open = (page, query = '') => page.goto(`${base}/finance${query}`, { waitUntil: 'domcontentloaded' });
const between = (from, to) => `?days=custom&from=${from}&to=${to}`;

async function snap(page, name) {
  await loaded(page);
  await shoot(page, `${name}-${tag}`, lang, { outDir, idle: false });
}

async function openReport(page, query) {
  await open(page, query);
  await byTestId(page, 'profit-net').waitFor();
  await loaded(page);
}

const reportAt = (query, name) =>
  async function report(page) {
    await openReport(page, query);
    await snap(page, name);
  };

async function everyPart(page) {
  await openReport(page);
  const groups = byTestId(page, 'profit-group').locator('summary');
  for (let at = 0; at < (await groups.count()); at += 1) await groups.nth(at).click();
  await page.getByText(t('profit.see-numbers'), { exact: true }).click();
  await snap(page, 'report-parts');
}

async function changedSince(page) {
  await openReport(page, '?days=last-month');
  await byTestId(page, 'profit-net').locator('xpath=..').getByRole('button').click();
  await visible(byTestId(page, 'profit-change')).waitFor();
  await snap(page, 'report-changed-since');
}

async function chooseDays(page) {
  await open(page, '?days=custom');
  await page.getByText(t('profit.days-invalid'), { exact: true }).waitFor();
  await snap(page, 'report-choose-days');
}

async function noPermission(page) {
  await open(page);
  await byTestId(page, 'shell-forbidden').locator('*').first().waitFor();
  await snap(page, 'report-no-permission');
}

await walkScreens(
  [
    [
      facts.owner,
      facts.channelToken,
      {
        report: reportAt('', 'report'),
        everyPart,
        oneStore: reportAt(`?store=%22${facts.store}%22`, 'report-one-store'),
        oneDay: reportAt(between(facts.earlyDay, facts.earlyDay), 'report-one-day'),
        weeks: reportAt(between(facts.longAgo, facts.today), 'report-weeks'),
        ...{ changedSince, chooseDays },
      },
    ],
    [facts.otherOwner, facts.otherChannelToken, { empty: reportAt('', 'report-empty') }],
    [facts.member, facts.channelToken, { noPermission }],
  ],
  { base, tag },
);
