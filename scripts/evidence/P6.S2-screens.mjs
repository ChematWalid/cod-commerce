/* global Buffer, process */
import { readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [base, outDir, factsFile, tag, group] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const PHONE = { width: 390, height: 844 };
const t = poCatalogue(lang, ['inventory', 'returns', 'carriers', 'order-ops']);
const stockQuery = `q=${encodeURIComponent(facts.product)}`;

const snap = (page, screen, options = {}) =>
  shoot(page, `places-${screen}-${tag}`, lang, { outDir, idle: false, ...options });
const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const button = (scope, id) => visible(scope.getByRole('button', { name: t(id), exact: true }));
const beginning = (id) => t(id).split('{')[0].trim();
const dialogOf = (page) => byTestId(page, 'inventory-dialog');
const sizeOf = (page, size) => visible(byTestId(page, 'inventory-variant').filter({ hasText: size }));
const locationRow = (page, name) => visible(byTestId(page, 'inventory-location').filter({ hasText: name }));
const places = (page) => byTestId(page, 'inventory-place');
const locationsPath = () => `/stores/${facts.storeId}/settings/locations`;

async function openStock(page) {
  await open(page, `/inventory?${stockQuery}`);
  await sizeOf(page, 'Red').waitFor();
  await byTestId(page, 'inventory-tiles').waitFor();
}

async function sizes(page) {
  await openStock(page);
  await visible(places(page)).waitFor();
  await snap(page, 'sizes');
}

async function openSizeMenu(page) {
  await openStock(page);
  await sizeOf(page, 'Red')
    .getByRole('button', { name: beginning('inventory.more-of') })
    .click();
}

async function sizeMenu(page) {
  await openSizeMenu(page);
  await page.getByRole('menuitem', { name: t('inventory.transfer') }).waitFor();
  await snap(page, 'size-menu');
}

async function openTransfer(page) {
  await openSizeMenu(page);
  await page.getByRole('menuitem', { name: t('inventory.transfer') }).click();
  await button(dialogOf(page), 'inventory.transfer').waitFor();
}

async function transfer(page) {
  await openTransfer(page);
  await dialogOf(page).getByLabel(t('inventory.transfer-units'), { exact: true }).fill('2');
  await snap(page, 'transfer');
}

async function transferInvalid(page) {
  await openTransfer(page);
  await button(dialogOf(page), 'inventory.transfer').click();
  await dialogOf(page).getByText(t('inventory.transfer-invalid')).waitFor();
  await snap(page, 'transfer-invalid');
}

const locationPick = (scope) => scope.getByRole('combobox', { name: t('inventory.location'), exact: true });

async function openAdjust(page) {
  await sizeOf(page, 'Red')
    .getByRole('button', { name: beginning('inventory.adjust-of') })
    .click();
  await button(dialogOf(page), 'inventory.save').waitFor();
}

async function openAdd(page) {
  await open(page, '/inventory?panel=add');
  return byTestId(page, 'inventory-add');
}

async function pickProduct(panel, title) {
  await panel.getByLabel(t('inventory.search-product')).fill(title);
  await panel.getByRole('button', { name: title }).click();
  await panel.getByLabel(t('inventory.quantity')).first().waitFor();
}

async function locationSent(page, path, submit) {
  let body;
  await page.route(path, (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ status: 500, json: {} });
  });
  const answered = page.waitForResponse(path);
  await submit.click();
  await answered;
  await page.unrouteAll({ behavior: 'wait' });
  return body?.locationId;
}

async function adjustAtLocation(page) {
  await openStock(page);
  await openAdjust(page);
  const dialog = dialogOf(page);
  await locationPick(dialog).click();
  await page.getByRole('option', { name: facts.depotName }).click();
  await dialog.getByLabel(t('inventory.units'), { exact: true }).fill('1');
  await dialog.getByText(t('inventory.shelf-after')).waitFor();
  await snap(page, 'adjust');
  const sent = await locationSent(page, '**/inventory/adjust/*', button(dialog, 'inventory.save'));
  if (sent !== facts.depot) fail(`the adjustment is sent to ${sent}`);
}

async function addAtLocation(page) {
  const panel = await openAdd(page);
  await pickProduct(panel, facts.product);
  await locationPick(panel).waitFor();
  await panel.getByRole('group', { name: /Red/ }).getByLabel(t('inventory.quantity')).fill('3');
  await snap(page, 'add-stock');
  const sent = await locationSent(page, '**/inventory/batch', button(panel, 'inventory.add'));
  if (sent !== facts.shop) fail(`the added stock is sent to ${sent}, not the default`);
}

async function oneAdjust(page) {
  await open(page, `/inventory?q=${encodeURIComponent(facts.oneProduct)}`);
  await visible(byTestId(page, 'inventory-variant'))
    .getByRole('button', { name: beginning('inventory.adjust-of') })
    .click();
  const dialog = dialogOf(page);
  await dialog.getByLabel(t('inventory.units'), { exact: true }).fill('1');
  await page.waitForLoadState('networkidle');
  if ((await locationPick(dialog).count()) > 0) fail('a one-location store is asked for a location');
  await snap(page, 'one-adjust');
}

async function oneAdd(page) {
  const panel = await openAdd(page);
  await pickProduct(panel, facts.oneProduct);
  await page.waitForLoadState('networkidle');
  if ((await locationPick(panel).count()) > 0) fail('a one-location store is asked for a location');
  await snap(page, 'one-add-stock');
}

async function openMovements(page, search) {
  await open(page, `/inventory/movements${search}`);
  await visible(byTestId(page, 'inventory-movement')).waitFor();
}

async function movements(page) {
  await openMovements(page, '');
  await snap(page, 'movements', { whole: false });
}

async function movementsClosed(page) {
  await openMovements(page, `?variantId=${facts.red}`);
  await visible(byTestId(page, 'inventory-movement').filter({ hasText: facts.hub })).waitFor();
  await snap(page, 'movements-closed');
}

async function movementsAtDepot(page) {
  await openMovements(page, `?locationId=${facts.depot}`);
  await snap(page, 'movements-location');
}

function sheetFile() {
  const lines = [`${facts.blue},${facts.depotName},5`, `${facts.red},${facts.shopName},1`, `${facts.red},Nowhere,4`];
  const text = ['variant_id,location,quantity', ...lines].join('\r\n');
  return { name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') };
}

async function sheetReview(page) {
  await open(page, '/inventory?panel=sheet');
  const panel = byTestId(page, 'inventory-sheet');
  await panel.getByLabel(t('inventory.sheet-file')).setInputFiles(sheetFile());
  await button(panel, 'inventory.sheet-check').click();
  await button(panel, 'inventory.sheet-confirm').waitFor();
  await byTestId(panel, 'inventory-sheet-left-out').waitFor();
  await snap(page, 'sheet-review');
}

async function openLocations(page) {
  await open(page, locationsPath());
  await locationRow(page, facts.depotName).waitFor();
}

async function locations(page) {
  await openLocations(page);
  await snap(page, 'locations');
}

const isLocationRead = (route) => route.request().resourceType() !== 'document';

async function locationsLoading(page) {
  await page.route('**/inventory/locations', (route) => (isLocationRead(route) ? undefined : route.fallback()));
  await open(page, locationsPath());
  await visible(page.getByRole('status').filter({ hasText: t('inventory.loading') })).waitFor();
  await snap(page, 'locations-loading');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
}

async function locationsError(page) {
  await page.route('**/inventory/locations', (route) =>
    isLocationRead(route) ? route.fulfill({ status: 500, json: {} }) : route.fallback(),
  );
  await open(page, locationsPath());
  await button(page, 'inventory.retry').waitFor();
  await snap(page, 'locations-error');
  await page.unrouteAll({ behavior: 'wait' });
}

async function addLocation(page) {
  await openLocations(page);
  await button(page, 'inventory.location-add').click();
  await button(dialogOf(page), 'inventory.save').click();
  await dialogOf(page).getByText(t('inventory.location-name-needed')).waitFor();
  await snap(page, 'add');
}

async function editLocation(page) {
  await openLocations(page);
  await locationRow(page, facts.depotName)
    .getByRole('button', { name: beginning('inventory.location-edit-of') })
    .click();
  await button(dialogOf(page), 'inventory.save').waitFor();
  await snap(page, 'edit');
}

async function openRowMenu(page, name) {
  await openLocations(page);
  await locationRow(page, name)
    .getByRole('button', { name: beginning('inventory.more-of') })
    .click();
}

async function rowMenu(page) {
  await openRowMenu(page, facts.depotName);
  await page.getByRole('menuitem', { name: t('inventory.location-close') }).waitFor();
  await snap(page, 'row-menu');
}

async function openAction(page, name, actionId) {
  await openRowMenu(page, name);
  await page.getByRole('menuitem', { name: t(actionId) }).click();
  await button(dialogOf(page), actionId).waitFor();
}

async function makeDefault(page) {
  await openAction(page, facts.depotName, 'inventory.location-make-default');
  await snap(page, 'default');
}

async function close(page) {
  await openAction(page, facts.depotName, 'inventory.location-close');
  await snap(page, 'close');
  await button(dialogOf(page), 'inventory.location-close').click();
  await dialogOf(page).getByText(t('inventory.code-location-holds-stock')).waitFor();
  await snap(page, 'close-refused');
}

async function reopen(page) {
  await openAction(page, facts.hub, 'inventory.location-reopen');
  await snap(page, 'reopen');
}

async function consolidate(page) {
  await openAction(page, facts.depotName, 'inventory.location-consolidate');
  await snap(page, 'consolidate');
  const second = Promise.withResolvers();
  let steps = 0;
  await page.route('**/inventory/locations/consolidate', (route) => {
    steps += 1;
    return steps === 1 ? route.fulfill({ status: 200, json: { left: 2 } }) : second.resolve(route);
  });
  await button(dialogOf(page), 'inventory.location-consolidate').click();
  await dialogOf(page).locator('[aria-live="polite"]').getByText('2').waitFor();
  await snap(page, 'consolidate-left');
  await (await second.promise).abort();
  await page.unrouteAll({ behavior: 'wait' });
}

async function openDispatch(page) {
  await open(page, `/cod-orders/${facts.short.id}`);
  await byTestId(page, 'order-ops-detail-dispatch').click();
  const dialog = byTestId(page, 'carriers-dispatch');
  const agent = dialog.locator('li').filter({ hasText: facts.short.number }).first().getByRole('combobox');
  await agent.click();
  await page.getByRole('option', { name: facts.account }).click();
  return dialog;
}

async function sentBody(page, pick) {
  const dialog = await openDispatch(page);
  if (pick !== undefined) {
    await dialog.getByRole('combobox', { name: t('carriers.dispatch-origin') }).click();
    await page.getByRole('option', { name: pick }).click();
  }
  let body;
  await page.route('**/orders/dispatch', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ status: 500, json: {} });
  });
  const answered = page.waitForResponse('**/orders/dispatch');
  await button(dialog, 'carriers.dispatch-submit').click();
  await answered;
  await page.unrouteAll({ behavior: 'wait' });
  return body;
}

async function dispatchOrigin(page) {
  const unpicked = await sentBody(page);
  if (unpicked === undefined || 'locationId' in unpicked) fail('a location is sent although none was picked');
  const picked = await sentBody(page, facts.depotName);
  if (picked?.locationId !== facts.depot) fail(`the picked location is not sent: ${picked?.locationId}`);
  const dialog = await openDispatch(page);
  await dialog.getByRole('combobox', { name: t('carriers.dispatch-origin') }).waitFor();
  await snap(page, 'dispatch');
  await button(dialog, 'carriers.dispatch-submit').click();
  await visible(dialog.getByText(t('carriers.reason-location-short'))).waitFor();
  await snap(page, 'dispatch-short');
}

async function returnLocation(page) {
  await open(page, `/tracking/returns?returnId=${facts.returnId}`);
  const dialog = byTestId(page, 'returns-dialog');
  await dialog.getByText(t('returns.location-hint')).waitFor();
  await snap(page, 'return');
}

async function viewOnly(page) {
  await openLocations(page);
  for (const id of ['inventory.location-add', 'inventory.location-edit']) {
    if ((await page.getByRole('button', { name: t(id), exact: true }).count()) > 0) fail(`${id} shows without its key`);
  }
  await snap(page, 'view-only');
}

async function noKeyLocations(page) {
  await open(page, locationsPath());
  await byTestId(page, 'shell-forbidden').locator('*').first().waitFor();
  await snap(page, 'no-key');
}

async function noKeyStock(page) {
  await openStock(page);
  if ((await places(page).count()) > 0) fail('the places show without the key');
  await snap(page, 'no-key-sizes');
}

async function noKeyMovements(page) {
  await openMovements(page, `?variantId=${facts.red}`);
  if ((await page.getByText(t('inventory.location-any'), { exact: true }).count()) > 0)
    fail('the location filter shows without the key');
  await snap(page, 'no-key-movements');
}

async function oneLocations(page) {
  await open(page, `/stores/${facts.oneStoreId}/settings/locations`);
  await visible(byTestId(page, 'inventory-location')).waitFor();
  await snap(page, 'one-locations');
}

async function oneStock(page) {
  await open(page, `/inventory?q=${encodeURIComponent(facts.oneProduct)}`);
  await visible(byTestId(page, 'inventory-variant')).waitFor();
  await byTestId(page, 'inventory-tiles').waitFor();
  if ((await places(page).count()) > 0) fail('a one-location store shows places');
  await snap(page, 'one-sizes');
}

async function oneMovements(page) {
  await openMovements(page, '');
  if ((await page.getByText(t('inventory.location-any'), { exact: true }).count()) > 0)
    fail('a one-location store shows the location filter');
  await snap(page, 'one-movements');
}

const RUNS = {
  owner: [
    facts.owner,
    facts.channelToken,
    [
      ...[sizes, sizeMenu, transfer, transferInvalid, movements, movementsClosed, movementsAtDepot, sheetReview],
      ...[locations, locationsLoading, locationsError, addLocation, editLocation, rowMenu, makeDefault, close, reopen],
      ...[consolidate, dispatchOrigin, returnLocation, adjustAtLocation, addAtLocation],
    ],
  ],
  'one-location': [facts.owner, facts.oneChannelToken, [oneLocations, oneStock, oneMovements, oneAdjust, oneAdd]],
  'view-only': [facts.member, facts.channelToken, [viewOnly]],
  'no-key': [facts.member, facts.channelToken, [noKeyLocations, noKeyStock, noKeyMovements]],
};

const [email, channelToken, steps] = RUNS[group];
const browser = await chromium.launch();
try {
  const { page, context } = await signedIn(browser, { base, lang, vp, email, channelToken });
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
