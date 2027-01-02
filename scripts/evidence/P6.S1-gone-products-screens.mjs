/* global process */
import { readFileSync } from 'node:fs';
import { byTestId, poCatalogue, shoot, visible, walkScreens } from './lib/dashboard-shots.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang] = tag.split('-');
const t = poCatalogue(lang, ['order-ops']);
const OTHER_PHONE = '0555040006';
const [ORAN, ORAN_TOWN] = ['31', '3101'];

const snap = (page, screen) => shoot(page, `gone-product-${screen}-${tag}`, lang, { outDir, idle: false });
const open = async (page) => {
  await page.goto(`${base}/cod-orders/${facts.order}/edit`, { waitUntil: 'domcontentloaded' });
  await byTestId(page, 'order-form-lines-list').waitFor();
};
const lineOf = (page) => byTestId(page, 'order-form-lines-list').getByRole('listitem').filter({ hasText: facts.coat });
const canSave = (page) => byTestId(page, 'order-form-submit').and(page.locator(':enabled')).waitFor();

async function kept(page) {
  await open(page);
  await page.getByRole('textbox', { name: t('order-ops.form-phone') }).fill(OTHER_PHONE);
  await visible(byTestId(page, 'order-form-no-price-today')).waitFor();
  await canSave(page);
  await snap(page, 'kept');
}

async function refused(page) {
  await open(page);
  await lineOf(page)
    .getByRole('button', { name: t('order-ops.form-quantity-more'), exact: true })
    .click();
  await lineOf(page).getByText(t('order-ops.form-line-unavailable')).waitFor();
  await snap(page, 'one-more-refused');
}

async function unserved(page) {
  await open(page);
  await page.getByLabel(t('order-ops.form-wilaya'), { exact: true }).selectOption(ORAN);
  await page.getByLabel(t('order-ops.form-commune'), { exact: true }).selectOption(ORAN_TOWN);
  await page.getByRole('alert').getByText(t('order-ops.delivery-unavailable')).waitFor();
  await snap(page, 'unserved');
}

async function takenOut(page) {
  await open(page);
  await lineOf(page)
    .getByRole('button', { name: t('order-ops.form-line-remove') })
    .click();
  await visible(byTestId(page, 'order-form-no-price-today')).waitFor();
  await canSave(page);
  await snap(page, 'taken-out');
}

await walkScreens([[facts.owner, facts.channelToken, { kept, refused, unserved, takenOut }]], { base, tag });
