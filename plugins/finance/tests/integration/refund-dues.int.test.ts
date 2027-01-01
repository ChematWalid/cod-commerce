import { REFUND_STATES, returnMissingSettledPayloadSchema, type TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { Logger, TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it, type MockInstance, vi } from 'vitest';
import {
  GOODS_COME_BACK,
  MISSING_UNIT_FOUND,
  PACK_IN_TWO_RETURNS,
  REFUND_CASES,
  REFUSED_GOODS_PROCESSED_FIRST,
} from '../../../returns/tests/fakes/refund-cases';
import { RecordDueEntryService } from '../../application/dues/record-due-entry.service';
import { dueStateOf } from '../../domain/dues/due';
import { DueRepository } from '../../infrastructure/dues/due.repository';
import { DUE_STANDING_CASES } from '../fakes/due-standing-cases';
import { type FinanceKit, financeKit, heldTransaction, untilWaiting } from './finance-kit';
import { heldOrdersKit } from './held-orders-kit';
import { refundSeed } from './refund-seed';
import { refundsKit } from './refunds-kit';

const kit = financeKit(956);
const { app, sql, newId, makeWallet, scopeOf, inTransaction } = kit;
const { placed } = heldOrdersKit(kit, 956_000);
const { handling, hear, proposalsOf, dueWith } = refundsKit(kit);
let a: BusinessFixture;
let b: BusinessFixture;

beforeAll(async () => {
  ({ a, b } = await kit.actingAsOwners());
});

const seeding = () => refundSeed({ sql, newId, placed }, a);

async function expectOpenedOnceInLogs(info: MockInstance<typeof Logger.info>, returnId: string) {
  const told = () => info.mock.calls.map(([line]) => line).filter((line) => line.includes(`"returnId":"${returnId}"`));
  await vi.waitFor(() => {
    expect(told().some((line) => line.includes('"event":"finance.due.entry_recorded"'))).toBe(true);
  });
  expect(told().filter((line) => line.includes('"event":"finance.due.opened"'))).toHaveLength(1);
}

async function returnedGoods() {
  const [step] = GOODS_COME_BACK[1];
  if (step === undefined) throw new Error('no case of goods that come back');
  const seed = seeding();
  await seed.stage(step);
  return { orderId: seed.idOf('order'), returnId: seed.idOf('a') };
}

describe('what is owed to buyers, worked out from real orders and returns', () => {
  it.each(REFUND_CASES)('%s', async (_name, steps) => {
    const { stage, idOf, keyOf } = seeding();

    for (const step of steps) {
      await stage(step);
      const orderIds = Object.keys(step.orders).map(idOf);
      await hear(a, orderIds.at(-1) ?? '');
      const once = await proposalsOf(orderIds);
      await hear(a, orderIds[0] ?? '');

      const owed = once.map(({ codOrderId, returnId, amounts }) => [
        ...[keyOf(returnId ?? codOrderId), Number(amounts.at(-1))],
      ]);
      expect(Object.fromEntries(owed.filter(([, amount]) => amount !== 0))).toEqual(step.owed);
      expect(await proposalsOf(orderIds)).toEqual(once);
    }
  });

  it('is told by the return, a correction or the order alike', async () => {
    const { orderId, returnId } = await returnedGoods();

    await hear(a, orderId, 'return.reversed', { returnId, endId: null });
    await hear(a, orderId, 'parcel.end_corrected', { to: 'on_the_way' });
    await hear(a, orderId, 'parcel.status_changed', { to: 'delivered' });

    expect(await proposalsOf([orderId])).toEqual([{ codOrderId: orderId, returnId, amounts: ['2000'] }]);
  });

  it('is logged as opened once, however often the order is heard', async () => {
    const info = vi.spyOn(Logger, 'info');
    const { orderId, returnId } = await returnedGoods();

    await hear(a, orderId);
    await hear(a, orderId);

    await expectOpenedOnceInLogs(info, returnId);
    info.mockRestore();
  });

  it('is nothing for another business, whose event fails and is told again', async () => {
    const { orderId } = await returnedGoods();

    await expect(hear(b, orderId)).rejects.toMatchObject({ code: 'finance.refund-order-not-found' });

    expect(await proposalsOf([orderId])).toEqual([]);
  });

  it('is opened once by two events at the same time', async () => {
    const info = vi.spyOn(Logger, 'info');
    const { orderId, returnId } = await returnedGoods();
    const first = await heldTransaction(kit, a.businessId, handling(orderId));
    const second = hear(a, orderId, 'return.processed');
    await untilWaiting(kit);
    await first.commit();
    await second;

    expect(await proposalsOf([orderId])).toEqual([{ codOrderId: orderId, returnId, amounts: ['2000'] }]);
    await expectOpenedOnceInLogs(info, returnId);
    info.mockRestore();
  });
});

describe('a missing unit of goods nobody counts, settled by staff', () => {
  it('raises the refund once when it is found, and not when it is written off', async () => {
    const [step] = MISSING_UNIT_FOUND[1];
    const came = step?.returns['a'];
    if (step === undefined || came === undefined) throw new Error('no case of a missing unit');
    const seed = seeding();
    await seed.stage({ ...step, returns: { a: { ...came, found: { C: 0 } } } });
    const [orderId, returnId, variantId] = [seed.idOf('order'), seed.idOf('a'), seed.idOf('variant C')];
    const settled = async (change: string) => {
      await sql(`UPDATE goods_back SET ${change} WHERE "returnId" = $1`, [returnId]);
      const facts = { settlementId: newId(), returnId, codOrderId: orderId, storeId: a.stores[0].id, variantId };
      const told = returnMissingSettledPayloadSchema.parse({ ...facts, recordedAt: new Date().toISOString() });
      await hear(a, orderId, 'return.missing_settled', told);
      return (await proposalsOf([orderId])).map(({ amounts }) => amounts);
    };
    await hear(a, orderId, 'return.processed');
    const counted = await sql('SELECT id FROM inventory_item WHERE "variantId" = $1', [variantId]);

    const writtenOff = await settled('"missingQty" = 0, "writtenOffQty" = 1');
    const found = await settled('"writtenOffQty" = 0, "damagedQty" = 1');
    const again = await settled('"writtenOffQty" = 0');

    expect(counted).toEqual([]);
    expect([writtenOff, found, again]).toEqual([[['1000']], [['1000', '2000']], [['1000', '2000']]]);
  });
});

describe('an order that changes while its refunds are worked out', () => {
  it('is read again once its lock is free', async () => {
    const [before, after] = REFUSED_GOODS_PROCESSED_FIRST[1];
    if (before === undefined || after === undefined) throw new Error('no case whose refund falls');
    const other = app().get(TransactionalConnection).rawConnection.createQueryRunner();
    let write: FinanceKit['sql'] = sql;
    const { stage, idOf } = refundSeed({ sql: (...given) => write(...given), newId, placed }, a);
    await stage(before);
    const orderId = idOf('order');
    await hear(a, orderId);
    await other.startTransaction();
    try {
      await other.query('SELECT 1 FROM cod_order WHERE id = $1 FOR UPDATE', [orderId]);
      write = (statement, parameters) => other.query(statement, [...(parameters ?? [])]);
      await stage(after);
      const heard = hear(a, orderId);
      await untilWaiting(kit);
      await other.commitTransaction();
      await heard;
    } finally {
      if (other.isTransactionActive) await other.rollbackTransaction();
      await other.release();
    }

    expect(await proposalsOf([orderId])).toMatchObject([{ amounts: ['2500', '0'] }]);
  });
});

describe('two returns of one order', () => {
  it('processed at once are never owed more than was paid', async () => {
    const [, both] = PACK_IN_TWO_RETURNS[1];
    if (both === undefined) throw new Error('no case of two returns');
    const { stage, idOf } = seeding();
    await stage(both);
    const orderId = idOf('order');
    const one = await heldTransaction(kit, a.businessId, handling(orderId, 'return.processed'));
    const other = hear(a, orderId, 'return.processed');
    await untilWaiting(kit);
    await one.commit();
    await other;

    const amounts = (await proposalsOf([orderId])).flatMap((due) => due.amounts.map(Number));
    expect(amounts).toHaveLength(2);
    expect(amounts.reduce((sum, amount) => sum + amount, 0)).toBe(1_700);
  });
});

describe('where a refund stands, in the database as in the code', () => {
  it.each(DUE_STANDING_CASES)('%s', async (_name, entries, expected) => {
    const id = await dueWith(a, entries);
    const scope = await scopeOf(a.businessId);
    const dues = app().get(DueRepository);

    const listed = await Promise.all(
      REFUND_STATES.map(async (state) => {
        const { refunds } = await dues.oldestFirst(scope, state, { limit: 10_000 });
        return refunds.some((refund) => refund.id === id) ? [state] : [];
      }),
    );

    expect(dueStateOf(await dues.entriesOf(scope, id))).toEqual(expected);
    const isHidden = expected.state === 'settled' && expected.toReview;
    expect(listed.flat()).toEqual([...(isHidden ? [] : [expected.state]), ...(expected.toReview ? ['to-review'] : [])]);
  });

  it('adds up what is left, of this business and this state only', async () => {
    const scope = await scopeOf(b.businessId);
    const dues = app().get(DueRepository);
    await dueWith(a, [{ kind: 'proposal', amount: 7_000 }]);
    for (const [, entries] of DUE_STANDING_CASES) await dueWith(b, entries);
    const leftOf = (wanted: string) =>
      DUE_STANDING_CASES.filter(([, , { state }]) => state === wanted).reduce((sum, [, , { left }]) => sum + left, 0);

    expect(await dues.leftIn(scope, 'owed')).toBe(BigInt(leftOf('owed')));
    expect(await dues.leftIn(scope, 'overpaid')).toBe(BigInt(leftOf('overpaid')));
    expect(await dues.leftIn(scope, 'settled')).toBe(0n);
  });
});

describe('the entries of a refund', () => {
  it.each(['UPDATE finance_due_entry SET amount = 1', 'DELETE FROM finance_due_entry'])(
    'are never changed nor taken away: %s',
    async (statement) => {
      const id = await dueWith(a, [{ kind: 'proposal', amount: 500 }]);

      await expect(sql(`${statement} WHERE "dueId" = $1`, [id])).rejects.toThrow('append-only');
    },
  );
});

describe('two members on one refund at once', () => {
  const paying = async (amount: number) => {
    const { businessId } = a;
    const refundId = await dueWith(a, [{ kind: 'proposal', amount }]);
    const walletId = await makeWallet(businessId);
    const pay =
      (paid: number, key = newId()) =>
      (tx: TenantScope) =>
        app()
          .get(RecordDueEntryService)
          .pay(
            { scope: tx, actorId: undefined },
            refundId,
            { amount: paid, walletId, method: 'cash', occurredAt: new Date() },
            { key, bodyHash: 'body' },
          );
    const balance = async () =>
      (await kit.ledger().balances(await scopeOf(businessId), [walletId])).get(walletId)?.balance;
    return { refundId, pay, balance };
  };

  it('pay 300 of 500 each: the second waits and is refused', async () => {
    const { pay, balance } = await paying(500);
    const first = await heldTransaction(kit, a.businessId, pay(300));
    const refused = expect(inTransaction(a.businessId, pay(300))).rejects.toMatchObject({
      code: 'finance.more-than-owed',
    });
    await untilWaiting(kit);
    await first.commit();

    await refused;
    expect(await balance()).toBe(-300n);
  });

  it('send the same request twice: one payment, the same answer', async () => {
    const { pay, balance } = await paying(500);
    const key = newId();
    const first = await heldTransaction(kit, a.businessId, pay(500, key));
    const second = inTransaction(a.businessId, pay(500, key));
    await untilWaiting(kit);
    await first.commit();

    expect(await second).toEqual({ id: first.result.id, isNew: false });
    expect(await balance()).toBe(-500n);
  });

  it('pay while the refund is worked out again: the payment waits and meets the new amount', async () => {
    const [before, after] = REFUSED_GOODS_PROCESSED_FIRST[1];
    if (before === undefined || after === undefined) throw new Error('no case whose refund falls');
    const { stage, idOf } = seeding();
    await stage(before);
    await hear(a, idOf('order'));
    const [due] = await sql<{ id: string }>('SELECT id::text FROM finance_due WHERE "returnId" = $1', [idOf('b')]);
    const walletId = await makeWallet(a.businessId);
    await stage(after);
    const worked = await heldTransaction(kit, a.businessId, handling(idOf('order')));
    const payment = { amount: 2_500, walletId, method: 'cash', occurredAt: new Date() } as const;
    const refused = expect(
      inTransaction(a.businessId, (tx) =>
        app()
          .get(RecordDueEntryService)
          .pay({ scope: tx, actorId: undefined }, due?.id ?? '', payment, { key: newId(), bodyHash: 'body' }),
      ),
    ).rejects.toMatchObject({ code: 'finance.more-than-owed' });
    await untilWaiting(kit);
    await worked.commit();

    await refused;
  });
});
