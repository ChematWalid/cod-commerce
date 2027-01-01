import { FoundOrderPlacer } from '@cod/plugin-order-intake';
import type { PermissionKey } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { JOIN_AS_COUNTING_SQL } from '../../../order-intake/tests/integration/deadlock-kit';
import { LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { foundOrderKit } from './found-order-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { editedSinceKit, parcelDoubtKit } from './parcel-doubt-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(468);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const doubts = parcelDoubtKit(suite, dispatching, kit);
const found = foundOrderKit(dispatching, kit, doubts);
const editedSince = editedSinceKit(orders, kit, doubts);
const { unconfirmed } = takeoverKit(suite, dispatching);
const stock = stockApiKit(dispatching);

const SETTLES: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.parcels.settle-doubt'];
const codeOf = (answer: Parameters<typeof fieldsOf>[0]) => [answer.status, fieldsOf(answer)['code']];
const waitingForAClick = async (title: string) => {
  const edited = await editedSince(title);
  await doubts.takeOver();
  return { ...edited, click: () => found.makeFor(edited.order, edited.parcelId) };
};

describe('a click that makes an order, against the stock', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['the click', ['click', 'sell']],
    ['the sale', ['sell', 'click']],
  ] as const)('makes it also when the last units are sold meanwhile, %s first', async (first, turns) => {
    const { order, variantId, click } = await waitingForAClick(`Last units, ${first}`);
    const sides = {
      click: async (): Promise<unknown> => (await click()).status,
      sell: (): Promise<unknown> => kit.ordered(variantId, 5, kit.a(), '+213555190091'),
    };

    const finished = await kit.whileHeld(
      LOCK_LEVEL_SQL,
      variantId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(await found.onlyOwnOrderOf(order));

    expect(finished[turns.indexOf('click')]).toEqual({ status: 'fulfilled', value: 200 });
    expect(await kit.levelOf(variantId)).toMatchObject({ onHand: 3 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['the click', ['click', 'count']],
    ['the count', ['count', 'click']],
  ] as const)('and the start of counting both finish, %s first', async (first, turns) => {
    const variantId = await kit.aProduct(`Counted meanwhile, ${first}`);
    const { order, parcelId } = await unconfirmed(true, await kit.ordered(variantId));
    await doubts.settle(order, { parcelId, answer: 'neverSent' });
    await kit.cancelOrder(order);
    await doubts.takeOver();
    const sides = {
      click: async (): Promise<unknown> => (await found.makeFor(order, parcelId)).status,
      count: async (): Promise<unknown> => (await stock.batch([{ variantId, quantity: 5 }])).status,
    };

    const finished = await kit.whileHeld(
      JOIN_AS_COUNTING_SQL,
      variantId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(await found.onlyOwnOrderOf(order));

    expect(finished).toEqual([200, 200].map((value) => ({ status: 'fulfilled', value })));
    await kit.expectBooksToAgree(variantId);
  });

  it('names what the shelf was short of when the product takes no order once it is out', async () => {
    const { order, itemId, variantId, click } = await waitingForAClick('Not sold when out');
    await kit.sellWhenOut(variantId, false);
    expect((await stock.adjust(itemId, { delta: -5, reason: 'stock_count' })).status).toBe(200);

    const { body } = await click();
    await kit.consume(await found.onlyOwnOrderOf(order));

    expect(body).toMatchObject({ outcome: 'ownOrder', shortItems: [expect.stringContaining('Not sold when out')] });
    await kit.expectBooksToAgree(variantId);
  });
});

describe('a product deleted while the order is made', { timeout: TEST_TIMEOUT_MS }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('makes nothing, moves no stock, and the page says why', async () => {
    const { order, variantId, click } = await waitingForAClick('Deleted meanwhile');
    vi.spyOn(suite.app.get(FoundOrderPlacer), 'canPlace').mockImplementationOnce(async () => {
      await kit.sql('UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [variantId]);
      return true;
    });

    const { body } = await click();

    expect(body).toMatchObject({ outcome: 'ownOrderFailed', ownOrder: null });
    expect(await found.ownOrdersOf(order)).toEqual([]);
    expect(await found.doubtsOf(order)).toMatchObject([{ blockedBy: 'productDeleted', answers: [] }]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
  });
});

describe('a member of one of the two stores', { timeout: TEST_TIMEOUT_MS }, () => {
  afterEach(() => dispatching.api().asOwner(kit.a()));

  it('makes the order only in their own store', async () => {
    const { order, click } = await waitingForAClick('One store only');
    const [own, other] = kit.a().stores;

    await dispatching.api().asMember(kit.a(), SETTLES, [other]);
    const elsewhere = await click();
    const madeElsewhere = await found.ownOrdersOf(order);
    await dispatching.api().asMember(kit.a(), SETTLES, [own]);
    const inTheirs = await click();

    expect([elsewhere.status, madeElsewhere, inTheirs.status]).toEqual([404, [], 200]);
  });
});

describe('an order made for a found parcel, once it was taken back', { timeout: TEST_TIMEOUT_MS }, () => {
  it('keeps its goods, and is never restored after a cancel', async () => {
    const { order, parcelId, variantId } = await editedSince('Only cancelled');
    const made = await found.foundByTheCarrier(order, parcelId);
    await kit.undispatched(made, made.parcelId);

    const edited = await orders.edit(
      made.codOrderId,
      await orders.bodyOf(made.codOrderId, [{ variantId, quantity: 1 }]),
    );
    const listed = fieldsOf({ ...edited, body: await found.detailOf(made) })['allowedActions'];
    const cancelled = await dispatching.api().rest('POST', `/orders/cancel/${made.codOrderId}`, {});
    const restored = await dispatching.api().rest('PATCH', `/orders/${made.codOrderId}`, { status: 'pending' });

    expect(codeOf(edited)).toEqual([409, 'order-ops.order-not-editable']);
    expect(listed).toEqual(expect.arrayContaining(['cancel']));
    expect(listed).not.toEqual(expect.arrayContaining(['edit_items']));
    expect(cancelled.status).toBe(200);
    expect(codeOf(restored)).toEqual([409, 'order-ops.found-parcel-restore-refused']);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });
});
