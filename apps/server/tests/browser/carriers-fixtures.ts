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
