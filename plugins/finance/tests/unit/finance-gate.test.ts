import type { EveryStorePermissions } from '@cod/plugin-tenancy';
import { type PermissionKey, registerFeatureGate } from '@cod/shared';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinanceGate } from '../../api/finance-gate';

vi.mock('@cod/plugin-tenancy', async (original) => ({
  ...(await original<typeof import('@cod/plugin-tenancy')>()),
  tenantOf: () => ({ businessId: '9101' }),
}));

const CTX = {} as RequestContext;
const NO_PLAN = new Error('not in the plan');
const asked: string[] = [];
let isInPlan = true;
registerFeatureGate({
  assertEnabled: (feature, { businessId }) => {
    asked.push(`${feature} ${businessId}`);
    return isInPlan ? Promise.resolve() : Promise.reject(NO_PLAN);
  },
});

const gateOfHolder = (...held: PermissionKey[]): FinanceGate =>
  new FinanceGate({
    heldOf: (_ctx: RequestContext, keys: readonly PermissionKey[]) =>
      Promise.resolve(new Set(keys.filter((key) => held.includes(key)))),
  } as unknown as EveryStorePermissions);

beforeEach(() => {
  asked.length = 0;
  isInPlan = true;
});

describe('the finance gate', () => {
  it('needs every key named, then the finance feature', async () => {
    const gate = gateOfHolder('finance.wallets.correct', 'finance.wallets.view');

    await expect(gate.require(CTX, 'finance.wallets.correct', 'inventory.buy-prices')).rejects.toThrow(ForbiddenError);
    expect(asked).toEqual([]);
    await expect(gate.require(CTX, 'finance.wallets.correct', 'finance.wallets.view')).resolves.toBeDefined();
    expect(asked).toEqual(['finance 9101']);
  });

  it('takes any one key of a list, and none of another', async () => {
    const gate = gateOfHolder('finance.refunds.record');

    await expect(gate.requireAny(CTX, ['finance.wallets.view', 'finance.refunds.record'])).resolves.toBeDefined();
    await expect(gate.requireAny(CTX, ['finance.wallets.view'])).rejects.toThrow(ForbiddenError);
  });

  it('refuses a business whose plan has no finance', async () => {
    isInPlan = false;
    const gate = gateOfHolder('finance.wallets.view');

    await expect(gate.require(CTX, 'finance.wallets.view')).rejects.toBe(NO_PLAN);
    await expect(gate.requireAny(CTX, ['finance.wallets.view'])).rejects.toBe(NO_PLAN);
  });

  it.each<[boolean, PermissionKey[]]>([
    [true, ['finance.wallets.view', 'inventory.buy-prices']],
    [false, ['finance.wallets.view']],
    [false, ['inventory.buy-prices']],
  ])('balances are seen: %s, with %j', async (seesBalances, held) => {
    const gate = gateOfHolder('finance.wallets.manage', ...held);

    expect(await gate.require(CTX, 'finance.wallets.manage')).toMatchObject({ seesBalances });
    const { holds, ...access } = await gate.requireAny(CTX, ['finance.wallets.manage', 'finance.refunds.record']);
    expect(access).toEqual({ seesBalances });
    expect(['finance.wallets.manage', 'finance.refunds.record'].map((key) => holds(key as PermissionKey))).toEqual([
      ...[true, false],
    ]);
  });

  it('answers for no key it did not look up', async () => {
    const gate = gateOfHolder('finance.wallets.manage', 'finance.refunds.record');
    const { holds } = await gate.require(CTX, 'finance.wallets.manage');

    expect([holds('finance.wallets.manage'), holds('inventory.buy-prices')]).toEqual([true, false]);
    expect(() => holds('finance.refunds.record')).toThrow(
      expect.objectContaining({ code: 'finance.permission-not-looked-up' }) as Error,
    );
  });

  it('tells whether a key it only asks for is held, and needs the others', async () => {
    const gate = gateOfHolder('finance.collections.record');
    const asking = (key: PermissionKey) => gate.requireAsking(CTX, [key], ['finance.carrier-balance.correct']);

    const { holds } = await asking('finance.collections.record');

    expect(holds('finance.carrier-balance.correct')).toBe(false);
    await expect(asking('finance.carrier-cash.view')).rejects.toThrow(ForbiddenError);
  });

  it('takes the sight of balances for none of the keys asked for', async () => {
    const gate = gateOfHolder('finance.wallets.view', 'inventory.buy-prices');

    await expect(gate.require(CTX, 'finance.wallets.manage')).rejects.toThrow(ForbiddenError);
    await expect(gate.requireAny(CTX, ['finance.wallets.manage'])).rejects.toThrow(ForbiddenError);
  });
});
