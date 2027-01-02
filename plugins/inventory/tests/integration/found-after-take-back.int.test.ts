import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { foundCountKit, type LostParcel } from './found-count-kit';
import { orderStockSuite } from './order-stock-kit';

const suite = orderStockSuite(471);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const counting = foundCountKit(suite, dispatching, orders);
const { kit, doubts, found, unconfirmed } = counting;
const { onShelf, count, countTold, tenOnTheShelf, reasonsOf, sentOnce } = counting;

const expectShelfInDoubt = async ({ order, variantId }: LostParcel, units: number): Promise<void> => {
  await kit.consume(order);
  expect(await onShelf(variantId)).toBe(units);
};
const expectShelf = async (parcel: LostParcel, units: number): Promise<void> => {
  await expectShelfInDoubt(parcel, units);
  await kit.expectBooksToAgree(parcel.variantId);
};
const putBackFor = async ({ order }: LostParcel) =>
  (await reasonsOf(order)).filter(([reason]) => reason === 'found_after_count');

describe('a second parcel taken back while the first is in doubt', { timeout: TEST_TIMEOUT_MS }, () => {
  const takenBack = async (title: string, counted: number | null, isAtCarrier = true) => {
    const first = await tenOnTheShelf(title, isAtCarrier);
    const second = await sentOnce(first.order);
    await expectShelf(first, 8);
    if (counted !== null) await count(first.itemId, counted - 8);
    await kit.undispatched(first.order, second);
    await expectShelfInDoubt(first, counted ?? 8);
    expect(await putBackFor(first)).toEqual([]);
    return first;
  };

  it('a count, then "never sent": the shelf and the books are 10', async () => {
    const first = await takenBack('Taken back, never sent', 8, false);

    await doubts.settle(first.order, { parcelId: first.parcelId, answer: 'neverSent' });

    await expectShelf(first, 10);
  });

  it("a count, then the carrier's proof that it has none: 10", async () => {
    const first = await takenBack('Taken back, proven none', 8, false);
    await kit.sql(`UPDATE parcel SET "callStartedAt" = "callStartedAt" - interval '2 hours' WHERE id = $1`, [
      first.parcelId,
    ]);

    await doubts.nextCheck(first.parcelId);

    expect(await dispatching.rowOf(first.parcelId)).toMatchObject({ neverSentBy: 'carrier' });
    await expectShelf(first, 10);
  });

  it('a count, then the first one is found: 6 until then, 8 after', async () => {
    const first = await takenBack('Taken back, found', 6);

    await doubts.nextCheck(first.parcelId);

    await expectShelf(first, 8);
    expect(await putBackFor(first)).toEqual([['found_after_count', 'in', 2]]);
    expect(await found.ownOrdersOf(first.order)).toEqual([]);
  });

  it('a count, then a third dispatch leaves with the units: 6, and 6 once the first one is found', async () => {
    const first = await takenBack('Taken back, sent a third time', 6);
    await sentOnce(first.order);
    await expectShelf(first, 6);

    await doubts.nextCheck(first.parcelId);
    await kit.consume(await found.onlyOwnOrderOf(first.order));

    await expectShelf(first, 6);
  });

  it('a count only after the take-back is right already: 8, and 8 once the first one is found', async () => {
    const first = await takenBack('Counted after the take-back', null);
    await countTold(first.itemId, 0, false);

    await doubts.nextCheck(first.parcelId);

    await expectShelf(first, 8);
    expect(await putBackFor(first)).toEqual([]);
  });

  it('a count, "never sent" by mistake, then found: 8 each time', async () => {
    const first = await takenBack('Taken back, never sent by mistake', 6);
    await doubts.settle(first.order, { parcelId: first.parcelId, answer: 'neverSent' });
    await expectShelf(first, 8);

    await doubts.takeOver();
    await found.makeFor(first.order, first.parcelId);

    await expectShelf(first, 8);
  });
});

describe('two parcels in doubt and a third that left', { timeout: TEST_TIMEOUT_MS }, () => {
  it('each found one is judged from when it lost its own units: 4 after both', async () => {
    const first = await tenOnTheShelf('Three parcels');
    const second = await unconfirmed(true, first.order, { retryUnanswered: true });
    await countTold(first.itemId, -2, false);
    await sentOnce(first.order);

    await doubts.nextCheck(first.parcelId);
    await doubts.nextCheck(second.parcelId);
    const made = await found.ownOrdersOf(first.order);
    for (const one of made) await kit.consume(one);

    expect(made).toHaveLength(2);
    await expectShelf(first, 4);
  });

  it('a taken back third parcel gives its units back once', async () => {
    const first = await tenOnTheShelf('Third of three taken back');
    const second = await unconfirmed(true, first.order, { retryUnanswered: true });
    const third = await sentOnce(first.order);
    await kit.consume(first.order);
    await count(first.itemId, -4);

    await kit.undispatched(first.order, third);
    await expectShelfInDoubt(first, 4);
    await doubts.nextCheck(first.parcelId);
    await doubts.nextCheck(second.parcelId);
    await kit.consume(await found.onlyOwnOrderOf(first.order));

    await expectShelf(first, 6);
  });
});
