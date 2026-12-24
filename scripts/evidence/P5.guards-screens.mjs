// Browser part of scripts/evidence/P5.guards.sh.
//
//   node P5.guards-screens.mjs <dashboard-url> <out-dir> <facts.json> <language-viewport>
//
// The demo owner: the block dialog's cancel reason (never confirmed here), a bulk assign that a delivered order refuses,
// the order cards with a selection, and an address starting with a number on the order page and the tracking drawer.
/* global process, console, document */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, proved, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';

const [target, outDir, factsFile, tag] = process.argv.slice(2);
if (!target || !outDir || !factsFile || !tag) throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });
const base = target.replace(/\/$/, '');
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const T = poCatalogue(lang, ['customers', 'order-ops', 'tracking']);

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const snap = (page, name, options = {}) => shoot(page, `${name}-${tag}`, lang, { outDir, ...options });
const named = (scope, role, id) => visible(scope.getByRole(role, { name: T(id), exact: true }));

/** Where the glyphs landed: the leading number must stay left of the street's name. */
async function addressOrder(scope, text, where) {
  const address = visible(scope.getByText(text, { exact: true }));
  await address.waitFor();
  const numberLeads = await address.evaluate((node) => {
    const leftOf = (at) => {
      const range = document.createRange();
      range.setStart(node.firstChild, at);
      range.setEnd(node.firstChild, at + 1);
      return range.getBoundingClientRect().left;
    };
    return leftOf(0) < leftOf(2);
  });
  if (!numberLeads) finding(`${where}-${tag}: the address "${text}" reads backwards`);
  else proved(`${where}: the address keeps its number first`);
}

async function blockShots(page) {
  await open(page, `/cod-orders/customers/${facts.customer}`);
  await named(page, 'button', 'customers.more-actions').click();
  await named(page, 'menuitem', 'customers.block').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox').click();
  const reason = named(dialog, 'combobox', 'customers.cancel-reason');
  await reason.waitFor();
  if (!(await named(dialog, 'button', 'customers.block-confirm').isDisabled())) {
    finding(`${tag}: the block button is enabled without the required reason`);
  }
  await snap(page, 'block-dialog-required');
  await reason.click();
  await page.getByRole('option', { name: facts.reason, exact: true }).click();
  await named(dialog, 'textbox', 'customers.cancel-note').fill('Commande fictive');
  await snap(page, 'block-dialog-reason');
}

async function listShots(page) {
  await open(page, '/cod-orders?tab=all');
  const rows = page.locator('tr, li').filter({ visible: true });
  for (const name of ['Nour Belaid', 'Karim Messaoudi']) {
    await rows.filter({ hasText: name }).first().getByRole('checkbox').click();
  }
  await byTestId(page, 'order-ops-bulk-bar').waitFor();
  const width = page.viewportSize().width;
  const outside = await page
    .locator('[data-testid="order-ops-orders-cards"] li')
    .evaluateAll(
      (items, max) =>
        items.map((item) => item.getBoundingClientRect()).filter((box) => box.left < -1 || box.right > max + 1).length,
      width,
    );
  if (vp === 'mobile' && outside > 0) finding(`${tag}: ${outside} order cards cross the screen edge`);
  await snap(page, 'order-cards', { whole: vp === 'mobile' });
  await byTestId(page, 'order-ops-bulk-assign').click();
  const dialog = byTestId(page, 'order-ops-assign-dialog');
  await byTestId(page, 'order-ops-assign-members').waitFor();
  await dialog.getByRole('radio').first().click();
  await named(dialog, 'button', 'order-ops.bulk-assign').click();
  await dialog.getByText(T('order-ops.assign-refused-hint'), { exact: true }).waitFor();
  await snap(page, 'assign-refused', { whole: false });
}

async function orderShot(page) {
  await open(page, `/cod-orders/${facts.orders.delivery}`);
  await addressOrder(page, '2 Chemin Cheikh Bachir', 'order-address');
  await snap(page, 'order-address');
}

async function drawerShot(page) {
  await open(page, '/tracking?view=all');
  const row = visible(byTestId(page, 'tracking-row').filter({ hasText: 'Amel Zerrouki' }));
  await row.locator('button').filter({ hasText: facts.deliveryNumber }).first().click();
  const drawer = byTestId(page, 'tracking-drawer');
  await addressOrder(drawer, '2 Chemin Cheikh Bachir', 'tracking-drawer');
  await snap(page, 'tracking-drawer');
}

const browser = await chromium.launch();
try {
  const { page } = await signedIn(browser, {
    base,
    lang,
    vp,
    email: 'owner@demo.example.test',
    channelToken: facts.channelToken,
  });
  // Every step runs, so one run tells all that is broken; the driver's screenshot count then fails it.
  for (const step of [blockShots, listShots, orderShot, drawerShot]) {
    await step(page).catch((error) => {
      console.error(`EVIDENCE FINDING: ${tag} ${step.name}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
      process.exitCode = 1;
    });
  }
} finally {
  await browser.close();
}
