import { CARRIER_ROUTES, type CarrierAccountDetails } from '@cod/shared';
import type { Page } from 'playwright-core';

/** Calls the carriers REST API with the signed-in session on its selected store; throws on a refusal. */
export async function carriersApi<T>(page: Page, path: string, method = 'GET', body?: unknown): Promise<T> {
  const answer = await page.evaluate(
    async ([url, verb, payload]) => {
      const response = await fetch(url, {
        method: verb,
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          'vendure-token': localStorage.getItem('vendure-selected-channel-token') ?? '',
        },
        ...(payload === null ? {} : { body: payload }),
      });
      return { ok: response.ok, status: response.status, text: await response.text() };
    },
    [path, method, body === undefined ? null : JSON.stringify(body)] as const,
  );
  if (!answer.ok) throw new Error(`Carriers API answered ${String(answer.status)}: ${answer.text}`);
  return (answer.text === '' ? undefined : JSON.parse(answer.text)) as T;
}

/** Removes every account whose name holds `marker`. */
export async function removeAccountsNamed(page: Page, marker: string): Promise<void> {
  const accounts = await carriersApi<CarrierAccountDetails[]>(page, CARRIER_ROUTES.accounts);
  for (const { id } of accounts.filter(({ name }) => name.includes(marker))) {
    await carriersApi(page, CARRIER_ROUTES.account.replace(':id', id), 'DELETE');
  }
}

/** The name `addActiveMember` gives the member it adds. */
export const COURIER_NAME = 'Samir Haddad';

/** Connects a Private Courier called `name` through the catalogue and the form of the open Carriers tab. */
export async function connectCourier(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add delivery agent' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Private Courier' }).click();
  await dialog.getByRole('combobox', { name: 'Assigned employee' }).click();
  await page.getByRole('option', { name: COURIER_NAME }).first().click();
  await dialog.getByRole('textbox', { name: 'Account name (optional)' }).fill(name);
  await dialog.getByRole('button', { name: 'Connect' }).click();
  await dialog.waitFor({ state: 'hidden' });
}
