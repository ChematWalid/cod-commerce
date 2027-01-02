import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { BACK, byHandKit, type Counted, GONE, said } from './by-hand-kit';
import { orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(437);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const { counting, deleted, countedSince } = byHandKit(suite, dispatching, orders);
const { kit, doubts, found, tenOnTheShelf, neverSent, count, expectShelf } = counting;
const back = returnStockKit(suite, dispatching, kit);

const SENT_AND_RETURNED = [
  ['order_dispatched', 'out', 2, 900],
  ['return_restocked', 'in', 2, 900],
];
const LOST = ['theft_or_loss', 'out', 2, 900];
const PUT_BACK = ['return_restocked', 'in', 2, 900];

interface Answered {
  readonly counted?: number;
  readonly answer: (asked: Counted) => object;
  readonly shelf: number;
  readonly moves: readonly unknown[];
}

const CASES: readonly (readonly [string, Answered])[] = [
  ['nobody counted, they did not come back', { answer: () => GONE, shelf: 8, moves: [LOST] }],
  ['nobody counted, they came back', { answer: () => BACK, shelf: 10, moves: [] }],
  ['counted 8 without them, they did not come back', { counted: 8, answer: () => GONE, shelf: 8, moves: [] }],
  [
    'counted 8 without them, they came back later',
    { counted: 8, answer: (asked) => said(asked, false), shelf: 10, moves: [PUT_BACK] },
  ],
  ['counted 8 with them', { counted: 8, answer: (asked) => said(asked, true), shelf: 8, moves: [] }],
];

describe(
  'a parcel found after its order left by hand in another box and came back',
  { timeout: TEST_TIMEOUT_MS },
  () => {
    const foundAfterTheReturn = async (title: string, counted?: number) => {
      const lost = await tenOnTheShelf(title);
      await neverSent(lost);
      const fulfilmentId = await kit.port.opened(kit.a(), lost.order);
      await kit.port.ship(kit.a(), { ...lost.order, fulfilmentId });
      await expectShelf(lost, 8);
      expect(await back.moveOrder(lost.order, 'Returned')).toBe('Returned');
      await back.cameBack(lost.order, 2, { arrived: 2 });
      await expectShelf(lost, 10);
      if (counted !== undefined) await count(lost.itemId, counted - 10);
      await deleted(lost.variantId);
      await doubts.takeOver();
      expect(await found.doubtsOf(lost.order)).toMatchObject([
        { blockedBy: 'productDeleted', answers: ['handledByHand'] },
      ]);
      return lost;
    };
    const movesOf = async ({ order }: Awaited<ReturnType<typeof foundAfterTheReturn>>) =>
      (await kit.historyOf(order)).map(({ reason, direction, quantity, unitCost }) => [
        reason,
        direction,
        quantity,
        unitCost,
      ]);

    it.each(CASES)('is a box of its own: %s', async (title, { counted, answer, shelf, moves }) => {
      const lost = await foundAfterTheReturn(title, counted);
      const asked = await countedSince(lost);
      const body = { parcelId: lost.parcelId, ...answer(asked) };
      const before = await movesOf(lost);

      const first = await doubts.settle(lost.order, body);
      await expectShelf(lost, shelf);
      const after = await movesOf(lost);
      const again = await doubts.settle(lost.order, body);

      expect(asked).toHaveLength(counted === undefined ? 0 : 1);
      expect(before).toEqual(SENT_AND_RETURNED);
      expect(first.status, first.text).toBe(200);
      expect(after).toEqual([...SENT_AND_RETURNED, ...moves]);
      expect([again.status, again.body['answer']]).toEqual([409, 'handledByHand']);
      await expectShelf(lost, shelf);
      expect(await movesOf(lost)).toEqual(after);
    });
  },
);
