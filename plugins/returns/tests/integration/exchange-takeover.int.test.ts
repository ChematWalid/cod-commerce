import { ParcelTakeoverService } from '@cod/plugin-carriers';
import { CarrierNoAnswerError } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { losing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1010);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};

/** An exchange parcel the carrier made and never confirmed (issue 662). */
describe('taking over an unconfirmed exchange parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  /**
   * A cancelled exchange of two units whose parcel the carrier made and never said so, then one unit opened as a return
   * and processed, which voids the return planned for the exchange.
   */
  const unconfirmed = async () => {
    const original = await kit.aDelivered(2);
    const itemId = await kit.lineOf(original.codOrderId);
    const exchange = await kit.exchange(original.codOrderId, [{ itemId, quantity: 2 }]);
    await kit.confirm(exchange);
    fakes.finds.script.push(losing(new CarrierNoAnswerError()));
    await kit.dispatch({ ids: [exchange.codOrderId] });
    const parcelId = kit.jobs[0]?.parcelId ?? '';
    await kit.run(parcelId).catch(() => undefined);
    await kit.api().sql('UPDATE parcel SET attempts = 5 WHERE id = $1', [parcelId]);
    await kit.expire(parcelId);
    await kit.reconcile();
    await kit.cancelAsStaff(exchange);
    await kit.process(await kit.opened(original.codOrderId, { itemId, quantity: 1 }));
    expect((await kit.prefill(original.codOrderId)).body).toEqual({ eligible: false, reason: 'parcel-unconfirmed' });
    return { original, exchange, parcelId };
  };
  const taken = { state: 'dispatched', reasonDetail: 'orderNotShipped', callStartedAt: null };
  const returnsOf = async (codOrderId: string) =>
    (await kit.returnsOf(codOrderId)).map(({ kind, state }) => [kind, state]);
  const settledReturns = [
    ['exchange', 'void'],
    ['after-delivery', 'processed'],
  ];

  it('is ended by the timed check; the parcel coming back frees the order, a repeat changing nothing', async () => {
    // Arrange
    const { original, exchange, parcelId } = await unconfirmed();

    // Act
    await suite.app.get(ParcelTakeoverService).runDue();
    const row = await kit.rowOf(parcelId);
    for (let time = 0; time < 2; time += 1) {
      await kit.hear(parcelId, 'returned');
      await kit.consume(exchange.codOrderId);
    }

    // Assert: taken over with the amount that was sent, so no amount warning
    expect(row).toMatchObject(taken);
    expect(await returnsOf(original.codOrderId)).toEqual(settledReturns);
    expect(fieldsOf(await kit.prefill(original.codOrderId))).toMatchObject({ eligible: true });
  });

  it('is ended by a late delivery report, which credits no unit twice', async () => {
    // Arrange
    const { original, exchange, parcelId } = await unconfirmed();
    const { reference, carrierAccountId } = await kit.rowOf(parcelId);
    const made = fakes.finds.parcels.find(({ input }) => input.reference === reference);
    const report = { trackingNumbers: [made?.trackingNumber ?? ''], reportedAt: new Date() };

    // Act
    const scope = await kit.api().scopeOf(suite.fixtures.a);
    await suite.app.get(ParcelTakeoverService).byNumbers(scope, String(carrierAccountId), report);
    const row = await kit.rowOf(parcelId);
    for (let time = 0; time < 2; time += 1) {
      await kit.hear(parcelId, 'delivered');
      await kit.consume(exchange.codOrderId);
    }

    // Assert: the unit already processed cannot come back again, so the exchange's return stays void
    expect(row).toMatchObject(taken);
    expect(await returnsOf(original.codOrderId)).toEqual(settledReturns);
    expect((await kit.prefill(original.codOrderId)).body).toEqual({ eligible: false, reason: 'already-exchanged' });
  });
});
