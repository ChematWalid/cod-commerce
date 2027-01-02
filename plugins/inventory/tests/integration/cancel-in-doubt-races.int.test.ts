import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { JOIN_AS_COUNTING_SQL } from '../../../order-intake/tests/integration/deadlock-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { type LimitedStore, orderUsesKit } from '../../../order-ops/tests/integration/order-uses-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(454);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { settle, takeOver, inDoubt } = parcelDoubtKit(suite, dispatching, kit);
const { unconfirmed } = takeoverKit(suite, dispatching);
const uses = orderUsesKit(suite, orders);

const LOCK_ORDER_SQL = 'SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE';
const LOCK_OFFER_SQL = 'SELECT 1 FROM offers_offer WHERE id = $1 FOR UPDATE';

const codeOf = (answer: Parameters<typeof fieldsOf>[0]) => [answer.status, fieldsOf(answer)['code']];
const cancel = ({ codOrderId }: ConfirmedOrder, parcelId: string) =>
  dispatching.api().rest('POST', `/orders/cancel/${codOrderId}`, { neverSentParcelIds: [parcelId] });
const statusOf = async (order: ConfirmedOrder) => (await dispatching.orderRowOf(order))['status'];

afterEach(() => dispatching.api().asOwner(kit.a()));

describe('cancelling an order in doubt at the same time as another flow', { timeout: TEST_TIMEOUT_MS }, () => {
  let limited: LimitedStore;
  beforeAll(async () => {
    limited = await uses.limitedStoreOf(kit.a());
  });

  it.each([
    ['the order placed', ['place', 'cancel']],
    ['the cancel', ['cancel', 'place']],
  ] as const)(
    'an order placed with the same offer and product and the cancel both finish, %s first',
    async (first, turns) => {
      const digit = first === 'the cancel' ? '1' : '2';
      const placed = await uses.placeFor(limited, `055582000${digit}`);
      await orders.move(limited.store, placed.orderId, 'Confirmed');
      const order = { ...placed, storeId: limited.store.id };
      const before = { uses: await uses.usesOf(limited), level: await kit.levelOf(limited.plain) };
      const { parcelId } = await unconfirmed(false, order);
      const draft = await uses.draftFor(limited, `055583000${digit}`);
      await dispatching.api().asOwner(kit.a());
      const sides = {
        place: (): Promise<unknown> => uses.submitDraft(limited, draft),
        cancel: async (): Promise<unknown> => (await cancel(order, parcelId)).status,
      };

      const finished = await kit.whileHeld(
        LOCK_OFFER_SQL,
        limited.offerId,
        turns.map((turn) => sides[turn]),
      );

      expect(finished.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
      expect(finished[turns.indexOf('cancel')]).toMatchObject({ value: 200 });
      expect(await uses.usesOf(limited)).toEqual(before.uses);
      expect(await kit.levelOf(limited.plain)).toEqual(before.level);
    },
  );

  it.each([
    [
      'the carrier',
      ['late yes', 'cancel'],
      [409, 'order-ops.parcel-answer-outdated'],
      { status: 'Shipped', onHand: 3 },
    ],
    ['the cancel', ['cancel', 'late yes'], [200, undefined], { status: 'Cancelled', onHand: 5 }],
  ] as const)('against a late yes, %s first', async (first, turns, answered, { status, onHand }) => {
    const { variantId, order, parcelId } = await inDoubt(`Late yes against the cancel, ${first} first`);
    const sides = {
      'late yes': async (): Promise<unknown> => takeOver(),
      cancel: async (): Promise<unknown> => codeOf(await cancel(order, parcelId)),
    };

    const finished = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      turns.map((turn) => sides[turn]),
    );

    expect(finished[turns.indexOf('cancel')]).toEqual({ status: 'fulfilled', value: answered });
    expect(await statusOf(order)).toBe(status);
    expect(await kit.levelOf(variantId)).toEqual({ onHand, allocated: 0 });
  });

  it.each([
    ['the count', ['count', 'release'], [200, 200], 4],
    ['the release', ['release', 'count'], [200, 409], 5],
  ] as const)('a count of one less and the units coming back, %s first', async (first, turns, answered, onHand) => {
    const { variantId, itemId, order, parcelId } = await inDoubt(`Counted while released, ${first}`);
    const shipments = (await stock.questionsOf(itemId)).map(({ shipmentId }) => ({ shipmentId, isCounted: false }));
    const body = { delta: -1, reason: 'stock_count', shipments };
    const sides = {
      count: async (): Promise<unknown> => (await stock.adjust(itemId, body)).status,
      release: async (): Promise<unknown> => (await settle(order, { parcelId, answer: 'neverSent' })).status,
    };

    const finished = await kit.whileHeld(
      LOCK_LEVEL_SQL,
      variantId,
      turns.map((turn) => sides[turn]),
    );

    expect(finished).toEqual(answered.map((value) => ({ status: 'fulfilled', value })));
    expect(await kit.levelOf(variantId)).toEqual({ onHand, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('the start of a count against a release', { timeout: TEST_TIMEOUT_MS }, () => {
  const REFUSED = [409, 'inventory.order-in-doubt'];
  const DONE = [200, undefined];

  it.each([
    ['the count', ['count', 'release'], [REFUSED, DONE]],
    ['the release', ['release', 'count'], [DONE, DONE]],
  ] as const)('ends with the units on the shelf and held once, %s first', async (first, turns, answered) => {
    const variantId = await kit.aProduct(`Count started while released, ${first}`);
    const { order, parcelId } = await unconfirmed(false, await kit.ordered(variantId));
    const start = () => stock.batch([{ variantId, quantity: 5 }]);
    const sides = {
      count: async (): Promise<unknown> => codeOf(await start()),
      release: async (): Promise<unknown> => codeOf(await settle(order, { parcelId, answer: 'neverSent' })),
    };

    const finished = await kit.whileHeld(
      JOIN_AS_COUNTING_SQL,
      variantId,
      turns.map((turn) => sides[turn]),
    );
    if (first === 'the count') expect((await start()).status).toBe(200);

    expect(finished).toEqual(answered.map((value) => ({ status: 'fulfilled', value })));
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });
});
