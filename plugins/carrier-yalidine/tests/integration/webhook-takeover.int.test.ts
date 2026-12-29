import { CarrierNoAnswerError } from '@cod/shared';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { insertParcel } from '../../../carriers/tests/integration/parcel-seed';
import { YalidineAdapter } from '../../infrastructure/yalidine.adapter';
import { bodyOf, event, SECRETS, signed, webhookWorld } from './webhook-world';

// No test may reach the real carrier, whatever else it forgets to fake.
vi.mock('../../../carriers/infrastructure/guarded-carrier-http', () => ({
  guardedCarrierHttp: () => ({ request: () => Promise.reject(new Error('a test asked the network')) }),
}));

const { suite, kit, enable, shipped, post, settled, historyOf, announced } = webhookWorld(939);

describe('Yalidine webhooks, parcels we never had confirmed (issue 662)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(enable);

  /** A parcel whose create got no answer, at a new Yalidine account; the carrier has it under `tracking`. */
  const unconfirmed = async (tracking: string, label: 'a' | 'b' = 'a') => {
    const business = suite.fixtures[label];
    const made = await shipped(label, `${tracking}-earlier`);
    const order = await kit.confirmed(business.stores[0]);
    const reference = `ref-${order.codOrderId}`;
    const scope = await kit.api().scopeOf(business);
    const draft = { ...order, carrierAccountId: made.accountId, batchId: '9', reference };
    const parcelId = await insertParcel(suite.app, scope, draft);
    vi.spyOn(YalidineAdapter.prototype, 'createParcels').mockRejectedValueOnce(new CarrierNoAnswerError());
    await kit.run(parcelId, business).catch(() => undefined);
    await kit.api().sql('UPDATE parcel SET attempts = 5 WHERE id = $1', [parcelId]);
    await kit.expire(parcelId);
    await kit.reconcile();
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer' });
    const find = vi.spyOn(YalidineAdapter.prototype, 'findParcel').mockImplementation((_account, asked) =>
      Promise.resolve(
        asked === reference
          ? {
              kind: 'accepted',
              reference,
              trackingNumber: tracking,
              carrierParcelId: null,
              awaitingValidation: false,
            }
          : null,
      ),
    );
    return { order, parcelId, reference, find, webhookKey: made.webhookKey, accountId: made.accountId };
  };

  it.each([
    ['Livré', 'delivered', 'Delivered'],
    ['Retourné au vendeur', 'returned', 'Returned'],
  ])(
    'takes over a parcel it never confirmed, then applies "%s" to it once (issue 662)',
    async (word, trackingStatus, status) => {
      // Arrange
      const tracking = `yal-lost-${trackingStatus}`;
      const { order, parcelId, accountId, webhookKey } = await unconfirmed(tracking);
      const send = (id: string) => {
        const body = bodyOf(event(id, tracking, word));
        return post(webhookKey, body, signed(SECRETS.a, body));
      };

      // Act: the event, and the same event again
      await send('evt-lost');
      await settled(accountId);
      await send('evt-lost');
      await settled(accountId);

      // Assert
      expect(await kit.rowOf(parcelId)).toMatchObject({
        state: 'dispatched',
        trackingNumber: tracking,
        trackingStatus,
      });
      expect(await kit.orderRowOf(order)).toMatchObject({ status, trackingNumber: tracking });
      expect(await historyOf(parcelId)).toEqual([[trackingStatus, word]]);
      expect(await announced(order)).toBe(1);
    },
  );

  it("never looks up one business's unconfirmed parcel for another's webhook (issue 662)", async () => {
    // Arrange
    const ofA = await unconfirmed('yal-lost-of-a');
    const ofB = await shipped('b', 'yal-own-of-b');
    const body = bodyOf(event('evt-1', 'yal-lost-of-a', 'Livré'));

    // Act
    await post(ofB.webhookKey, body, signed(SECRETS.b, body));
    const ends = await settled(ofB.accountId);

    // Assert
    expect(ends).toEqual(['ignored']);
    expect(ofA.find.mock.calls.map(([, reference]) => reference)).not.toContain(ofA.reference);
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
  });

  it("follows only its own business's unconfirmed parcel when both have one (issue 662)", async () => {
    // Arrange
    const ofA = await unconfirmed('yal-both-a');
    const ofB = await unconfirmed('yal-both-b', 'b');
    const body = bodyOf(event('evt-1', 'yal-both-a', 'Livré'));

    // Act: B's webhook names A's number
    await post(ofB.webhookKey, body, signed(SECRETS.b, body));
    await settled(ofB.accountId);

    // Assert
    const asked = ofB.find.mock.calls.map(([, reference]) => reference);
    expect(asked).toContain(ofB.reference);
    expect(asked).not.toContain(ofA.reference);
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
    expect(await kit.rowOf(ofB.parcelId)).toMatchObject({ state: 'dispatched', trackingNumber: 'yal-both-b' });
  });
});
