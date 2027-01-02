import { createRequire } from 'node:module';
import { join } from 'node:path';
import { settle } from './dashboard-shots.mjs';
import { fail, root } from './p3-s4-browser.mjs';

const { PERMISSION_AREAS, PERMISSION_CATALOG } = createRequire(join(root, 'apps/server/package.json'))('@cod/shared');
const ROOM_UNDER_LAST_KEY = 24;

const dialogOf = (page) => page.getByRole('dialog');

export async function openRoleEditor(page, { base, t, role }) {
  await page.goto(`${base}/team/roles`, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('row')
    .filter({ hasText: role })
    .getByRole('button', { name: t('rbac.row-actions') })
    .click();
  await page.getByRole('menuitem', { name: t('rbac.edit'), exact: true }).click();
  await dialogOf(page).locator('[data-slot="accordion-item"]').first().waitFor();
  await settle(page, true);
}

export async function shootRoleKeys(page, { lang, keys, startsAtFirstKey = false }, shot) {
  const dialog = dialogOf(page);
  const permissions = keys.map((key) => PERMISSION_CATALOG.find((entry) => entry.key === key) ?? fail(`no key ${key}`));
  const area = PERMISSION_AREAS.find(({ id }) => id === permissions[0].area);
  const header = dialog.getByRole('button', { name: new RegExp(`^${area.label[lang]}`) });
  await header.click();
  const labelOf = ({ label }) => dialog.locator('label').filter({ hasText: label[lang] }).first();
  const helpOf = ({ help }) => dialog.getByText(help[lang], { exact: true });
  for (const permission of permissions) {
    await labelOf(permission).waitFor();
    await helpOf(permission).waitFor();
  }
  const start = startsAtFirstKey ? labelOf(permissions[0]) : header;
  const top = await start.boundingBox();
  const last = await helpOf(permissions.at(-1)).boundingBox();
  const room = await dialog.locator('.cod-dialog-scroll-body').boundingBox();
  const missing = Math.ceil(last.y + last.height + ROOM_UNDER_LAST_KEY - top.y - room.height);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: viewport.height + Math.max(0, missing) });
  await start.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await shot();
  await page.setViewportSize(viewport);
  await header.click();
}
