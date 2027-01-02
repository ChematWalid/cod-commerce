import { describe, expect, it } from 'vitest';
import { refusing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit } from './dispatch-places-kit';
import { foundCountKit, type LostParcel } from './found-count-kit';
import { orderStockSuite } from './order-stock-kit';
import { stockKit } from './stock-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(472);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const counting = foundCountKit(suite, dispatching, orders);
const { kit, doubts, found, stock, unconfirmed } = counting;
const { onShelf, count, countTold, tenOnTheShelf, reasonsOf, sentOnce } = counting;
const { neverSent, saidShipped, provenNone, expectShelf } = counting;
const reads = stockReadsKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const bookOf = () => suite.app.get(LocationBook);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf });

const SHIPPED = ['order_dispatched', 'out', 2];
const atCarrierOf = async ({ variantId }: LostParcel) =>
  (await reads.listed({ limit: '100' })).find((variant) => variant.variantId === variantId)?.atCarrier;
const second = async ({ order, ...lost }: LostParcel, isAtCarrier = false): Promise<LostParcel> => ({
  ...lost,
  ...(await unconfirmed(isAtCarrier, order, { retryUnanswered: true })),
});
const calledJustNow = ({ parcelId }: LostParcel) =>
  kit.sql('UPDATE parcel SET "callStartedAt" = now() WHERE id = $1', [parcelId]);

describe.each([
  ['a member answers', neverSent, saidShipped, false],
  ['the carrier answers', provenNone, ({ parcelId }: LostParcel) => doubts.nextCheck(parcelId), true],
] as const)('a count while a parcel is in doubt: %s', { timeout: TEST_TIMEOUT_MS }, (who, denied, had, isAtCarrier) => {
  const COUNTS = [
    { title: '10 with the box', delta: 2, isCounted: true, books: 8, units: 10 },
    { title: '8 without it', delta: 0, isCounted: false, books: 8, units: 10 },
    { title: '9 with the box', delta: 1, isCounted: true, books: 7, units: 9 },
  ];

  it.each(COUNTS)('$title, never sent', async ({ title, delta, isCounted, books, units }) => {
    const lost = await tenOnTheShelf(`${title}, never sent, ${who}`, false);
    await countTold(lost.itemId, delta, isCounted);
    expect([await onShelf(lost.variantId), await atCarrierOf(lost)]).toEqual([books, 2]);

    await denied(lost);

    await expectShelf(lost, units);
    expect([await atCarrierOf(lost), await reasonsOf(lost.order)]).toEqual([0, []]);
  });

  it.each(COUNTS)('$title, and the carrier has it', async ({ title, delta, isCounted, books }) => {
    const lost = await tenOnTheShelf(`${title}, sent, ${who}`, isAtCarrier);
    await countTold(lost.itemId, delta, isCounted);

    await had(lost);

    await expectShelf(lost, books);
    expect([await atCarrierOf(lost), await reasonsOf(lost.order)]).toEqual([2, [SHIPPED]]);
  });
});

describe('a count beside more than one parcel of an order', { timeout: TEST_TIMEOUT_MS }, () => {
  it('asks nothing once another parcel left with the box, and an extra "no" changes nothing: 8 throughout', async () => {
    const first = await tenOnTheShelf('Box gone with the second', false);
    const shipments = (await stock.questionsOf(first.itemId)).map(({ shipmentId }) => ({
      shipmentId,
      isCounted: false,
    }));
    await sentOnce(first.order);
    expect(await stock.questionsOf(first.itemId)).toEqual([]);

    await count(first.itemId, 0);
    await count(first.itemId, 0, { shipments });
    expect(await onShelf(first.variantId)).toBe(8);
    await neverSent(first);

    await expectShelf(first, 8);
    expect(await atCarrierOf(first)).toBe(2);
  });

  it.each([
    ['never sent', false, 10, 0],
    ['found at the carrier', true, 8, 2],
  ] as const)(
    'the box came back with the second one and was counted, the first %s',
    async (title, isSent, units, away) => {
      const first = await tenOnTheShelf(`Back with the second, ${title}`, isSent);
      await kit.undispatched(first.order, await sentOnce(first.order));
      await countTold(first.itemId, 2, true);

      if (isSent) await doubts.nextCheck(first.parcelId);
      else await neverSent(first);

      await expectShelf(first, units);
      expect(await atCarrierOf(first)).toBe(away);
    },
  );

  it.each([
    ['10 with the box', 2, true],
    ['8 without it', 0, false],
  ] as const)(
    'asks once for two in doubt, %s: 10 when none was sent, 8 when one was',
    async (title, delta, isCounted) => {
      const none = await tenOnTheShelf(`None of two, ${title}`, false);
      const one = await tenOnTheShelf(`One of two, ${title}`, false);
      const [otherOfNone, otherOfOne] = [await second(none), await second(one)];
      for (const { itemId } of [none, one]) {
        expect(await stock.questionsOf(itemId)).toHaveLength(1);
        await countTold(itemId, delta, isCounted);
      }

      for (const parcel of [none, otherOfNone, one]) await neverSent(parcel);
      await saidShipped(otherOfOne);

      await expectShelf(none, 10);
      await expectShelf(one, 8);
    },
  );
});

describe('a count beside an older parcel that left before it', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['still in doubt', 'member'],
    ['proven by its carrier to be none', 'carrier'],
  ] as const)('gives the older one its units back when it is found, the newer %s: 8', async (title, by) => {
    const older = await tenOnTheShelf(`Left before the newer box, ${title}`);
    await neverSent(older);
    await count(older.itemId, -2);
    const newer = await second(older);
    expect(await onShelf(older.variantId)).toBe(6);
    await countTold(older.itemId, 2, true);
    expect(await onShelf(older.variantId)).toBe(6);
    if (by === 'member') await calledJustNow(newer);

    await doubts.takeOver();
    const { body } = await found.makeFor(older.order, older.parcelId);
    if (by === 'member') await neverSent(newer);

    expect(body).toMatchObject({ outcome: 'shipped' });
    expect(await dispatching.rowOf(newer.parcelId)).toMatchObject({ neverSentBy: by });
    await expectShelf(older, 8);
    expect(await atCarrierOf(older)).toBe(2);
  });
});

describe('a count beside one parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  it('may be made again when the first answer was wrong', async () => {
    const lost = await tenOnTheShelf('Counted twice', false);
    await countTold(lost.itemId, 0, false);
    await countTold(lost.itemId, 2, true);
    expect(await onShelf(lost.variantId)).toBe(8);

    await neverSent(lost);

    await expectShelf(lost, 10);
  });

  it('is right too when the parcel is found after "never sent"', async () => {
    const lost = await tenOnTheShelf('Found after all');
    await countTold(lost.itemId, 2, true);
    await neverSent(lost);
    await expectShelf(lost, 10);

    await doubts.takeOver();
    await found.makeFor(lost.order, lost.parcelId);

    await expectShelf(lost, 8);
  });

  it('asks nothing when it was made before the parcel left', async () => {
    const variantId = await kit.aProduct('Counted before');
    const { id: itemId } = await stock.counted({ variantId, quantity: 10, price: 900 });
    await count(itemId, 0);
    const lost = { ...(await unconfirmed(false, await kit.ordered(variantId, 2))), variantId, itemId };

    await neverSent(lost);

    await expectShelf(lost, 10);
  });

  it.each([
    ['refused', 5],
    ['confirmed', 3],
  ] as const)('is right when the carrier answers after it: %s', async (answer, units) => {
    const { variantId, itemId } = await kit.counted(`Being sent, ${answer}`);
    const order = await kit.ordered(variantId);

    await kit.handed(order, async (input, make) => {
      await countTold(itemId, 2, true);
      return answer === 'refused' ? refusing('wrongPhone')(input, make) : make();
    });
    await kit.consume(order);

    expect(await onShelf(variantId)).toBe(units);
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['yes', 2, true],
    ['no', 0, false],
  ] as const)('leaves 10 when the order is cancelled as never sent after a "%s"', async (answer, delta, isCounted) => {
    const lost = await tenOnTheShelf(`Cancelled after ${answer}`, false);
    await countTold(lost.itemId, delta, isCounted);

    const body = { neverSentParcelIds: [lost.parcelId] };
    const cancelled = await dispatching.api().rest('POST', `/orders/cancel/${lost.order.codOrderId}`, body);

    expect(cancelled.status, cancelled.text).toBe(200);
    await expectShelf(lost, 10);
  });
});

describe('a parcel that left from another location than the default', { timeout: TEST_TIMEOUT_MS }, () => {
  const fromTheShop = async (title: string, isAtCarrier = false) => {
    const variantId = await kit.aProduct(title);
    const { id: itemId } = await stock.counted({ variantId, quantity: 10, price: 900 });
    const [main, shop] = [await places.defaultId(), await places.depotWith(variantId, 2)];
    const sent = await unconfirmed(isAtCarrier, await kit.ordered(variantId, 2), { locationId: shop });
    return { ...sent, variantId, itemId, main, shop };
  };

  it.each([
    ['never sent', neverSent, 10],
    ['sent', saidShipped, 8],
  ] as const)('is asked about there only, %s', async (title, answered, units) => {
    const lost = await fromTheShop(`From the shop, ${title}`);
    expect(await stock.questionsOf(lost.itemId)).toEqual([]);
    expect(await stock.questionsOf(lost.itemId, { locationId: lost.shop })).toHaveLength(1);
    await count(lost.itemId, 0);

    await answered(lost);

    await expectShelf(lost, units);
    expect(await places.placesOf(lost.variantId)).toEqual({
      [lost.main]: 8,
      ...(units === 10 ? { [lost.shop]: 2 } : {}),
    });
    await places.expectPlacesToAddUp(lost.variantId);
  });

  it('keeps its location open until the doubt ends, so the question stays there', async () => {
    const lost = await fromTheShop('From a shop that wants to close');

    const closing = await stock.closeLocation(lost.shop);

    const { orderNumber } = await dispatching.orderRowOf(lost.order);
    expect(closing).toMatchObject({ status: 409, body: { code: 'inventory.location-awaits-answer', orderNumber } });
    expect(await stock.questionsOf(lost.itemId, { locationId: lost.shop })).toHaveLength(1);
  });
});
