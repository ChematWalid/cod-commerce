import { CarrierNoAnswerError } from '@cod/shared';
import { expect } from 'vitest';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { ParcelTakeoverService } from '../../application/parcel-takeover.service';
import { failing, losing } from '../fixtures/dispatching-carrier';
import { type ConfirmedOrder, type dispatchKit, fakes } from './dispatch-kit';

export function takeoverKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  const unconfirmed = async (isAtCarrier: boolean, ofOrder?: ConfirmedOrder, choices: object = {}) => {
    const order = ofOrder ?? (await kit.confirmed());
    const accountId = await kit.account('finds');
    const script = isAtCarrier ? losing : failing;
    fakes.finds.script.push(script(new CarrierNoAnswerError()));
    await kit.dispatch({ ids: [order.codOrderId], agentId: accountId, ...choices });
    const parcelId = kit.jobs[0]?.parcelId ?? '';
    await kit.run(parcelId).catch(() => undefined);
    await kit.api().sql('UPDATE parcel SET attempts = 5 WHERE id = $1', [parcelId]);
    await kit.expire(parcelId);
    await kit.reconcile();
    const row = await kit.rowOf(parcelId);
    expect(row).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', trackingNumber: null });
    const made = fakes.finds.parcels.find(({ input }) => input.reference === row['reference']);
    return { order, accountId, parcelId, numberAtCarrier: made?.trackingNumber ?? '' };
  };

  const takenOver = async (
    meanwhile: (order: ConfirmedOrder) => Promise<unknown>,
    ofOrder?: ConfirmedOrder,
    choices: object = {},
  ) => {
    const lost = await unconfirmed(true, ofOrder, choices);
    await meanwhile(lost.order);
    const scope = await kit.api().scopeOf(suite.fixtures.a);
    const report = { trackingNumbers: [lost.numberAtCarrier], reportedAt: new Date() };
    await suite.app.get(ParcelTakeoverService).byNumbers(scope, lost.accountId, report);
    const taken = { state: 'dispatched', trackingNumber: lost.numberAtCarrier };
    expect(await kit.rowOf(lost.parcelId)).toMatchObject(taken);
    return lost;
  };

  return { unconfirmed, takenOver };
}
