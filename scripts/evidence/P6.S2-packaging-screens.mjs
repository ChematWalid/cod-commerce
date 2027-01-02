import { byTestId, visible } from './lib/dashboard-shots.mjs';
import {
  afterFailedLoad,
  beginning,
  button,
  dialogOf,
  facts,
  open,
  openForbidden,
  openMenuOf,
  openMovements,
  runGroup,
  shotsNamed,
  t,
  whileLoading,
} from './lib/inventory-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const LIST = { api: '**/inventory/packages', path: '/inventory/packaging' };
const MORE_THAN_ON_SHELF = '9999';
const SENT = '?reason=order_dispatched';

const snap = shotsNamed('packaging');
const packaging = (page, name) => visible(byTestId(page, 'inventory-package').filter({ hasText: name }));
const movementOf = (page, name) => byTestId(page, 'inventory-movement').filter({ hasText: name });
const field = (page, id) => dialogOf(page).getByLabel(t(id), { exact: true });

async function openList(page) {
  await open(page, LIST.path);
  await packaging(page, facts.boxName).waitFor();
}

async function list(page) {
  await openList(page);
  await packaging(page, facts.giftName).getByText(t('inventory.flag-low'), { exact: true }).waitFor();
  await packaging(page, facts.paperName).getByText(t('inventory.packaging-is-archived'), { exact: true }).waitFor();
  await snap(page, 'list');
}

const loading = (page) => whileLoading(page, LIST, () => snap(page, 'loading'));
const loadError = (page) => afterFailedLoad(page, LIST, () => snap(page, 'error'));

const offered = (page) =>
  dialogOf(page)
    .getByRole('list', { name: t('inventory.products'), exact: true })
    .getByRole('button');

async function linkScarf(page) {
  const otherProduct = offered(page).filter({ hasNotText: facts.scarf }).first();
  await otherProduct.waitFor();
  await field(page, 'inventory.search-product').fill(facts.scarf);
  await otherProduct.waitFor({ state: 'detached' });
  await offered(page).filter({ hasText: facts.scarf }).click();
  await dialogOf(page)
    .getByRole('list', { name: t('inventory.packaging-products') })
    .getByText(facts.scarf)
    .waitFor();
}

async function openAdd(page) {
  await openList(page);
  await button(page, 'inventory.packaging-add').click();
  await button(dialogOf(page), 'inventory.save').waitFor();
}

async function add(page) {
  await openAdd(page);
  await field(page, 'inventory.packaging-name').fill('Synthetic bubble mailer');
  await field(page, 'inventory.packaging-price-field').fill('25');
  await field(page, 'inventory.low-quantity').fill('10');
  await field(page, 'inventory.packaging-first-count').fill('100');
  await linkScarf(page);
  await snap(page, 'add');
}

async function addInvalid(page) {
  await openAdd(page);
  await button(dialogOf(page), 'inventory.save').click();
  await dialogOf(page).getByText(t('inventory.packaging-name-needed')).waitFor();
  await snap(page, 'add-invalid');
}

async function openAction(page, name, actionId) {
  await openList(page);
  await openMenuOf(packaging(page, name));
  await page.getByRole('menuitem', { name: t(actionId), exact: true }).click();
  await dialogOf(page).waitFor();
}

async function rowMenu(page) {
  await openList(page);
  await openMenuOf(packaging(page, facts.boxName));
  await page.getByRole('menuitem', { name: t('inventory.packaging-archive'), exact: true }).waitFor();
  await snap(page, 'row-menu');
}

async function edit(page) {
  await openAction(page, facts.boxName, 'inventory.packaging-edit');
  await offered(page).first().waitFor();
  await snap(page, 'edit');
}

async function links(page) {
  await openAction(page, facts.boxName, 'inventory.packaging-edit');
  await linkScarf(page);
  await snap(page, 'links');
}

async function openAdjust(page) {
  await openList(page);
  await packaging(page, facts.boxName)
    .getByRole('button', { name: beginning('inventory.adjust-title') })
    .click();
  await button(dialogOf(page), 'inventory.save').waitFor();
}

async function adjust(page) {
  await openAdjust(page);
  await field(page, 'inventory.units').fill('20');
  await dialogOf(page).getByText(t('inventory.shelf-after')).waitFor();
  await snap(page, 'adjust');
}

async function adjustRefused(page) {
  await openAdjust(page);
  await dialogOf(page)
    .getByRole('combobox', { name: t('inventory.reason'), exact: true })
    .click();
  await page.getByRole('option', { name: t('inventory.reason-theft-or-loss'), exact: true }).click();
  await field(page, 'inventory.units').fill(MORE_THAN_ON_SHELF);
  await button(dialogOf(page), 'inventory.save').click();
  await dialogOf(page).getByText(t('inventory.code-not-enough-on-shelf')).waitFor();
  await snap(page, 'adjust-refused');
}

async function archive(page) {
  await openAction(page, facts.boxName, 'inventory.packaging-archive');
  await snap(page, 'archive');
}

async function restore(page) {
  await openAction(page, facts.paperName, 'inventory.packaging-restore');
  await snap(page, 'restore');
}

async function movementsSent(page) {
  await openMovements(page, SENT);
  await visible(movementOf(page, facts.boxName)).waitFor();
  await snap(page, 'movements-sent');
}

async function movementsReceived(page) {
  await openMovements(page, '?reason=received');
  await visible(movementOf(page, facts.giftName)).waitFor();
  await snap(page, 'movements-received');
}

async function empty(page) {
  await open(page, LIST.path);
  await page.getByText(t('inventory.packaging-empty-title')).waitFor();
  await snap(page, 'empty');
}

async function viewOnly(page) {
  await openList(page);
  const content = byTestId(page, 'inventory-packaging-page');
  const hidden = [
    content.getByRole('button', { name: t('inventory.packaging-add'), exact: true }),
    content.getByRole('button', { name: beginning('inventory.adjust-title') }),
    content.getByRole('button', { name: beginning('inventory.more-of') }),
    content.getByText(t('inventory.packaging-price'), { exact: true }),
  ];
  for (const each of hidden) if ((await each.count()) > 0) fail(`${each} shows without its key`);
  await snap(page, 'view-only');
}

async function noKey(page) {
  await openForbidden(page, LIST.path);
  await snap(page, 'no-key');
}

async function noKeyMovements(page) {
  await openMovements(page, SENT);
  if ((await movementOf(page, facts.boxName).count()) > 0) fail('packaging movements show without the key');
  await snap(page, 'no-key-movements');
}

await runGroup({
  owner: [
    facts.owner,
    facts.channelToken,
    [
      ...[list, loading, loadError, add, addInvalid, rowMenu, edit, links],
      ...[adjust, adjustRefused, archive, restore, movementsSent, movementsReceived],
    ],
  ],
  empty: [facts.owner, facts.oneChannelToken, [empty]],
  'view-only': [facts.member, facts.channelToken, [viewOnly]],
  'no-key': [facts.member, facts.channelToken, [noKey, noKeyMovements]],
});
