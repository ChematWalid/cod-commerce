import { ACCOUNT_MENU_TEST_ID } from '@cod/plugin-merchant-shell';
import { randomUUID } from 'node:crypto';
import { IDEMPOTENCY_KEY_HEADER, SIMULATION_ROUTES, type StudyView } from '@cod/shared';
import type { Browser, Page } from 'playwright-core';
import { carriersApi as sessionApi } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { DASHBOARD_LABELS } from './dashboard-session';
import { adminApi, INVITEE_PASSWORD, invitationToken, openAcceptPage } from './team-fixtures';

const ORIGIN = new URL(DASHBOARD_URL).origin;

export async function addStudyViewer(
  browser: Browser,
  owner: Page,
  email: string,
  reach: 'every-store' | 'first-store',
): Promise<void> {
  const { createBusinessRole } = await adminApi<{ createBusinessRole: { id: string } }>(
    owner,
    'mutation ($input: CreateBusinessRoleInput!) { createBusinessRole(input: $input) { id } }',
    { input: { name: `Study viewer ${email}`, grants: ['finance.study.view'] } },
  );
  const { switchableStores } = await adminApi<{ switchableStores: { stores: { id: string }[] } }>(
    owner,
    'query { switchableStores { stores { id } } }',
  );
  const [first] = switchableStores.stores.map(({ id }) => id).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
  const access = reach === 'every-store' ? { storeAccess: 'all' } : { storeAccess: 'selected', storeIds: [first] };
  await adminApi(owner, 'mutation ($input: InviteMemberInput!) { inviteMember(input: $input) { id } }', {
    input: { email, roleIds: [createBusinessRole.id], ...access, baseSalary: 30_000, locale: 'en' },
  });
  const invitee = await (await browser.newContext()).newPage();
  await openAcceptPage(invitee, await invitationToken(email));
  await invitee.getByRole('textbox', { name: 'First name' }).fill('Samir');
  await invitee.getByRole('textbox', { name: 'Last name' }).fill('Haddad');
  await invitee.getByLabel('Password').fill(INVITEE_PASSWORD);
  await invitee.getByRole('button', { name: 'Create account' }).click();
  await invitee.waitForURL((url) => url.pathname.endsWith('/login'));
  await invitee.context().close();
}

export async function loginAsStudyViewer(page: Page, email: string): Promise<void> {
  await page.goto(`${DASHBOARD_URL}/login`);
  await page.getByRole('textbox', { name: DASHBOARD_LABELS.email }).fill(email);
  await page.getByRole('textbox', { name: DASHBOARD_LABELS.password }).fill(INVITEE_PASSWORD);
  await page.getByRole('button', { name: DASHBOARD_LABELS.signIn }).click();
  await page.getByTestId(ACCOUNT_MENU_TEST_ID).waitFor();
}

export async function createStudy(owner: Page, name: string): Promise<void> {
  const inputs = {
    buyPrice: 1000,
    salePrice: 3000,
    packagingCost: 50,
    codFee: 0,
    returnFee: 200,
    deliveryFeeDifference: 0,
    fixedCostsPerDay: 1000,
    adBudgetPerDayUsd: 20,
    adCostPerOrderUsd: 2,
    usdRate: 250,
    confirmationRate: 60,
    deliveryRate: 70,
  };
  const token = await owner.evaluate(() => localStorage.getItem('vendure-selected-channel-token') ?? '');
  const answer = await owner.request.post(`${ORIGIN}${SIMULATION_ROUTES.list}`, {
    data: { name, inputs },
    headers: { 'vendure-token': token, [IDEMPOTENCY_KEY_HEADER]: randomUUID() },
  });
  if (!answer.ok()) throw new Error(`Saving a study answered ${String(answer.status())}: ${await answer.text()}`);
}

export async function removeStudiesNamed(owner: Page, marker: string): Promise<void> {
  const studies = await sessionApi<StudyView[]>(owner, `${ORIGIN}${SIMULATION_ROUTES.list}`);
  for (const { id } of studies.filter(({ name }) => name.includes(marker))) {
    await sessionApi(owner, `${ORIGIN}${SIMULATION_ROUTES.one.replace(':id', id)}`, 'DELETE');
  }
}
