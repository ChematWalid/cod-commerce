import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { foundOrderKit } from './found-order-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(469);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const back = returnStockKit(suite, dispatching, kit);
const doubts = parcelDoubtKit(suite, dispatching, kit);
const found = foundOrderKit(dispatching, kit, doubts);
const stock = stockApiKit(dispatching);
const { unconfirmed } = takeoverKit(suite, dispatching);
const { twoPacksAndAShirt } = packStockKit(suite, orders, kit);

const onShelf = async (variantId: string) => (await kit.levelOf(variantId)).onHand;
const count = async (itemId: string, delta: number) => {
  const answer = await stock.adjust(itemId, { delta, reason: 'stock_count' });
  expect(answer.status, answer.text).toBe(200);
};
const tenOnTheShelf = async (title: string) => {
  const variantId = await kit.aProduct(title);
  const { id: itemId } = await stock.counted({ variantId, quantity: 10, price: 900 });
  const lost = await unconfirmed(true, await kit.ordered(variantId, 2));
  return { ...lost, variantId, itemId };
};
type Lost = Awaited<ReturnType<typeof tenOnTheShelf>>;
const givenBack = async (title: string, counted: number | null): Promise<Lost> => {
  const lost = await tenOnTheShelf(title);
  await doubts.settle(lost.order, { parcelId: lost.parcelId, answer: 'neverSent' });
  await kit.cancelOrder(lost.order);
  expect(await onShelf(lost.variantId)).toBe(10);
  if (counted !== null) await count(lost.itemId, counted - 10);
  return lost;
};
const madeFor = async ({ order, parcelId }: Lost) => {
  const made = await found.foundByTheCarrier(order, parcelId);
  await kit.consume(made);
  return made;
};
const reasonsOf = async (order: Parameters<typeof kit.historyOf>[0]) =>
  (await kit.historyOf(order)).map(({ reason, direction, quantity }) => [reason, direction, quantity]).sort();

const LEFT = ['order_dispatched', 'out', 2];
const KEPT = ['found_after_count', 'in', 2];

describe('a parcel found after "never sent"', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is not taken from a shelf counted since: 8 there and 2 at the carrier, and the history says why', async () => {
    const atStart = await back.atCarrier();
    const lost = await givenBack('Counted since', 8);

    const made = await madeFor(lost);

    expect([await onShelf(lost.variantId), (await back.atCarrier()) - atStart]).toEqual([8, 2]);
    expect(await reasonsOf(made)).toEqual([KEPT, LEFT]);
    await kit.expectBooksToAgree(lost.variantId);
  });

  it('is taken from a shelf nobody counted, as before', async () => {
    const lost = await givenBack('Not counted since', null);

    const made = await madeFor(lost);

    expect(await onShelf(lost.variantId)).toBe(8);
    expect(await reasonsOf(made)).toEqual([LEFT]);
    await kit.expectBooksToAgree(lost.variantId);
  });

  it('makes the shelf 10 again when it comes back', async () => {
    const lost = await givenBack('Counted, then returned', 8);
    const made = await madeFor(lost);

    await kit.hear(made.parcelId, 'returned');
    await kit.consume(made);
    await back.cameBack(made, 2, { arrived: 2 });

    expect(await onShelf(lost.variantId)).toBe(10);
    await kit.expectBooksToAgree(lost.variantId);
  });

  it('leaves the shelf at 8 when it is lost, and the loss is told once', async () => {
    const lost = await givenBack('Counted, then lost', 8);
    const made = await madeFor(lost);

    await back.markLost(made.parcelId);
    await kit.consume(made);

    expect(await onShelf(lost.variantId)).toBe(8);
    expect(await reasonsOf(made)).toEqual([KEPT, LEFT, ['parcel_lost', 'out', 2]]);
    await kit.expectBooksToAgree(lost.variantId);
  });

  it('is not taken twice either when its own order follows it again', async () => {
    const lost = await tenOnTheShelf('Followed again after a count');
    await doubts.settle(lost.order, { parcelId: lost.parcelId, answer: 'neverSent' });
    await count(lost.itemId, -2);
    await doubts.takeOver();

    const clicked = await found.makeFor(lost.order, lost.parcelId);
    await kit.consume(lost.order);

    expect(clicked.body).toMatchObject({ outcome: 'shipped' });
    expect(await onShelf(lost.variantId)).toBe(8);
    await kit.expectBooksToAgree(lost.variantId);
  });

  it('is judged for each product of a pack by itself', async () => {
    const { shirt, cap, order } = await twoPacksAndAShirt('Packs counted since');
    const { parcelId } = await unconfirmed(true, order);
    await doubts.settle(order, { parcelId, answer: 'neverSent' });
    await kit.cancelOrder(order);
    const [item] = await kit.sql<{ id: string }>('SELECT id::text AS id FROM inventory_item WHERE "variantId" = $1', [
      cap,
    ]);
    await count(item?.id ?? '', -2);

    await found.foundByTheCarrier(order, parcelId);

    expect([await onShelf(shirt), await onShelf(cap)]).toEqual([2, 3]);
    for (const id of [shirt, cap]) await kit.expectBooksToAgree(id);
  });
});

describe('a parcel found after the order was sent again', { timeout: TEST_TIMEOUT_MS }, () => {
  const sentAgain = async (title: string) => {
    const lost = await tenOnTheShelf(title);
    const agentId = await dispatching.account('finds');
    await dispatching.dispatch({ ids: [lost.order.codOrderId], agentId, retryUnanswered: true });
    const second = dispatching.jobs[0]?.parcelId ?? '';
    await dispatching.run(second);
    await kit.consume(lost.order);
    expect(await onShelf(lost.variantId)).toBe(8);
    return { ...lost, second };
  };
  const foundNow = async ({ order, parcelId }: Lost) => {
    await doubts.nextCheck(parcelId);
    const made = await found.onlyOwnOrderOf(order);
    await kit.consume(made);
  };

  it.each([
    ['counted since: what was counted stays', true],
    ['not counted since: its units leave now', false],
  ])('%s', async (title, isCounted) => {
    const lost = await sentAgain(`Sent again, ${title}`);
    if (isCounted) await count(lost.itemId, -2);

    await foundNow(lost);

    expect(await onShelf(lost.variantId)).toBe(6);
    await kit.expectBooksToAgree(lost.variantId);
  });

  it('from before the update, with no count number: its units leave as they always did', async () => {
    const lost = await sentAgain('Sent again before the update');
    await kit.sql('UPDATE goods_move SET "retakenCounts" = NULL WHERE "variantId" = $1', [lost.variantId]);
    await count(lost.itemId, -2);

    await foundNow(lost);

    expect(await onShelf(lost.variantId)).toBe(4);
    await kit.expectBooksToAgree(lost.variantId);
  });

  it('keeps what was counted when the second parcel is taken back and the first one is then found', async () => {
    const lost = await sentAgain('Second one taken back after a count');
    await count(lost.itemId, -2);

    await kit.undispatched(lost.order, lost.second);
    const afterTakeBack = await onShelf(lost.variantId);
    await doubts.nextCheck(lost.parcelId);
    await kit.consume(lost.order);

    expect([afterTakeBack, await onShelf(lost.variantId)]).toEqual([8, 8]);
    expect(await found.ownOrdersOf(lost.order)).toEqual([]);
    await kit.expectBooksToAgree(lost.variantId);
  });
});

describe('a count and a find at the same moment', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['the count', ['count', 'find'], 8],
    ['the find', ['find', 'count'], 6],
  ] as const)('both finish and the units are judged once, %s first', async (first, turns, left) => {
    const lost = await givenBack(`Counted while found, ${first}`, null);
    await doubts.takeOver();
    const sides = {
      count: (): Promise<unknown> => count(lost.itemId, -2),
      find: async (): Promise<unknown> => (await found.makeFor(lost.order, lost.parcelId)).status,
    };

    const finished = await kit.whileHeld(
      LOCK_LEVEL_SQL,
      lost.variantId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(await found.onlyOwnOrderOf(lost.order));

    expect(finished.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    expect(await onShelf(lost.variantId)).toBe(left);
    await kit.expectBooksToAgree(lost.variantId);
  });

  it('two checks at once give the units back once', async () => {
    const lost = await givenBack('Two checks after a count', 8);
    await doubts.forgetAnswer(lost.parcelId);

    await kit.whileHeld<unknown>(LOCK_LEVEL_SQL, lost.variantId, [doubts.takeOver, doubts.takeOver]);
    await doubts.nextCheck(lost.parcelId);
    const made = await found.onlyOwnOrderOf(lost.order);
    await kit.consume(made);

    expect(await reasonsOf(made)).toEqual([KEPT, LEFT]);
    expect(await onShelf(lost.variantId)).toBe(8);
  });
});
