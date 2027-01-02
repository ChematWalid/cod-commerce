import { randomUUID } from 'node:crypto';
import { CodOrderLocks } from '@cod/plugin-order-intake';
import {
  FINANCE_ERROR_CODES as C,
  FINANCE_ROUTES,
  type PostedView,
  type RefundsView,
  type RefundState,
  type RefundView,
} from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  AB,
  back,
  BOTH,
  type CaseReturn,
  FULL,
  type Goods,
  type RefundStep,
  swapped,
} from '../../../returns/tests/fakes/refund-cases/case';
import { refusalOf } from './collections-kit';
import { financeApiKit } from './finance-api-kit';
import { heldTransaction, untilWaiting } from './finance-kit';
import { heldOrdersKit } from './held-orders-kit';
import { refundSeed } from './refund-seed';
import { refundsKit } from './refunds-kit';

const kit = financeApiKit(850);
const { a, b, store, sql, newId, refunds, enter, holding, listed, writtenIn } = kit;
const { placed } = heldOrdersKit(kit, 850_000);
const { hear } = refundsKit(kit);
const FULL_WALLET = 10_000;

beforeAll(async () => {
  await store().asOwner(a());
});

const payment = (walletId: string, amount: number) => ({
  ...{ kind: 'payment', amount, walletId, method: 'cash', occurredAt: '2026-01-15T10:00:00Z' },
});

async function inState(state: RefundState): Promise<RefundsView> {
  const answer = await refunds({ state, limit: '100' });
  expect(answer.status, answer.text).toBe(200);
  return answer.body as RefundsView;
}

async function refundNow(id: string): Promise<RefundView> {
  for (const state of ['owed', 'overpaid', 'settled'] as const) {
    const row = (await inState(state)).rows.find((refund) => refund.id === id);
    if (row === undefined) continue;
    expect(row.state).toBe(state);
    return row;
  }
  throw new Error(`the refund ${id} is in no list`);
}

async function ordersOf(business: BusinessFixture) {
  const seed = refundSeed({ sql, newId, placed }, business);
  const walletId = await holding(FULL_WALLET);
  const happened = async ({ orders, returns }: Omit<RefundStep, 'owed'>): Promise<void> => {
    await seed.stage({ orders, returns, owed: {} });
    await hear(business, seed.idOf('order'));
  };
  const refundOf = async (key: string): Promise<string> => {
    const [due] = await sql<{ id: string }>(
      `SELECT id::text FROM finance_due WHERE "returnId" = $1 OR ("returnId" IS NULL AND "codOrderId" = $1)`,
      [seed.idOf(key)],
    );
    if (due === undefined) throw new Error(`nothing was ever owed for ${key}`);
    return due.id;
  };
  const pay = async (key: string, amount: number) => enter(await refundOf(key), payment(walletId, amount));
  const paid = async (key: string, amount: number): Promise<string> => {
    const answer = await pay(key, amount);
    expect(answer.status, answer.text).toBe(201);
    const { id } = answer.body as PostedView;
    if (id === null) throw new Error(`the payment of ${key} has no id`);
    return id;
  };
  const given = async (): Promise<number> => FULL_WALLET - Number((await listed(walletId))?.balance);
  return { ...seed, walletId, happened, refundOf, pay, paid, given };
}

async function paidThenDeliveredAgain(business: BusinessFixture, cameBack: Readonly<Record<string, Goods>>) {
  const order = await ordersOf(business);
  const first = back({ A: 1 }, 10);
  await order.happened({ orders: { order: AB }, returns: { a: first } });
  const paymentId = await order.paid('a', 2_000);
  const reversed: CaseReturn = { ...first, state: 'reversed' };
  await order.happened({ orders: { order: { ...AB, end: 'away' } }, returns: { a: reversed } });
  const again = Object.entries(cameBack).map(([key, units], index) => [key, back(units, 14 + index)] as const);
  await order.happened({ orders: { order: AB }, returns: { a: reversed, ...Object.fromEntries(again) } });
  return { ...order, paymentId };
}

async function exchangePaidThenReturned(business: BusinessFixture) {
  const order = await ordersOf(business);
  await order.happened({ orders: { order: AB, exchange: FULL }, returns: { swap: swapped('planned', BOTH) } });
  await order.paid('exchange', 500);
  await order.happened({
    orders: { order: AB, exchange: { ...FULL, end: 'returned' } },
    returns: { swap: swapped('processed', BOTH) },
  });
  return order;
}

describe('a buyer who already got money for the order (D6346)', () => {
  it('gets nothing more for the same goods: the refusal names what was given, in both languages', async () => {
    const other = await writtenIn(b());
    const { refundOf, pay, given, walletId } = await paidThenDeliveredAgain(a(), { again: { A: 1 } });
    const refundId = await refundOf('again');
    const path = FINANCE_ROUTES.refundEntries.replace(':id', refundId);
    const refusedIn = async (language: string): Promise<string> => {
      const body = { ...payment(walletId, 2_000), idempotencyKey: randomUUID() };
      const answer = await store().rest('POST', `${path}?languageCode=${language}`, body);
      expect(refusalOf(answer)).toEqual([409, C.MORE_THAN_OWED]);
      expect(answer.body).toMatchObject({ refund: { proposed: 2_000, left: 0, heldElsewhere: 2_000 } });
      return (answer.body as { message: string }).message;
    };

    expect(await refusedIn('en')).toContain('2,000 DA was already given for this order on another refund');
    expect(await refusedIn('ar')).toContain('سبق إعطاء الزبون 2,000 د.ج');
    expect(refusalOf(await pay('again', 1))).toEqual([409, C.MORE_THAN_OWED]);

    expect(await given()).toBe(2_000);
    expect(await refundNow(refundId)).toMatchObject({ state: 'settled', amount: 2_000, paid: 0, left: 0 });
    expect(await refundNow(await refundOf('a'))).toMatchObject({
      ...{ state: 'overpaid', left: -2_000, heldElsewhere: 0, leftForOrder: 0 },
    });
    expect(await writtenIn(b())).toEqual(other);
  });

  it('gets the rest when more comes back: 1 000 of 3 000, and not one dinar more', async () => {
    const { refundOf, pay, paid, given } = await paidThenDeliveredAgain(a(), { again: BOTH });
    expect(await refundNow(await refundOf('again'))).toMatchObject({
      ...{ state: 'owed', proposed: 3_000, left: 1_000, heldElsewhere: 2_000, leftForOrder: 1_000 },
    });

    expect(refusalOf(await pay('again', 1_001))).toEqual([409, C.MORE_THAN_OWED]);
    await paid('again', 1_000);
    expect(refusalOf(await pay('again', 1))).toEqual([409, C.MORE_THAN_OWED]);

    expect(await given()).toBe(3_000);
  });

  it('gets 2 500 of 3 000 after 500 on an exchange that came back', async () => {
    const { pay, paid, given } = await exchangePaidThenReturned(a());

    expect(refusalOf(await pay('swap', 2_501))).toEqual([409, C.MORE_THAN_OWED]);
    await paid('swap', 2_500);

    expect(await given()).toBe(3_000);
  });

  it('may be paid again by what a correction takes off the first payment', async () => {
    const { refundOf, pay, paid, paymentId, given } = await paidThenDeliveredAgain(a(), { again: { A: 1 } });
    const correction = { kind: 'correction', correctsId: paymentId, amount: 500, note: 'never given' };
    expect((await enter(await refundOf('a'), correction)).status).toBe(201);

    expect(refusalOf(await pay('again', 501))).toEqual([409, C.MORE_THAN_OWED]);
    await paid('again', 500);

    expect(await given()).toBe(2_000);
  });

  it('gets one of two payments made on two refunds at the same moment', async () => {
    const order = await paidThenDeliveredAgain(a(), { again: { A: 1 }, later: { B: 1 } });
    const held = await heldTransaction(kit, a().businessId, (tx) =>
      kit
        .app()
        .get(CodOrderLocks)
        .byIdAscending(tx, [order.idOf('order')]),
    );
    const both = Promise.all([order.pay('again', 1_000), order.pay('later', 1_000)]);
    await untilWaiting(kit, 2);
    await held.commit();

    expect((await both).map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await order.given()).toBe(3_000);
  });
});

describe('a buyer whose parcel was found and got an order of its own', () => {
  it('gets the money of an exchange once, on whichever of its two parcels ended delivered', async () => {
    const order = await ordersOf(a());
    const ofFound = { exchange: 'found' };
    await order.happened({
      orders: { order: AB, exchange: FULL, found: { ...FULL, end: 'away' } },
      returns: { swap: swapped('planned', BOTH), other: swapped('void', BOTH, ofFound) },
    });
    await order.paid('exchange', 500);
    await order.happened({
      orders: { order: AB, exchange: { ...FULL, end: 'lost' }, found: FULL },
      returns: { swap: swapped('void', BOTH), other: swapped('planned', BOTH, ofFound) },
    });

    expect(refusalOf(await order.pay('found', 1))).toEqual([409, C.MORE_THAN_OWED]);
    expect(await refundNow(await order.refundOf('found'))).toMatchObject({
      ...{ state: 'settled', proposed: 500, left: 0, heldElsewhere: 500 },
    });
    expect(await order.given()).toBe(500);

    await order.happened({
      orders: { order: AB, exchange: { ...FULL, end: 'lost' }, found: { ...FULL, end: 'returned' } },
      returns: { swap: swapped('void', BOTH), other: swapped('processed', BOTH, ofFound) },
    });
    expect(refusalOf(await order.pay('other', 2_501))).toEqual([409, C.MORE_THAN_OWED]);
    await order.paid('other', 2_500);

    expect(await order.given()).toBe(3_000);
  });

  it('gets the money of a second sale whatever was given for the first', async () => {
    const order = await ordersOf(a());
    const first = back({ A: 1 }, 10);
    await order.happened({ orders: { order: AB, found: AB }, returns: { a: first } });
    await sql('UPDATE cod_order SET "foundParcelOfOrderId" = $2 WHERE id = $1', [
      order.idOf('found'),
      order.idOf('order'),
    ]);
    await order.paid('a', 2_000);
    await order.happened({
      orders: { order: { ...AB, end: 'away' }, found: AB },
      returns: { a: { ...first, state: 'reversed' }, second: back({ A: 1 }, 14, { of: 'found' }) },
    });
    await hear(a(), order.idOf('found'));

    expect(refusalOf(await order.pay('second', 2_001))).toEqual([409, C.MORE_THAN_OWED]);
    await order.paid('second', 2_000);

    expect(await order.given()).toBe(4_000);
  });
});

describe('the totals of the refunds', () => {
  it('count what was given too much once per order, with its exchanges', async () => {
    await store().asOwner(b());
    await paidThenDeliveredAgain(b(), { again: { A: 1 } });
    await paidThenDeliveredAgain(b(), { again: { A: 1 }, later: { B: 1 } });
    await paidThenDeliveredAgain(b(), { again: { B: 1 } });
    await exchangePaidThenReturned(b());

    const [owed, overpaid, settled] = [await inState('owed'), await inState('overpaid'), await inState('settled')];

    expect(owed.rows.map(({ left }) => left).sort()).toEqual([1_000, 1_000, 2_500]);
    expect(owed.total).toBe('3500');
    expect(overpaid.rows.map(({ left, leftForOrder }) => [left, leftForOrder]).sort()).toEqual([
      [-2_000, -1_000],
      [-2_000, 0],
      [-2_000, 1_000],
      [-500, 2_500],
    ]);
    expect(overpaid.total).toBe('-1000');
    expect(settled.rows.map(({ heldElsewhere }) => heldElsewhere)).toEqual([2_000, 2_000]);
    await store().asOwner(a());
  });
});
