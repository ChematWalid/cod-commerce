import { ParcelTakeoverService } from '@cod/plugin-carriers';
import { FoundOrderPlacer } from '@cod/plugin-order-intake';
import { DISPATCH_ROUTES } from '@cod/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1010);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const { unconfirmed, saidNeverSent, takenOver } = takeoverKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};

/** An exchange parcel the carrier made and never confirmed (issue 662). */
describe('an unconfirmed exchange parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  const cancelledAndOneUnitBack = async ({
    original,
    itemId,
    exchange,
  }: Awaited<ReturnType<typeof kit.confirmedExchange>>) => {
    await kit.cancelAsStaff(exchange);
    await kit.process(await kit.opened(original.codOrderId, { itemId, quantity: 1 }));
  };
  const taken = { state: 'dispatched', reasonDetail: 'orderNotShipped', callStartedAt: null };
  const returnsOf = async (codOrderId: string) =>
    (await kit.returnsOf(codOrderId)).map(({ kind, state }) => [kind, state]);
  const settledReturns = [
    ['exchange', 'void'],
    ['after-delivery', 'processed'],
  ];
  const followedByP5 = async () => {
    const made = await kit.confirmedExchange();
    const { parcelId } = await takenOver(() => cancelledAndOneUnitBack(made), made.exchange);
    return { ...made, parcelId };
  };
  const heardTwice = async (parcelId: string, exchange: ConfirmedOrder, end: 'returned' | 'delivered') => {
    for (let time = 0; time < 2; time += 1) {
      await kit.hear(parcelId, end);
      await kit.consume(exchange.codOrderId);
    }
  };

  it('found after "never sent" blocks another exchange until a member has its order made', async () => {
    // Arrange
    const made = await kit.confirmedExchange();
    const { parcelId, numberAtCarrier } = await unconfirmed(true, made.exchange);
    await saidNeverSent(parcelId);
    await cancelledAndOneUnitBack(made);
    const free = await kit.prefill(made.original.codOrderId);

    // Act
    await suite.app.get(ParcelTakeoverService).runDue();

    // Assert
    expect(fieldsOf(free)).toMatchObject({ eligible: true });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', foundNumber: numberAtCarrier });
    expect(await returnsOf(made.original.codOrderId)).toEqual(settledReturns);
    expect((await kit.prefill(made.original.codOrderId)).body).toEqual({
      eligible: false,
      reason: 'parcel-unconfirmed',
    });
  });

  it('leaves the way free for another exchange once it was dealt with by hand', async () => {
    const made = await kit.confirmedExchange();
    const { codOrderId } = made.exchange;
    const { parcelId } = await unconfirmed(true, made.exchange);
    await saidNeverSent(parcelId);
    await cancelledAndOneUnitBack(made);
    const aProductIsDeleted = vi.spyOn(suite.app.get(FoundOrderPlacer), 'canPlace').mockResolvedValue(false);
    await suite.app.get(ParcelTakeoverService).runDue();
    const blocked = await kit.prefill(made.original.codOrderId);

    const path = pathOf(DISPATCH_ROUTES.settleDoubt, codOrderId);
    const answer = await kit.api().rest('POST', path, { parcelId, answer: 'handledByHand', areGoodsBack: true });
    aProductIsDeleted.mockRestore();

    expect([answer.status, answer.body['outcome']], answer.text).toEqual([200, 'handledByHand']);
    expect(blocked.body).toEqual({ eligible: false, reason: 'parcel-unconfirmed' });
    expect(fieldsOf(await kit.prefill(made.original.codOrderId))).toMatchObject({ eligible: true });
  });

  it('followed before doubts were known: coming back frees the order, a repeat changing nothing', async () => {
    // Arrange
    const { original, exchange, parcelId } = await followedByP5();
    const row = await kit.rowOf(parcelId);

    // Act
    await heardTwice(parcelId, exchange, 'returned');

    // Assert
    expect(row).toMatchObject(taken);
    expect(await returnsOf(original.codOrderId)).toEqual(settledReturns);
    expect(fieldsOf(await kit.prefill(original.codOrderId))).toMatchObject({ eligible: true });
  });

  it('followed before doubts were known: a late delivery credits no unit twice', async () => {
    // Arrange
    const { original, exchange, parcelId } = await followedByP5();
    const row = await kit.rowOf(parcelId);

    // Act
    await heardTwice(parcelId, exchange, 'delivered');

    // Assert: the unit already processed cannot come back again, so the exchange's return stays void
    expect(row).toMatchObject(taken);
    expect(await returnsOf(original.codOrderId)).toEqual(settledReturns);
    expect((await kit.prefill(original.codOrderId)).body).toEqual({ eligible: false, reason: 'already-exchanged' });
  });
});
