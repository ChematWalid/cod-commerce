import { dzdOf, dzdSql, type ExchangeRatesView, FINANCE_ERROR_CODES as C } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { SetExchangeRateService } from '../../application/costs/set-exchange-rate.service';
import type { CostRight } from '../../domain/costs/expense';
import { costsKit, dayFromToday, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { heldTransaction, untilWaiting } from './finance-kit';
import { refusalsKit } from './refusals-kit';

const kit = financeApiKit(978);
const { a, app, b, newId, inTransaction, store, rates, setRate, recordAdSpend } = kit;
const { spendOf } = costsKit(kit);
const { refusedWithoutAWrite } = refusalsKit(kit);
const EDITS = ['finance.ad-spend.view', 'finance.exchange-rates.edit'] as const;
const CORRECTS = ['finance.ad-spend.view', 'finance.exchange-rates.correct'] as const;
const usd = (dzdPer100: number, validFrom: string) => ({ currency: 'USD', dzdPer100, validFrom });

beforeAll(async () => {
  await store().signInAsMember(a(), CORRECTS);
  idOf(await setRate(usd(24_550, dayFromToday(-10))));
});

describe('an exchange rate', () => {
  it('of a past day changes only with the right to correct, and moves what was spent then', async () => {
    await store().asOwner(a());
    const spentOn = dayFromToday(-5);
    const id = idOf(await recordAdSpend({ platform: 'google', currency: 'USD', amount: 10_000, spentOn }));
    await store().signInAsMember(a(), EDITS);
    await refusedWithoutAWrite(() => setRate(usd(20_000, spentOn)), 403);

    await store().signInAsMember(a(), CORRECTS);
    idOf(await setRate(usd(20_000, spentOn)));

    await store().asOwner(a());
    expect((await spendOf(id)).dzd).toBe(20_000);
  });

  it('of a day before the first one is refused to who only sets rates, and the ad spend says who may', async () => {
    await store().signInAsMember(a(), [...EDITS, 'finance.ad-spend.record']);
    const spentOn = dayFromToday(-11);

    const spend = await refusedWithoutAWrite(
      () => recordAdSpend({ platform: 'google', currency: 'USD', amount: 10_000, spentOn }),
      422,
    );

    expect(spend.body).toMatchObject({ code: C.RATE_MISSING, details: { setWithAnyOf: ['correct'] } });
    await refusedWithoutAWrite(() => setRate(usd(24_000, spentOn)), 403);
  });

  it('from today on needs the right to set rates', async () => {
    await store().signInAsMember(a(), CORRECTS);
    await refusedWithoutAWrite(() => setRate(usd(25_000, today())), 403);
    await store().signInAsMember(a(), EDITS);
    idOf(await setRate(usd(25_000, today())));
  });

  it.each([
    ['of DZD', { currency: 'DZD' }],
    ['of 0', { dzdPer100: 0 }],
    ['with a fraction', { dzdPer100: 245.5 }],
  ])('%s is refused', async (_case, change) => {
    await store().asOwner(a());

    const answer = await refusedWithoutAWrite(() => setRate({ ...usd(1, today()), ...change }), 422);

    expect(answer.body).toMatchObject({ code: C.INVALID_INPUT });
  });

  it('is listed the latest day first, to its own business only', async () => {
    await store().asOwner(b());
    idOf(await setRate(usd(11_111, today())));
    await store().asOwner(a());

    const { rows } = (await rates()).body as ExchangeRatesView;

    const days = rows.map(({ validFrom }) => validFrom);
    expect(days).toEqual([...days].sort().reverse());
    expect(rows.map(({ dzdPer100 }) => dzdPer100)).not.toContain(11_111);
  });

  it('is the first of its currency for one of two requests only', async () => {
    const { businessId } = b();
    const asked: (readonly CostRight[])[] = [];
    const set = (tx: Parameters<Parameters<typeof inTransaction>[1]>[0]) =>
      app()
        .get(SetExchangeRateService)
        .set(
          { scope: tx, actorId: undefined },
          { currency: 'EUR', dzdPer100: 26_000, validFrom: dayFromToday(-20) },
          { key: newId(), bodyHash: 'body' },
          (...anyOf) => asked.push(anyOf),
        );
    const first = await heldTransaction(kit, businessId, set);
    const second = inTransaction(businessId, set);
    await untilWaiting(kit);
    await first.commit();
    const ids = [first.result.id, (await second).id];

    expect(asked).toEqual([['edit', 'correct'], ['correct']]);
    expect(
      await kit.sql('SELECT DISTINCT "businessId"::text FROM activity_log WHERE "entityId" = ANY($1)', [ids]),
    ).toEqual([{ businessId }]);
  });
});

describe('the worth in DZD', () => {
  it.each([
    [10_050, 24_550],
    [100, 24_550],
    [1, 50],
    [1, 49],
    [0, 24_550],
    [9_007_199_254, 100_000_000],
  ])('of %d cents at %d is the same in SQL', async (cents, rate) => {
    const [row] = await kit.sql<{ dzd: string }>(
      `SELECT ${dzdSql('CAST($1 AS bigint)', 'CAST($2 AS integer)')}::text AS dzd`,
      [cents, rate],
    );

    expect(Number(row?.dzd)).toBe(dzdOf(cents, rate));
  });
});
