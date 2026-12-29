import { PERMISSION_CATALOG, type PermissionKey } from '@cod/shared';
import type { StoreRestAnswer } from '@cod/testing';
import { expect } from 'vitest';
import type { financeApiKit } from './finance-api-kit';

export const BUY_PRICES = 'inventory.buy-prices';
export const EVERY_KEY: readonly PermissionKey[] = PERMISSION_CATALOG.map(({ key }) => key).filter(
  (key) => key.startsWith('finance.') || key === BUY_PRICES,
);

export function refusalsKit({ a, b, store, writtenIn }: ReturnType<typeof financeApiKit>) {
  const refusedWithoutAWrite = async (
    call: () => Promise<StoreRestAnswer>,
    status: number,
  ): Promise<StoreRestAnswer> => {
    const before = [await writtenIn(a()), await writtenIn(b())];
    const answer = await call();
    expect(answer.status, answer.text).toBe(status);
    expect([await writtenIn(a()), await writtenIn(b())]).toEqual(before);
    return answer;
  };
  const anonymously = async (): Promise<void> => {
    await store().client.asAnonymousUser();
    store().client.setChannelToken(a().stores[0].channelToken);
  };
  const without = (missing: PermissionKey): Promise<unknown> =>
    store().signInAsMember(
      a(),
      EVERY_KEY.filter((key) => key !== missing),
    );
  return { refusedWithoutAWrite, anonymously, without };
}
