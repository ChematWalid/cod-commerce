import { CarrierNoAnswerError } from '@cod/shared';
import { expect } from 'vitest';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { DoubtSettlement } from '../../application/doubt-settlement';
import { ParcelSteps } from '../../application/parcel-steps';
import { NOT_SHIPPED_DETAIL } from '../../domain/constants';
import { failing, losing } from '../fixtures/dispatching-carrier';
import { type ConfirmedOrder, type dispatchKit, fakes } from './dispatch-kit';

export function takeoverKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  const unconfirmed = async (isAtCarrier: boolean, ofOrder?: ConfirmedOrder, choices: object = {}) => {
    const order = ofOrder ?? (await kit.confirmed());
    const { carrierAccountId: own } = await kit.orderRowOf(order);
    const agent = typeof own === 'string' ? {} : { agentId: await kit.account('finds') };
    const script = isAtCarrier ? losing : failing;
    fakes.finds.script.push(script(new CarrierNoAnswerError()));
    await kit.dispatch({ ids: [order.codOrderId], ...agent, ...choices });
    const parcelId = kit.jobs[0]?.parcelId ?? '';
    await kit.run(parcelId).catch(() => undefined);
    await kit.api().sql('UPDATE parcel SET attempts = 5 WHERE id = $1', [parcelId]);
    await kit.expire(parcelId);
    await kit.reconcile();
    const row = await kit.rowOf(parcelId);
    expect(row).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', trackingNumber: null });
    const made = fakes.finds.parcels.find(({ input }) => input.reference === row['reference']);
    return { order, accountId: String(row['carrierAccountId']), parcelId, numberAtCarrier: made?.trackingNumber ?? '' };
  };

  const planted = async (accountId: string, numberAtCarrier?: string) => {
    const order = await kit.confirmed();
    const parcelId = await kit.parcel(order, accountId);
    await kit
      .api()
      .sql(`UPDATE parcel SET state = 'failed', reason = 'carrierNoAnswer', "callStartedAt" = now() WHERE id = $1`, [
        parcelId,
      ]);
    const reference = `ref-${order.codOrderId}`;
    if (numberAtCarrier !== undefined) {
      fakes.finds.parcels.push({ input: { reference } as never, trackingNumber: numberAtCarrier });
    }
    return { order, parcelId, reference };
  };

  const saidNeverSent = async (parcelId: string): Promise<void> => {
    const scope = await kit.api().scopeOf(suite.fixtures.a);
    expect(await suite.app.get(DoubtSettlement).neverSent(scope, parcelId, 'member')).toBe('settled');
  };

  const takenOver = async (
    meanwhile: (order: ConfirmedOrder) => Promise<unknown>,
    ofOrder?: ConfirmedOrder,
    choices: object = {},
  ) => {
    const lost = await unconfirmed(true, ofOrder, choices);
    const { parcelId, numberAtCarrier: trackingNumber } = lost;
    await saidNeverSent(parcelId);
    await meanwhile(lost.order);
    const steps = suite.app.get(ParcelSteps);
    const scope = await kit.api().scopeOf(suite.fixtures.a);
    await steps.withLocked(scope, { parcelId, state: 'failed' }, async (tx, { fulfilmentId, ...parcel }) => {
      if (fulfilmentId === null) throw new Error(`Parcel ${parcelId} opened no fulfilment`);
      const cleared = {
        callStartedAt: null,
        neverSentAt: null,
        neverSentBy: null,
        reason: null,
        sentOrder: null,
      } as const;
      await steps.ports.parcels.update(tx, parcelId, { ...cleared, trackingNumber });
      const { heldIn } = await steps.sendOff(tx, { ...parcel, ...cleared, trackingNumber, fulfilmentId });
      if (heldIn !== null) await steps.ports.parcels.update(tx, parcelId, { reasonDetail: NOT_SHIPPED_DETAIL });
      return heldIn;
    });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', trackingNumber });
    return lost;
  };

  return { planted, unconfirmed, saidNeverSent, takenOver };
}
