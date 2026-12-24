import { CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ParcelTakeoverService } from '../../application/parcel-takeover.service';
import { failing, losing } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';

const suite = dispatchSuite(973);
const kit = dispatchKit(suite);

/** An order whose dispatch got no answer and ended so; `madeIt`: the carrier has the parcel all the same. */
async function unconfirmed(madeIt: boolean) {
  const order = await kit.confirmed();
  const accountId = await kit.account('finds');
  const script = madeIt ? losing : failing;
  fakes.finds.script.push(script(new CarrierNoAnswerError()));
  await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
  const parcelId = kit.jobs[0]?.parcelId ?? '';
  await kit.run(parcelId).catch(() => undefined);
  // What the reconciler does once the last attempt is gone.
  await kit.api().sql('UPDATE parcel SET attempts = 5 WHERE id = $1', [parcelId]);
  await kit.expire(parcelId);
  await kit.reconcile();
  const row = await kit.rowOf(parcelId);
  expect(row).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', trackingNumber: null });
  const numberAtCarrier = fakes.finds.parcels.find(({ input }) => input.reference === row['reference'])?.trackingNumber;
  return { order, accountId, parcelId, numberAtCarrier: numberAtCarrier ?? '' };
}

const service = () => suite.app.get(ParcelTakeoverService);

describe('taking over a parcel the carrier never confirmed (issue 662)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('ships the order of one the carrier has, once, and leaves one it does not have', async () => {
    // Arrange
    const found = await unconfirmed(true);
    const missing = await unconfirmed(false);

    // Act: twice, the second time with nothing left to take
    await service().runDue();
    await service().runDue();

    // Assert
    expect(await kit.rowOf(found.parcelId)).toMatchObject({
      state: 'dispatched',
      trackingNumber: found.numberAtCarrier,
      callStartedAt: null,
      reason: null,
    });
    expect(await kit.orderRowOf(found.order)).toMatchObject({ trackingNumber: found.numberAtCarrier });
    expect(await kit.eventsOf(found.order)).toHaveLength(1);
    expect(await kit.rowOf(missing.parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
  });

  it('adopts nothing for another business, whatever number or account it names (two-business isolation)', async () => {
    // Arrange
    const ofA = await unconfirmed(true);
    const scopeB = await kit.api().scopeOf(suite.fixtures.b);
    const accountOfB = await kit.account('finds', {}, suite.fixtures.b);
    const { finds } = fakes.finds;

    // Act
    await service().byNumbers(scopeB, accountOfB, [ofA.numberAtCarrier]);
    await service().byNumbers(scopeB, ofA.accountId, [ofA.numberAtCarrier]);

    // Assert
    expect(fakes.finds.finds).toBe(finds);
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
  });

  it('takes over on a reported number only when the carrier answers with that number', async () => {
    // Arrange
    const { accountId, parcelId, numberAtCarrier } = await unconfirmed(true);
    const scope = await kit.api().scopeOf(suite.fixtures.a);

    // Act
    await service().byNumbers(scope, accountId, ['T-of-another-parcel']);
    const ignored = await kit.rowOf(parcelId);
    await service().byNumbers(scope, accountId, [numberAtCarrier]);

    // Assert
    expect(ignored).toMatchObject({ state: 'failed' });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', trackingNumber: numberAtCarrier });
  });
});
