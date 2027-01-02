import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { consumerKit } from '../../../returns/tests/integration/consumer-kit';
import { exchangeKit } from '../../../returns/tests/integration/exchange-kit';
import { foundExchangeKit } from '../../../returns/tests/integration/found-exchange-kit';
import { processKit } from '../../../returns/tests/integration/process-kit';
import { returnsKit } from '../../../returns/tests/integration/returns-kit';
import { REFUND_TOPICS } from '../../infrastructure/dues/refund-due.consumer';
import { refundEventsKit, refundEventsSuite } from './refund-events-kit';

const suite = refundEventsSuite(475);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const exchanges = exchangeKit(suite, orders, dispatching, returns);
const kit = { ...returns, ...consumerKit(suite, dispatching), ...exchanges };
const { foundFor, foundAfter, heardTwice } = foundExchangeKit(suite, dispatching, kit);
const { processReturn, goodsOf } = processKit(dispatching);
const { deliver, proposedFor } = refundEventsKit(suite, returns);

const heardByFinance = async (...told: readonly ConfirmedOrder[]): Promise<void> => {
  for (const order of [...told, ...told]) await deliver(order, REFUND_TOPICS);
};

describe('the refund on an exchange whose first parcel was found', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => dispatching.api().asOwner(suite.fixtures.a));

  const sentAgainAndFound = async () => {
    const again = { parcelId: '' };
    const made = await foundAfter(async ({ exchange }) => {
      again.parcelId = await kit.dispatched(exchange);
    });
    const { owed } = made.exchange.amounts;
    expect(owed).toBeGreaterThan(0);
    return { ...made, sent: { ...made.exchange, ...again }, owed: [{ returnId: null, amounts: [String(owed)] }] };
  };

  it('is owed once, on the one sent again, when both were delivered', async () => {
    const { original, sent, found, owed } = await sentAgainAndFound();

    await heardTwice(sent, 'delivered');
    await heardTwice(found, 'delivered');
    await heardByFinance(original, sent, found);

    expect([await proposedFor(sent), await proposedFor(found)]).toEqual([owed, []]);
    expect(await proposedFor(original)).toEqual([]);
  });

  it('is owed once, on the found one, when the one sent again was lost', async () => {
    const { original, sent, found, owed } = await sentAgainAndFound();

    await kit.markLost(sent.parcelId);
    await kit.consume(sent.codOrderId);
    await heardTwice(found, 'delivered');
    await heardByFinance(original, sent, found);

    expect([await proposedFor(sent), await proposedFor(found)]).toEqual([[], owed]);
    expect(await proposedFor(original)).toEqual([]);
  });
});

describe('the refund on an ordinary order made for a found parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => dispatching.api().asOwner(suite.fixtures.a));

  const cutToOneUnit = async ({ codOrderId }: ConfirmedOrder): Promise<void> => {
    const variantId = orders.variantOf(suite.fixtures.a.stores[0]);
    const { answer } = await orders.editAtPreview(
      codOrderId,
      await orders.bodyOf(codOrderId, [{ variantId, quantity: 1 }]),
    );
    expect(answer.status, JSON.stringify(answer.body)).toBeLessThan(300);
  };
  const paidForGoods = async (order: ConfirmedOrder): Promise<string> => {
    const { total, shippingPrice } = await dispatching.orderRowOf(order);
    return String(Number(total) - Number(shippingPrice));
  };
  const allCameBack = async (order: ConfirmedOrder, quantity: number): Promise<string> => {
    const { codOrderId } = order;
    const returnId = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity });
    const came = { ...(await goodsOf(codOrderId)), totalQuantity: quantity, damageQuantity: 0 };
    const processed = await processReturn(returnId, { products: [came] });
    expect(processed.status, processed.text).toBe(200);
    return returnId;
  };

  it('is what was paid for its own goods, and the first order keeps its own', async () => {
    const first = await dispatching.confirmed(undefined, 2);
    const again = { parcelId: '' };
    const found = await foundFor(first, async () => {
      await cutToOneUnit(first);
      again.parcelId = await kit.dispatched(first);
    });
    await heardTwice({ ...first, ...again }, 'delivered');
    await heardTwice(found, 'delivered');

    const ofFound = await allCameBack(found, 2);
    await heardByFinance(first, found);
    const beforeItsOwn = await proposedFor(first);
    const ofFirst = await allCameBack(first, 1);
    await heardByFinance(first, found);

    const [paidForFound, paidForFirst] = [await paidForGoods(found), await paidForGoods(first)];
    expect(paidForFound).not.toBe(paidForFirst);
    expect(beforeItsOwn).toEqual([]);
    expect(await proposedFor(found)).toEqual([{ returnId: ofFound, amounts: [paidForFound] }]);
    expect(await proposedFor(first)).toEqual([{ returnId: ofFirst, amounts: [paidForFirst] }]);
  });
});
