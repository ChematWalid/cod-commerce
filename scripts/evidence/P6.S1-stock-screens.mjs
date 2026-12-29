/* global Buffer, process */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag, group] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };
const SHEET_SHELF = { 'ar-desktop': 40, 'ar-mobile': 41, 'en-desktop': 42, 'en-mobile': 43 };
const t = poCatalogue(lang, ['inventory']);
const q = `q=${encodeURIComponent(facts.product)}`;

const snap = (page, screen, options = {}) =>
  shoot(page, `stock-${screen}-${tag}`, lang, { outDir, idle: false, ...options });
const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const button = (scope, id) => visible(scope.getByRole('button', { name: t(id), exact: true }));
const rowOf = (page, size) => visible(byTestId(page, 'inventory-variant').filter({ hasText: size }));
const dialogOf = (page) => byTestId(page, 'inventory-dialog');
const beginning = (id) => t(id).split('{')[0].trim();

async function openJackets(page) {
  await open(page, `/inventory?${q}`);
  await rowOf(page, 'Green').waitFor();
  await byTestId(page, 'inventory-tiles').waitFor();
}

async function openMenu(page) {
  await openJackets(page);
  await rowOf(page, 'Green')
    .getByRole('button', { name: beginning('inventory.more-of') })
    .click();
}

async function list(page) {
  await open(page, '/inventory');
  await visible(byTestId(page, 'inventory-product')).waitFor();
  await byTestId(page, 'inventory-tiles').waitFor();
  await snap(page, 'list');
}

async function sizes(page) {
  await openJackets(page);
  await snap(page, 'sizes');
}

async function soldOut(page) {
  await open(page, '/inventory?status=out');
  await rowOf(page, 'Red').waitFor();
  await snap(page, 'sold-out');
}

async function noMatch(page) {
  await open(page, '/inventory?q=zzzz');
  await page.getByText(t('inventory.no-match-title')).waitFor();
  await byTestId(page, 'inventory-tiles').waitFor();
  await snap(page, 'no-match');
}

async function loading(page) {
  await page.route('**/inventory?*', (route) =>
    route.request().resourceType() === 'document' ? route.fallback() : undefined,
  );
  await open(page, '/inventory');
  await visible(page.getByRole('status').filter({ hasText: t('inventory.loading') })).waitFor();
  await byTestId(page, 'inventory-tiles').waitFor();
  await snap(page, 'loading');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
}

async function failed(page) {
  await page.route('**/inventory?*', (route) =>
    route.request().resourceType() === 'document' ? route.fallback() : route.fulfill({ status: 500, json: {} }),
  );
  await open(page, '/inventory');
  await button(page, 'inventory.retry').waitFor();
  await byTestId(page, 'inventory-tiles').waitFor();
  await snap(page, 'error');
  await page.unrouteAll({ behavior: 'wait' });
}

async function menu(page) {
  await openMenu(page);
  await page.getByRole('menuitem', { name: t('inventory.stop') }).waitFor();
  await snap(page, 'menu');
}

async function adjust(page) {
  await openJackets(page);
  await rowOf(page, 'Green')
    .getByRole('button', { name: beginning('inventory.adjust-of') })
    .click();
  const dialog = dialogOf(page);
  await dialog.getByLabel(t('inventory.units'), { exact: true }).fill('5');
  await snap(page, 'adjust');
}

async function switchWalletOff(scope) {
  const wallet = scope.getByRole('switch', { name: t('inventory.from-wallet'), exact: true });
  await wallet.click();
  if (await wallet.isChecked()) fail('the wallet switch stays on');
}

async function adjustPaid(page) {
  await openJackets(page);
  await rowOf(page, 'Blue')
    .getByRole('button', { name: beginning('inventory.adjust-of') })
    .click();
  await dialogOf(page).getByLabel(t('inventory.units'), { exact: true }).fill('5');
  await switchWalletOff(dialogOf(page));
  await snap(page, 'adjust-paid');
}

async function adjustRefused(page) {
  await openJackets(page);
  await rowOf(page, 'Red')
    .getByRole('button', { name: beginning('inventory.adjust-of') })
    .click();
  const dialog = dialogOf(page);
  await dialog.getByRole('combobox', { name: t('inventory.reason'), exact: true }).click();
  await page.getByRole('option', { name: t('inventory.reason-theft-or-loss'), exact: true }).click();
  await dialog.getByLabel(t('inventory.units'), { exact: true }).fill('5');
  await button(dialog, 'inventory.save').click();
  await dialog.getByText(t('inventory.code-not-enough-on-shelf')).waitFor();
  await snap(page, 'adjust-refused');
}

async function edit(page) {
  await openMenu(page);
  await page.getByRole('menuitem', { name: t('inventory.edit') }).click();
  await dialogOf(page).getByLabel(t('inventory.price')).fill('1.800');
  await button(dialogOf(page), 'inventory.save').click();
  await dialogOf(page).getByText(t('inventory.price-invalid')).waitFor();
  await snap(page, 'edit');
}

async function stop(page) {
  await openMenu(page);
  await page.getByRole('menuitem', { name: t('inventory.stop') }).click();
  await button(dialogOf(page), 'inventory.stop-confirm').waitFor();
  await snap(page, 'stop');
}

async function add(page) {
  await open(page, '/inventory?panel=add');
  const panel = byTestId(page, 'inventory-add');
  await panel.getByLabel(t('inventory.search-product')).fill(facts.product);
  const match = panel.getByRole('button', { name: facts.product });
  await match.waitFor();
  await snap(page, 'add-pick');
  await match.click();
  const all = panel.getByRole('group', { name: t('inventory.for-all') });
  await all.getByLabel(t('inventory.quantity')).fill('10');
  await all.getByLabel(t('inventory.price')).fill('1900');
  await button(all, 'inventory.apply-to-all').click();
  await snap(page, 'add');
  await switchWalletOff(panel);
  await snap(page, 'add-paid');
}

function sheetFile() {
  const { red, blue, green } = facts.variants;
  const lines = [`${green},,${SHEET_SHELF[tag]},,`, `${blue},,3,5,1800`, `${red},,1.000,,`, '999999999,,4,,'];
  const text = ['variant_id,sku,quantity,low_quantity,price', ...lines].join('\r\n');
  return { name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') };
}

async function sheet(page) {
  await open(page, '/inventory?panel=sheet');
  const panel = byTestId(page, 'inventory-sheet');
  await panel.getByLabel(t('inventory.sheet-file')).setInputFiles(sheetFile());
  await snap(page, 'sheet-upload');
  await page.route('**/uploads/**', (route) => route.abort('connectionfailed'), { times: 1 });
  await button(panel, 'inventory.sheet-check').click();
  await panel.getByText(t('inventory.error-upload-refused')).waitFor();
  await snap(page, 'sheet-not-sent');
  await button(panel, 'inventory.sheet-check').click();
  await button(panel, 'inventory.sheet-confirm').waitFor();
  await byTestId(panel, 'inventory-sheet-left-out').waitFor();
  await snap(page, 'sheet-preview');
  await page.route('**/inventory/imports/*/confirm', (route) => route.abort('connectionfailed'), { times: 1 });
  await button(panel, 'inventory.sheet-confirm').click();
  await button(panel, 'inventory.sheet-go-on').waitFor();
  await snap(page, 'sheet-stopped');
  await button(panel, 'inventory.sheet-go-on').click();
  await byTestId(panel, 'inventory-sheet-result').waitFor();
  await snap(page, 'sheet-result');
}

async function movements(page) {
  await open(page, '/inventory/movements');
  await visible(byTestId(page, 'inventory-movement')).waitFor();
  await snap(page, 'movements', { whole: false });
}

async function movementsOfOne(page) {
  await open(page, `/inventory/movements?variantId=${facts.variants.green}`);
  await visible(byTestId(page, 'inventory-movement').filter({ hasText: 'Torn sleeve' })).waitFor();
  await snap(page, 'movements-of-one');
}

async function movementsPaid(page) {
  await open(page, `/inventory/movements?variantId=${facts.variants.blue}`);
  await visible(byTestId(page, 'inventory-movement').filter({ hasText: t('inventory.already-paid') })).waitFor();
  await snap(page, 'movements-paid');
}

async function movementsNoMatch(page) {
  await open(page, '/inventory/movements?reason=promotion_or_gift&from=2020-01-01&to=2020-01-02');
  await page.getByText(t('inventory.no-match-title')).waitFor();
  await snap(page, 'movements-no-match');
}

async function chooseStore(page, subdomain) {
  const switcher = byTestId(page, 'merchant-store-switcher');
  await switcher.click();
  await page.getByRole('menuitem', { name: new RegExp(`${subdomain}$`) }).click();
  await switcher.getByText(subdomain, { exact: true }).waitFor();
}

async function empty(page) {
  await open(page, '/inventory');
  await chooseStore(page, facts.untouched);
  await page.getByText(t('inventory.empty-title')).waitFor();
  await byTestId(page, 'inventory-tiles').waitFor();
  await snap(page, 'empty');
}

async function movementsEmpty(page) {
  await open(page, '/inventory/movements');
  await page.getByText(t('inventory.no-movement-title')).waitFor();
  await snap(page, 'movements-empty');
}

async function viewOnly(page) {
  await openJackets(page);
  for (const id of ['inventory.add', 'inventory.sheet', 'inventory.export', 'inventory.adjust']) {
    if ((await page.getByRole('button', { name: t(id), exact: true }).count()) > 0) fail(`${id} shows without its key`);
  }
  if ((await page.getByText(t('inventory.col-price'), { exact: true }).count()) > 0)
    fail('a price shows without its key');
  await snap(page, 'view-only');
}

async function refused(page, path, screen) {
  await open(page, path);
  await byTestId(page, 'shell-forbidden').locator('*').first().waitFor();
  await snap(page, screen);
}

const noKey = (page) => refused(page, '/inventory', 'no-key');
const movementsNoKey = (page) => refused(page, '/inventory/movements', 'movements-no-key');

const OWNER_STEPS = [
  ...[list, sizes, soldOut, noMatch, loading, failed, menu, adjust, adjustPaid, adjustRefused, edit, stop, add, sheet],
  ...[movements, movementsOfOne, movementsPaid, movementsNoMatch],
];
const RUNS = {
  owner: [
    [facts.owner, facts.demo, OWNER_STEPS],
    [facts.otherOwner, undefined, [empty, movementsEmpty]],
  ],
  'view-only': [[facts.member, facts.demo, [viewOnly]]],
  'no-key': [[facts.member, facts.demo, [noKey, movementsNoKey]]],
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
