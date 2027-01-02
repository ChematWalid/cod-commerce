import { FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { FixedCosts } from '../../domain/ports/fixed-costs.port';
import { refusalOf } from './collections-kit';
import { costsKit, dayFromToday } from './costs-kit';
import { financeApiKit } from './finance-api-kit';

const kit = financeApiKit(1007);
const { a, b, store, tellFixedCosts } = kit;
const { add } = costsKit(kit);

const areUntold = async (business: BusinessFixture): Promise<boolean> =>
  kit
    .app()
    .get(FixedCosts)
    .areUntold(await kit.scopeOf(business.businessId));

const activityOf = ({ businessId }: BusinessFixture) =>
  kit.sql(
    `SELECT "entityType", diff FROM activity_log WHERE "businessId" = $1 AND action = 'finance.fixed-costs.told'`,
    [businessId],
  );

beforeEach(async () => {
  await store().asOwner(a());
});

describe('the fixed costs of a business', () => {
  it('are untold until it says it has none, and told again when it takes that back, for itself alone', async () => {
    expect([await areUntold(a()), await areUntold(b())]).toEqual([true, true]);

    expect((await tellFixedCosts(true)).body).toEqual({ none: true });
    await tellFixedCosts(true);
    expect([await areUntold(a()), await areUntold(b())]).toEqual([false, true]);
    expect((await kit.settings()).body).toEqual({ returnFee: 200 });

    await tellFixedCosts(false);
    expect(await areUntold(a())).toBe(true);
    expect(await activityOf(a())).toEqual([
      { entityType: 'finance-settings', diff: {} },
      { entityType: 'finance-settings', diff: {} },
    ]);
    expect(await activityOf(b())).toEqual([]);
  });

  it('are told by a cost that comes back, never by one paid once, of each order, or that never began', async () => {
    await store().asOwner(b());
    await add({ schedule: 'once' });
    await add({ schedule: 'per-order', walletId: undefined });
    const neverBegan = await add({ schedule: 'monthly', startsOn: dayFromToday(10) });
    const stopped = await kit.stopExpense(neverBegan, dayFromToday(9));
    expect(stopped.status, stopped.text).toBeLessThan(300);
    expect(await areUntold(b())).toBe(true);

    await add({ schedule: 'monthly' });

    expect(await areUntold(b())).toBe(false);
  });

  it.each([['yes'], [null], [undefined]])('are not told by %s', async (none) => {
    expect(refusalOf(await tellFixedCosts(none))).toEqual([422, C.INVALID_INPUT]);
  });

  it('are told in JSON only', async () => {
    const answer = await store().restRaw('PUT', R.fixedCosts, new TextEncoder().encode('{"none":true}'), {
      'Content-Type': 'text/plain',
    });

    expect(answer.status).toBe(415);
  });
});
