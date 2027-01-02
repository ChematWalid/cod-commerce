import { ParcelTakeoverService } from '@cod/plugin-carriers';
import { CARRIER_ACCOUNT_ERROR_CODES, CARRIER_ROUTES } from '@cod/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { BACK, byHandKit, GONE, LOCK_ORDER_SQL } from './by-hand-kit';
import { orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(470);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const { counting, deleted, foundWithADeletedProduct } = byHandKit(suite, dispatching, orders);
const { kit, doubts, found, stock, sentAgain } = counting;
const back = returnStockKit(suite, dispatching, kit);

const LOST_TWO = ['theft_or_loss', 'out', 2];
const LOST_ONE = ['theft_or_loss', 'out', 1];

interface ByHand {
  readonly said: object;
  readonly counted?: number;
  readonly shelves: readonly number[];
  readonly lines: readonly unknown[];
}

describe('a found parcel no order can follow, dealt with by hand', { timeout: TEST_TIMEOUT_MS }, () => {
  afterEach(() => dispatching.api().asOwner(kit.a()));

  it.each([
    ['goods gone', { said: GONE, shelves: [8, 9], lines: [LOST_ONE, LOST_TWO] }],
    ['goods gone, counted without them since', { said: GONE, counted: 8, shelves: [8, 9], lines: [LOST_ONE] }],
    ['goods back', { said: BACK, shelves: [10, 10], lines: [] }],
  ] as readonly (readonly [string, ByHand])[])('%s: each product ends where it is', async (title, byHand) => {
    const { said, counted, shelves, lines } = byHand;
    const { order, parcelId, answer, expectShelves } = await foundWithADeletedProduct(title, counted);
    await expectShelves([counted ?? 10, 10]);

    const first = await answer(said);
    const second = await answer(said);

    expect([first.status, fieldsOf(first)['outcome']], first.text).toEqual([200, 'handledByHand']);
    expect([second.status, second.body['answer']]).toEqual([409, 'handledByHand']);
    await expectShelves(shelves);
    expect(await counting.reasonsOf(order)).toEqual(lines);
    expect(await found.doubtsOf(order)).toEqual([]);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'failed', ownOrderId: null, sentOrder: null });
  });

  it.each([
    ['gone first', [GONE, BACK], [8, 9]],
    ['back first', [BACK, GONE], [10, 10]],
    ['the same answer', [GONE, GONE], [8, 9]],
  ] as const)('two members at once, %s: one answer stands, and the other is told', async (title, both, shelves) => {
    const { order, answer, expectShelves } = await foundWithADeletedProduct(`Two at once, ${title}`);

    const answers = await kit.whileHeld(
      LOCK_ORDER_SQL,
      order.orderId,
      both.map((said) => () => answer(said)),
    );

    const told = answers.map((one) => (one.status === 'fulfilled' ? [one.value.status, one.value.body['answer']] : []));
    expect(told).toEqual([
      [200, undefined],
      [409, 'handledByHand'],
    ]);
    await expectShelves(shelves);
  });

  it('loses what the goods cost when they were sent, whatever the price is now', async () => {
    const lost = await counting.tenOnTheShelf('Dearer since');
    await stock.edit(lost.itemId, { price: 1000 });
    await counting.neverSent(lost);
    await kit.cancelOrder(lost.order);
    await deleted(lost.variantId);
    await doubts.takeOver();

    await doubts.settle(lost.order, { parcelId: lost.parcelId, ...GONE });

    const losses = (await stock.journalOf(lost.variantId)).filter(({ reason }) => reason === 'theft_or_loss');
    expect(losses).toMatchObject([{ quantity: 2, unitCost: 900 }]);
  });

  it('a later report of its number and the next checks make nothing and move nothing', async () => {
    const { order, parcelId, accountId, numberAtCarrier, answer, expectShelves } =
      await foundWithADeletedProduct('Reported later');
    await answer(GONE);
    const scope = await dispatching.api().scopeOf(kit.a());
    const report = { trackingNumbers: [numberAtCarrier], reportedAt: new Date() };

    const heard = await suite.app.get(ParcelTakeoverService).byNumbers(scope, accountId, report);
    await doubts.nextCheck(parcelId);

    expect(heard).toBe('done');
    expect(await found.ownOrdersOf(order)).toEqual([]);
    expect(await found.doubtsOf(order)).toEqual([]);
    await expectShelves([8, 9]);
  });

  it('beside the automatic check the units leave once', async () => {
    const { order, parcelId, answer, expectShelves } = await foundWithADeletedProduct('Beside a check');
    const sides = [async (): Promise<unknown> => (await answer(GONE)).status, () => doubts.nextCheck(parcelId)];

    const [answered] = await kit.whileHeld(LOCK_ORDER_SQL, order.orderId, sides);

    expect(answered).toEqual({ status: 'fulfilled', value: 200 });
    await expectShelves([8, 9]);
  });

  it("is nobody else's to answer, and its note stays in the history of the order", async () => {
    const { order, answer, expectShelves } = await foundWithADeletedProduct('Another business');
    await dispatching.api().asOwner(kit.b());
    const foreign = await answer(GONE);
    await dispatching.api().asMember(kit.a(), ['orders.view', 'orders.view-all']);
    const forbidden = await answer(GONE);
    await dispatching.api().asOwner(kit.a());
    await expectShelves([10, 10]);

    await answer({ ...GONE, note: 'Lost by the driver' });

    expect([foreign.status, forbidden.status]).toEqual([404, 403]);
    const entries = await kit.sql<{ payload: object; actorId: number | null }>(
      `SELECT payload, "actorId" FROM order_event WHERE "codOrderId" = $1 AND payload ? 'byHandNote'`,
      [order.codOrderId],
    );
    expect(entries).toEqual([
      {
        payload: { changedFields: ['parcelHandledGoodsGone'], byHandNote: 'Lost by the driver' },
        actorId: expect.any(Number) as unknown,
      },
    ]);
  });
});

describe('the delivery account of a found parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  it('can be deleted only once somebody answered', async () => {
    const { accountId, answer } = await foundWithADeletedProduct('Account held open');
    const remove = () => dispatching.api().rest('DELETE', pathOf(CARRIER_ROUTES.account, accountId));

    const refused = await remove();
    await answer(BACK);

    expect([refused.status, refused.body['code']]).toEqual([409, CARRIER_ACCOUNT_ERROR_CODES.HAS_PARCELS_IN_DOUBT]);
    expect((await remove()).status).toBeLessThan(300);
  });
});

describe('a parcel found after the order was sent again with the same goods', { timeout: TEST_TIMEOUT_MS }, () => {
  type Lost = Awaited<ReturnType<typeof sentAgain>>;
  const say = async (lost: Omit<Lost, 'second'>, said: object): Promise<void> => {
    const answer = await doubts.settle(lost.order, { parcelId: lost.parcelId, ...said });
    expect(answer.status, answer.text).toBe(200);
  };
  const foundAndDeleted = async (lost: Omit<Lost, 'second'>): Promise<void> => {
    await deleted(lost.variantId);
    await doubts.nextCheck(lost.parcelId);
  };
  const ownFulfilment = async (title: string) => {
    const lost = await counting.tenOnTheShelf(title);
    await counting.neverSent(lost);
    await counting.sentOnce(lost.order);
    await counting.expectShelf(lost, 8);
    return lost;
  };

  it.each([
    ['sharing the fulfilment, gone', sentAgain, GONE, 6],
    ['sharing the fulfilment, back', sentAgain, BACK, 8],
    ['with a fulfilment of its own, gone', ownFulfilment, GONE, 6],
    ['with a fulfilment of its own, back', ownFulfilment, BACK, 8],
  ] as const)('%s: each parcel counts once', async (title, sent, said, left) => {
    const lost = await sent(`Sent again ${title}`);
    await foundAndDeleted(lost);

    await say(lost, said);

    await counting.expectShelf(lost, left);
  });

  const undispatched = ({ order, second }: Lost) => kit.undispatched(order, second);
  const returned = async ({ order, second }: Lost): Promise<void> => {
    await kit.hear(second, 'returned');
    await kit.consume(order);
    await back.cameBack(order, 2, { arrived: 2 });
  };

  it.each([
    ['undispatched', undispatched],
    ['returned', returned],
  ] as const)('ends at 8 whether the second parcel is %s before or after the goods are gone', async (title, end) => {
    const before = await sentAgain(`${title} before`);
    const after = await sentAgain(`${title} after`);
    for (const lost of [before, after]) await foundAndDeleted(lost);

    await end(before);
    await say(before, GONE);
    await say(after, GONE);
    await end(after);

    for (const lost of [before, after]) await counting.expectShelf(lost, 8);
  });

  it('is refused while the order itself can follow the parcel', async () => {
    const lost = await counting.tenOnTheShelf('Still to follow');
    const answer = () => doubts.settle(lost.order, { parcelId: lost.parcelId, ...GONE });

    const inDoubt = await answer();

    expect([inDoubt.status, inDoubt.body['code']]).toEqual([409, 'carriers.parcel-not-by-hand']);
    await counting.expectShelf(lost, 8);
  });
});
