import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { foundCountKit } from './found-count-kit';
import { orderStockSuite } from './order-stock-kit';

const suite = orderStockSuite(472);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const counting = foundCountKit(suite, dispatching, orders);
const { kit, doubts, found, stock, unconfirmed } = counting;
const { onShelf, count, tenOnTheShelf, reasonsOf, sentOnce } = counting;
const { neverSent, provenNone, expectShelf } = counting;

const TAKEN_OFF = ['never_sent_after_count', 'out', 2];

describe('a parcel in doubt that never left', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['a member says so', neverSent],
    ['the carrier proves it', provenNone],
  ])('counted meanwhile, then %s: 10, and the history says why', async (title, answered) => {
    const lost = await tenOnTheShelf(`Counted, ${title}`, false);
    expect(await onShelf(lost.variantId)).toBe(8);
    await count(lost.itemId, 2);

    await answered(lost);

    await expectShelf(lost, 10);
    expect(await reasonsOf(lost.order)).toEqual([TAKEN_OFF]);
  });

  it.each([
    ['not counted', null, 10],
    ['counted before it was sent', 'before', 10],
    ['counted after the answer', 'after', 10],
  ] as const)('%s: nothing is taken off', async (title, when, units) => {
    const variantId = await kit.aProduct(`Never left, ${title}`);
    const { id: itemId } = await stock.counted({ variantId, quantity: 10, price: 900 });
    if (when === 'before') await count(itemId, 0);
    const lost = { ...(await unconfirmed(false, await kit.ordered(variantId, 2))), variantId, itemId };

    await neverSent(lost);
    if (when === 'after') await count(itemId, 0);

    await expectShelf(lost, units);
    expect(await reasonsOf(lost.order)).toEqual([]);
  });

  it('only another location was counted: 10 at its own', async () => {
    const lost = await tenOnTheShelf('Never left, counted elsewhere', false);
    const shop = await stock.located({ name: `Shop ${lost.variantId}` });
    await count(lost.itemId, 0, { locationId: shop });

    await neverSent(lost);

    await expectShelf(lost, 10);
  });

  it('counted, and the order cancelled after the answer: still 10', async () => {
    const lost = await tenOnTheShelf('Counted, never sent, cancelled', false);
    await count(lost.itemId, 2);
    await neverSent(lost);

    await kit.cancelOrder(lost.order);

    await expectShelf(lost, 10);
  });

  it('counted, then found after all: the count had been right without it, so 10 stay', async () => {
    const lost = await tenOnTheShelf('Counted, never sent, found');
    await count(lost.itemId, 2);
    await neverSent(lost);
    await expectShelf(lost, 10);

    await doubts.takeOver();
    await found.makeFor(lost.order, lost.parcelId);

    await expectShelf(lost, 10);
  });
});

describe('a parcel that never left beside another one', { timeout: TEST_TIMEOUT_MS }, () => {
  it('counted before the second one left: 10, and 8 once the first is answered for', async () => {
    const first = await tenOnTheShelf('Counted before the second', false);
    await count(first.itemId, 2);
    await sentOnce(first.order);

    await neverSent(first);

    await expectShelf(first, 8);
  });

  it('counted after the second one left: 8 throughout', async () => {
    const first = await tenOnTheShelf('Counted after the second', false);
    await sentOnce(first.order);
    await count(first.itemId, 0);

    await neverSent(first);

    await expectShelf(first, 8);
  });

  it.each([2, 3])('counted, %i in doubt and none sent: 10 after the last answer', async (parcels) => {
    const first = await tenOnTheShelf(`${String(parcels)} that never left`, false);
    await count(first.itemId, 2);
    const parcelIds = [first.parcelId];
    while (parcelIds.length < parcels) {
      parcelIds.push((await unconfirmed(false, first.order, { retryUnanswered: true })).parcelId);
    }

    for (const parcelId of parcelIds.slice(0, -1)) {
      await neverSent({ ...first, parcelId });
      expect(await onShelf(first.variantId)).toBe(8);
    }
    await neverSent({ ...first, parcelId: parcelIds.at(-1) ?? '' });

    await expectShelf(first, 10);
  });

  it('counted while the second one was out, then taken back, heard late and twice: history and shelf agree', async () => {
    const first = await tenOnTheShelf('Heard late', false);
    const second = await sentOnce(first.order);
    await count(first.itemId, 0);
    await kit.undispatched(first.order, second);

    await neverSent(first);

    await expectShelf(first, 10);
    expect(await reasonsOf(first.order)).toEqual([]);
  });
});

describe('a count and the answer at the same moment', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['the count', ['count', 'answer'], 10],
    ['the answer', ['answer', 'count'], 12],
  ] as const)('both finish and the units are judged once, %s first', async (first, turns, units) => {
    const lost = await tenOnTheShelf(`Counted while answered, ${first}`, false);
    const sides = { count: () => count(lost.itemId, 2), answer: () => neverSent(lost) };

    const finished = await kit.whileHeld(
      LOCK_LEVEL_SQL,
      lost.variantId,
      turns.map((turn) => sides[turn]),
    );

    expect(finished.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    await expectShelf(lost, units);
  });
});
