/* global process */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, loaded, poCatalogue, shoot, visible, walkScreens } from './lib/dashboard-shots.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
if (!base || !outDir || !factsFile || !tag)
  throw new Error('usage: P6.S4-prices-screens.mjs <dashboard-url> <out-dir> <facts.json> <ar|en>-<desktop|mobile>');
mkdirSync(outDir, { recursive: true });
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang] = tag.split('-');
const t = poCatalogue(lang, ['inventory', 'profit']);

const row = (page) => visible(byTestId(page, 'inventory-unpriced'));

async function snap(page, name) {
  await loaded(page);
  await shoot(page, `prices-${name}-${tag}`, lang, { outDir, idle: false });
}

async function openList(page) {
  await page.goto(`${base}/inventory/buy-prices`, { waitUntil: 'domcontentloaded' });
}

async function missing(page) {
  await openList(page);
  await row(page).waitFor();
  await snap(page, 'missing');
}

async function fromReport(page) {
  await page.goto(`${base}/finance?days=today`, { waitUntil: 'domcontentloaded' });
  await visible(page.getByText(t('profit.add-buy-prices'), { exact: true })).click();
  await row(page).waitFor();
  await snap(page, 'from-report');
}

async function fill(page) {
  await openList(page);
  await row(page).getByRole('button').click();
  await visible(page.getByText(t('inventory.fill-save'), { exact: true })).waitFor();
  await snap(page, 'fill');
}

async function empty(page) {
  await openList(page);
  await visible(page.getByText(t('inventory.no-unpriced-title'), { exact: true })).waitFor();
  await snap(page, 'empty');
}

async function noPermission(page) {
  await openList(page);
  await byTestId(page, 'shell-forbidden').locator('*').first().waitFor();
  await snap(page, 'no-permission');
}

await walkScreens(
  [
    [facts.owner, facts.channelToken, { missing, fromReport, fill }],
    [facts.otherOwner, facts.otherChannelToken, { empty }],
    [facts.member, facts.channelToken, { noPermission }],
  ],
  { base, tag },
);
