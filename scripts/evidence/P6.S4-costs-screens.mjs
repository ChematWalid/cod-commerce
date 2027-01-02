/* global process */
import { mkdirSync, readFileSync } from 'node:fs';
import { fail } from './lib/p3-s4-browser.mjs';
import { byTestId, loaded, poCatalogue, shoot, visible, walkScreens } from './lib/dashboard-shots.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
if (!base || !outDir || !factsFile || !tag)
  throw new Error('usage: P6.S4-costs-screens.mjs <dashboard-url> <out-dir> <facts.json> <ar|en>-<desktop|mobile>');
mkdirSync(outDir, { recursive: true });
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang] = tag.split('-');
const t = poCatalogue(lang, ['finance']);
const RENT_LABEL = { ar: 'الإيجار', en: 'Rent' };

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const openTab = (page, address) => open(page, `/finance/costs?tab=${address}`);
const dialogOf = (page) => byTestId(page, 'finance-dialog');
const rowOf = (page, testId, text) => visible(byTestId(page, testId).filter({ hasText: text }));
const button = (scope, id) => visible(scope.getByRole('button', { name: t(id) }));

async function snap(page, name) {
  await loaded(page);
  await shoot(page, `${name}-${tag}`, lang, { outDir, idle: false });
}

async function choose(page, fieldId, option) {
  await dialogOf(page)
    .getByRole('combobox', { name: t(fieldId), exact: true })
    .click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

const tabWith = (address, testId, name) =>
  async function tab(page) {
    await openTab(page, address);
    await visible(byTestId(page, testId)).waitFor();
    await snap(page, name);
  };

const emptyTab = (address, textId, name) =>
  async function empty(page) {
    await openTab(page, address);
    await visible(page.getByText(t(textId), { exact: true })).waitFor();
    await snap(page, name);
  };

async function withoutWallet(page) {
  await open(page, `/finance/wallets?days=30`);
  await visible(page.getByRole('link', { name: t('finance.see-these-costs') })).click();
  await rowOf(page, 'finance-cost', 'Studio insurance').waitFor();
  if (await rowOf(page, 'finance-cost', 'Shop rent').count()) fail('a cost with a wallet is among those without one');
  await snap(page, 'costs-without-wallet');
}

async function history(page) {
  await openTab(page, 'costs');
  await rowOf(page, 'finance-cost', 'Shop rent')
    .getByRole('button', { name: /Shop rent/ })
    .click();
  await page.getByRole('menuitem', { name: t('finance.cost-history'), exact: true }).click();
  await page.getByRole('heading', { name: /Shop rent/ }).waitFor();
  await rowOf(page, 'finance-cost-entry', 'Shop rent').waitFor();
  await snap(page, 'costs-history');
}

async function pickProduct(page) {
  await openTab(page, 'costs&add=cost');
  await button(dialogOf(page), 'finance.choose-product').click();
  await dialogOf(page)
    .getByRole('searchbox', { name: t('finance.search-product') })
    .fill('sandals');
  await dialogOf(page)
    .getByRole('button', { name: /Synthetic scarf/ })
    .waitFor({ state: 'detached' });
  await dialogOf(page)
    .getByRole('button', { name: /Synthetic sandals/ })
    .waitFor();
  await snap(page, 'costs-pick-product');
}

async function addCost(page) {
  await openTab(page, 'costs&add=cost');
  await dialogOf(page).waitFor();
  await choose(page, 'finance.category', RENT_LABEL[lang]);
  await dialogOf(page).getByLabel(t('finance.cost-name')).fill('Storage rent');
  await dialogOf(page).getByLabel(t('finance.amount'), { exact: true }).fill('15000');
  await choose(page, 'finance.how-often', t('finance.schedule-monthly'));
  await dialogOf(page).getByRole('status').filter({ hasText: /./ }).waitFor();
  await snap(page, 'costs-add');
}

async function correctCost(page) {
  await openTab(page, 'costs');
  await button(rowOf(page, 'finance-cost-entry', 'Shop rent'), 'finance.correct').click();
  await dialogOf(page).getByLabel(t('finance.really-was')).fill('19000');
  await snap(page, 'costs-correct');
}

async function salaryMonth(page) {
  await openTab(page, 'costs');
  await button(rowOf(page, 'finance-cost-entry', t('finance.salaries')), 'finance.see-payments').click();
  await visible(byTestId(page, 'finance-salary-payment')).waitFor();
  await snap(page, 'costs-salary-month');
}

async function rateNeeded(page) {
  await openTab(page, 'ad-spend');
  await button(page, 'finance.record-ad-spend').click();
  await choose(page, 'finance.currency', t('finance.currency-eur'));
  await dialogOf(page).getByLabel(t('finance.amount'), { exact: true }).fill('40.50');
  await button(dialogOf(page), 'finance.record-ad-spend').click();
  await visible(dialogOf(page).getByRole('alert')).waitFor();
  await snap(page, 'costs-ad-spend-add');
}

async function addRate(page) {
  await openTab(page, 'rates');
  await button(page, 'finance.set-rate').click();
  await dialogOf(page).waitFor();
  await snap(page, 'costs-rate-add');
}

async function noPermission(page) {
  await open(page, '/finance/costs');
  await byTestId(page, 'shell-forbidden').locator('*').first().waitFor();
  await snap(page, 'costs-no-permission');
}

await walkScreens(
  [
    [
      facts.owner,
      facts.channelToken,
      {
        costs: tabWith('costs', 'finance-cost-entry', 'costs-tab'),
        ...{ withoutWallet, history, pickProduct, addCost, correctCost, salaryMonth },
        adSpend: tabWith('ad-spend', 'finance-ad-spend', 'costs-ad-spend'),
        rateNeeded,
        rates: tabWith('rates', 'finance-rate', 'costs-rates'),
        addRate,
      },
    ],
    [
      facts.otherOwner,
      facts.otherChannelToken,
      {
        costsEmpty: emptyTab('costs', 'finance.costs-empty', 'costs-empty'),
        adSpendEmpty: emptyTab('ad-spend', 'finance.ad-spend-empty', 'costs-ad-spend-empty'),
        ratesEmpty: emptyTab('rates', 'finance.rates-empty', 'costs-rates-empty'),
      },
    ],
    [facts.member, facts.channelToken, { noPermission }],
  ],
  { base, tag },
);
