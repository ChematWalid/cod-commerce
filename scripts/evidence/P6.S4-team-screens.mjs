/* global console, process */
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium, poCatalogue, settle, shoot, signedIn } from './lib/dashboard-shots.mjs';
import { fail, root } from './lib/p3-s4-browser.mjs';
import { openRowAction } from './P1.S4-dialog-screens.mjs';

const { PERMISSION_AREAS, PERMISSION_CATALOG } = createRequire(join(root, 'apps/server/package.json'))('@cod/shared');

const [target, outDir, factsFile, tag] = process.argv.slice(2);
if (!target || !outDir || !factsFile || !tag)
  throw new Error('usage: P6.S4-team-screens.mjs <dashboard-url> <out-dir> <facts.json> <ar|en>-<desktop|mobile>');
mkdirSync(outDir, { recursive: true });
const base = target.replace(/\/$/, '');
const { channelToken, member, salary } = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const T = poCatalogue(lang, ['team', 'rbac']);
const OWNER = 'owner@demo.example.test';
const STAFF_MANAGER = 'collectionsview@demo.example.test';
const TEAM_EDITOR = 'settingsview@demo.example.test';
const PAYROLL_CLERK = 'orders@demo.example.test';
const EDITED_ROLE = 'Staff manager';
const SALARY_KEYS = ['team.salaries.view', 'team.salaries.edit', 'team.salaries.pay'];
const FINANCE_KEYS = [
  'finance.profit.view',
  'finance.expenses.view',
  'finance.expenses.correct',
  'finance.ad-spend.view',
  'finance.ad-spend.record',
  'finance.ad-spend.correct',
  'finance.exchange-rates.edit',
  'finance.exchange-rates.correct',
];
const ROOM_UNDER_LAST_KEY = 24;

const shot = (page, name, options = {}) => shoot(page, `${name}-${tag}`, lang, { outDir, ...options });
const rowOf = (page, text) => page.getByRole('row').filter({ hasText: text });
const dialogOf = (page) => page.getByRole('dialog');
const starredSalary = (page) => dialogOf(page).getByRole('textbox', { name: T('team.field-salary'), exact: true });
const plainSalary = (page) =>
  dialogOf(page).getByRole('textbox', { name: T('team.field-salary-optional'), exact: true });
const rolesLoaded = (page) => dialogOf(page).getByRole('checkbox').first().waitFor();
const rowAction = (page, id) => openRowAction(page, { t: T, memberRow: rowOf }, member, id);

async function openTeam(page) {
  await page.goto(`${base}/team`, { waitUntil: 'domcontentloaded' });
  await rowOf(page, member).waitFor();
}

async function assertSalaryNotShown(page) {
  const digits = (await dialogOf(page).innerText()).replace(/\D/g, '');
  if (digits.includes(String(salary))) fail('the salary is visible');
}

async function assertNoSalaryField(page) {
  const fields = (await starredSalary(page).count()) + (await plainSalary(page).count());
  if (fields !== 0) fail('a salary field is shown');
}

async function assertHiddenSalaryField(page) {
  await dialogOf(page).getByText(T('team.salary-hidden-hint'), { exact: true }).waitFor();
  if ((await plainSalary(page).inputValue()) !== '') fail('the hidden salary field is not empty');
}

async function editAsOwner(page) {
  await openTeam(page);
  await rowAction(page, 'team.action-edit');
  await rolesLoaded(page);
  if ((await starredSalary(page).inputValue()) !== String(salary)) fail('the owner does not see the salary');
  await shot(page, 'member-edit-salary-shown');
}

async function editWithHiddenSalary(page) {
  await openTeam(page);
  await rowAction(page, 'team.action-edit');
  await rolesLoaded(page);
  await assertHiddenSalaryField(page);
  await shot(page, 'member-edit-salary-hidden');
}

async function editSalaryOnly(page) {
  await openTeam(page);
  await rowAction(page, 'team.action-edit');
  await assertHiddenSalaryField(page);
  await shot(page, 'member-edit-salary-only');
}

async function editWithoutSalary(page) {
  await openTeam(page);
  await rowAction(page, 'team.action-edit');
  await rolesLoaded(page);
  await assertNoSalaryField(page);
  await shot(page, 'member-edit-no-salary');
}

async function openInvite(page) {
  await openTeam(page);
  await page.getByRole('button', { name: T('team.invite-button'), exact: true }).click();
  await rolesLoaded(page);
}

async function inviteWithSalary(page) {
  await openInvite(page);
  await starredSalary(page).waitFor();
  await shot(page, 'member-invite-salary');
}

async function inviteWithoutSalary(page) {
  await openInvite(page);
  await assertNoSalaryField(page);
  await shot(page, 'member-invite-no-salary');
}

async function payWithHiddenSalary(page) {
  await openTeam(page);
  if (vp === 'mobile') await rowAction(page, 'team.pay-salary');
  else
    await rowOf(page, member)
      .getByRole('button', { name: T('team.pay-salary'), exact: true })
      .click();
  await dialogOf(page).getByText(T('team.pay-body-hidden'), { exact: true }).waitFor();
  await assertSalaryNotShown(page);
  await shot(page, 'member-pay-salary-hidden');
}

async function openRoleEditor(page) {
  await page.goto(`${base}/team/roles`, { waitUntil: 'domcontentloaded' });
  await rowOf(page, EDITED_ROLE)
    .getByRole('button', { name: T('rbac.row-actions') })
    .click();
  await page.getByRole('menuitem', { name: T('rbac.edit'), exact: true }).click();
  await dialogOf(page).locator('[data-slot="accordion-item"]').first().waitFor();
  await settle(page, true);
}

async function areaShot(page, name, keys) {
  const dialog = dialogOf(page);
  const permissions = keys.map((key) => PERMISSION_CATALOG.find((entry) => entry.key === key) ?? fail(`no key ${key}`));
  const area = PERMISSION_AREAS.find(({ id }) => id === permissions[0].area);
  const header = dialog.getByRole('button', { name: new RegExp(`^${area.label[lang]}`) });
  await header.click();
  const helpOf = ({ help }) => dialog.getByText(help[lang], { exact: true });
  for (const permission of permissions) {
    await dialog.locator('label').filter({ hasText: permission.label[lang] }).first().waitFor();
    await helpOf(permission).waitFor();
  }
  const top = await header.boundingBox();
  const last = await helpOf(permissions.at(-1)).boundingBox();
  const room = await dialog.locator('.cod-dialog-scroll-body').boundingBox();
  const missing = Math.ceil(last.y + last.height + ROOM_UNDER_LAST_KEY - top.y - room.height);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: viewport.height + Math.max(0, missing) });
  await header.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await shot(page, name, { whole: false });
  await page.setViewportSize(viewport);
  await header.click();
}

async function roleEditor(page) {
  await openRoleEditor(page);
  await areaShot(page, 'role-salary-keys', SALARY_KEYS);
  await areaShot(page, 'role-finance-keys', FINANCE_KEYS);
}

const WALKS = [
  [OWNER, [editAsOwner, roleEditor]],
  [STAFF_MANAGER, [editWithHiddenSalary, inviteWithSalary]],
  [TEAM_EDITOR, [editWithoutSalary, inviteWithoutSalary]],
  [PAYROLL_CLERK, [editSalaryOnly, payWithHiddenSalary]],
];

const browser = await chromium.launch();
let failed = false;
for (const [email, walks] of WALKS) {
  const { page, context } = await signedIn(browser, { base, lang, vp, email, channelToken });
  for (const walk of walks) {
    try {
      await walk(page);
    } catch (error) {
      failed = true;
      console.error(`EVIDENCE FINDING: ${tag} ${walk.name}: ${error.message.split('\n').slice(0, 4).join(' ')}`);
    }
  }
  await context.close();
}
await browser.close();
if (failed) process.exit(1);
