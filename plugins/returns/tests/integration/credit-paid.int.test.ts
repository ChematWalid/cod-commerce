import type { GoodsFacts } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { type GivenRows, overRows, sameNumbers } from '../../../order-intake/tests/integration/given-rows-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { RefundFactsReader } from '../../application/refund-facts';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import { creditPaidSql } from '../../index';
import { anOrder, NOW, TX } from '../unit/corrected-returns-world';
import { exchangeKit } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(882);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = { ...dispatching, ...returns, ...exchangeKit(suite, orders, dispatching, returns) };

const [BUSINESS, OTHER_BUSINESS] = ['1', '9'];
const CREDIT = 1_000;
const SQL = creditPaidSql({
  ...{ business: '$1::bigint', exchanges: 'SELECT id AS "codOrderId" FROM cod_order WHERE "businessId" = $1::bigint' },
});
const NEVER = { deliveredAt: null, returnedAt: null, lostAt: null } as const;
const DELIVERED: GoodsFacts = { ...NEVER, status: 'Delivered', deliveredAt: NOW };
const ON_THE_WAY: GoodsFacts = { ...NEVER, status: 'Shipped' };
const ENDS: readonly GoodsFacts[] = [
  DELIVERED,
  ON_THE_WAY,
  { ...NEVER, status: 'Delivered' },
  { ...NEVER, status: 'Delivered', deliveredAt: NOW, returnedAt: NOW },
  { ...NEVER, status: 'Cancelled', deliveredAt: NOW },
  { ...NEVER, status: 'Returned', returnedAt: NOW },
  { ...NEVER, status: 'Returned', lostAt: NOW },
];

const chained = (...ends: readonly GoodsFacts[]): ReturnedOrder[] =>
  ends.map((end, index) =>
    anOrder(String(index + 1), { ...end, exchangeOfOrderId: index === 0 ? null : String(index) }),
  );

const rowsOf = (chain: readonly ReturnedOrder[], businessId: string = BUSINESS): GivenRows => ({
  cod_order: chain.map(({ id, storeId, status, deliveredAt, returnedAt, lostAt, exchangeOfOrderId }) => ({
    ...{ businessId, id, storeId, status, deliveredAt, returnedAt, lostAt, exchangeOfOrderId },
  })),
});

async function paidInCode(all: readonly ReturnedOrder[]): Promise<string[]> {
  const facts = new RefundFactsReader(
    { find: (_scope, _stores, id) => Promise.resolve(all.find((order) => order.id === id) ?? null) },
    { linesOf: () => Promise.resolve([]) },
    { foundOf: () => Promise.resolve(new Map()) },
  );
  const paid: string[] = [];
  for (const order of all) {
    if (order.exchangeOfOrderId === null) continue;
    const arrived = { ...order, ...DELIVERED, total: CREDIT, shippingPrice: 0, exchangeCredit: CREDIT };
    if ((await facts.of(TX, arrived, [])).goodsPaid === CREDIT) paid.push(order.id);
  }
  return paid;
}

describe('the exchanges whose credit was paid', { timeout: TEST_TIMEOUT_MS }, () => {
  const sql = <T>(statement: string, parameters: readonly unknown[] = []) =>
    kit.api().sql<T>(statement, [...parameters]);
  const paidIn = async (rows: GivenRows): Promise<string[]> =>
    (await overRows(sql)<{ codOrderId: string }>(SQL, [BUSINESS], rows))
      .map(({ codOrderId }) => codOrderId)
      .sort((left, right) => Number(left) - Number(right));

  it.each<[string, readonly ReturnedOrder[], string[]]>([
    ['one of a delivered order, whatever became of it', chained(DELIVERED, ON_THE_WAY), ['2']],
    ['none of an order that never arrived', chained(ON_THE_WAY, DELIVERED), []],
    ['each of a chain that arrived', chained(DELIVERED, DELIVERED, DELIVERED), ['2', '3']],
    ['those before the one that did not', chained(DELIVERED, ON_THE_WAY, DELIVERED, DELIVERED), ['2']],
    ['none when the first one did not', chained(ON_THE_WAY, DELIVERED, DELIVERED), []],
  ])('are %s', async (_case, chain, paid) => {
    expect(await paidIn(rowsOf(chain))).toEqual(paid);
  });

  it('are what the refunds count, over 500 orders', async () => {
    const upTo = sameNumbers(6_322);
    const all = Array.from({ length: 500 }, (_order, index) => {
      const isFirst = index === 0 || upTo(3) === 0;
      const end = upTo(2) === 0 ? ENDS[upTo(ENDS.length - 1)] : DELIVERED;
      return anOrder(String(index + 1), { ...end, exchangeOfOrderId: isFirst ? null : String(1 + upTo(index - 1)) });
    });
    const paid = await paidInCode(all);

    expect(paid.length).toBeGreaterThan(50);
    expect(await paidIn(rowsOf(all))).toEqual(paid);
  });

  it("are each business's own, also with the same rows", async () => {
    const ours = chained(DELIVERED, DELIVERED);
    const theirs = chained(ON_THE_WAY, DELIVERED, DELIVERED);
    const rowsOfBoth = [rowsOf(ours), rowsOf(theirs, OTHER_BUSINESS)].flatMap((rows) => rows['cod_order'] ?? []);

    expect(await paidIn({ cod_order: rowsOfBoth })).toEqual(['2']);
  });

  it('are read from a real exchange until the delivery of its order is taken back', async () => {
    const original = await kit.aDelivered(1);
    const exchange = await kit.exchange(original.codOrderId);
    const isPaid = async (business = suite.fixtures.a.businessId) =>
      (await sql<{ codOrderId: string }>(SQL, [business])).some(({ codOrderId }) => codOrderId === exchange.codOrderId);

    const before = [await isPaid(), await isPaid(suite.fixtures.b.businessId)];
    await kit.set(original.codOrderId, `status = 'Shipped', "deliveredAt" = NULL`);

    expect([...before, await isPaid()]).toEqual([true, false, false]);
  });
});
