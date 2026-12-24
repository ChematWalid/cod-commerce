import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { exchangeKit } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(994);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = { ...dispatching, ...returns, ...exchangeKit(suite, orders, dispatching, returns) };

/** An exchange leaves only with the parcel it gives back, with the courier that delivered it (D5310, M2). */
describe('dispatching an exchange', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  /** A confirmed exchange of a delivered order. */
  const anExchange = async () => {
    const original = await kit.aDelivered(1);
    const exchange = await kit.exchange(original.codOrderId);
    await kit.confirm(exchange);
    return { original, exchange };
  };
  const refusedOf = ({ codOrderId }: ConfirmedOrder) => [{ codOrderId, reason: 'exchangeUnavailable', detail: null }];
  const creates = () => Object.values(fakes).reduce((sum, fake) => sum + fake.creates.length, 0);

  it("tells the courier which parcel comes back, with the account of the original's", async () => {
    // Arrange
    const { original, exchange } = await anExchange();
    const { reference, trackingNumber, carrierParcelId, carrierAccountId } = await kit.rowOf(original.parcelId);

    // Act
    const { failures } = await kit.dispatch({ ids: [exchange.codOrderId] });
    const parcelId = kit.jobs[0]?.parcelId ?? '';
    await kit.run(parcelId);

    // Assert
    expect(failures).toEqual([]);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', carrierAccountId });
    expect(fakes.finds.creates.at(-1)).toMatchObject({
      collect: exchange.amounts.collect,
      exchangeOf: { reference, trackingNumber, carrierParcelId },
    });
  });

  it('refuses another account, of the same courier or of one that does no exchange, and calls none', async () => {
    // Arrange
    const { exchange } = await anExchange();
    const accounts = [await kit.account('finds'), await kit.account('neither')];
    const before = creates();

    // Act
    const failures = [];
    for (const agentId of accounts)
      failures.push((await kit.dispatch({ ids: [exchange.codOrderId], agentId })).failures);

    // Assert
    expect(failures).toEqual([refusedOf(exchange), refusedOf(exchange)]);
    expect([kit.jobs.length, creates()]).toEqual([0, before]);
  });

  it('refuses an exchange that another replaced (Review Focus 5)', async () => {
    // Arrange: an administrator brought a cancelled exchange back on the row alone
    const { original, exchange } = await anExchange();
    await kit.set(exchange.codOrderId, `status = 'Cancelled'`);
    await kit.exchange(original.codOrderId);
    await kit.set(exchange.codOrderId, `status = 'Confirmed'`);
    const before = creates();

    // Act
    const { failures } = await kit.dispatch({ ids: [exchange.codOrderId] });

    // Assert
    expect(failures).toEqual(refusedOf(exchange));
    expect(creates()).toBe(before);
  });

  it('fails before any call when the link went stale between the request and the job', async () => {
    // Arrange
    const { original, exchange } = await anExchange();
    await kit.dispatch({ ids: [exchange.codOrderId] });
    const parcelId = kit.jobs[0]?.parcelId ?? '';
    await kit.set(original.codOrderId, '"exchangeSiblingOrderId" = NULL');
    const before = creates();

    // Act
    await kit.run(parcelId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'exchangeUnavailable' });
    expect(creates()).toBe(before);
    expect(await kit.orderRowOf(exchange)).toMatchObject({ status: 'Confirmed', trackingNumber: null });
  });

  it('sends an ordinary order with no parcel to take back', async () => {
    // Arrange
    const order = await kit.confirmed();
    await kit.api().asOwner(suite.fixtures.a);

    // Act
    await kit.dispatched(order);

    // Assert
    expect(fakes.finds.creates.at(-1)).toMatchObject({ exchangeOf: null });
  });
});
