import { CarrierAuthError, CarrierNoAnswerError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { DispatchAgainError } from '../../application/run-dispatch.service';
import { answering, failing, losing } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';
import { parcelsOf } from './dispatch-parcels';

const suite = dispatchSuite(982);
const kit = dispatchKit(suite);
const { aParcel, expectReleased } = parcelsOf(kit);

describe('an answer that does not say whether there is a parcel (B1)', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['finds', new CarrierUnavailableError()],
    ['finds', new CarrierNoAnswerError()],
    ['idempotent', new CarrierNoAnswerError()],
  ] as const)(
    'asks again after a lost answer and makes no second parcel (a carrier that %s, %s)',
    async (kind, error) => {
      // Arrange
      const { parcelId, atCarrier } = await aParcel(kind, losing(error));

      // Act
      const first = kit.run(parcelId);
      await expect(first).rejects.toThrow(DispatchAgainError);
      const between = await kit.rowOf(parcelId);
      await kit.run(parcelId);

      // Assert
      expect(between).toMatchObject({ state: 'dispatching', claimedUntil: null });
      expect(between['callStartedAt']).not.toBeNull();
      expect(atCarrier()).toMatchObject({ parcels: 1 });
      expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', attempts: 2 });
    },
  );

  it.each([new CarrierUnavailableError(), new CarrierNoAnswerError()])(
    'ends as unanswered at once with a carrier that can tell nothing (%s)',
    async (error) => {
      // Arrange
      const { order, parcelId, atCarrier } = await aParcel('neither', losing(error));

      // Act
      await kit.run(parcelId);

      // Assert
      const parcel = await kit.rowOf(parcelId);
      expect(parcel).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer' });
      expect(parcel['callStartedAt']).not.toBeNull();
      expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
      await expectReleased(order);
    },
  );

  it('still counts as unanswered when a later call is refused the sign-in', async () => {
    // Arrange: the first call may have made it, so the second one's 401 proves nothing
    const { parcelId } = await aParcel(
      'idempotent',
      losing(new CarrierNoAnswerError()),
      failing(new CarrierAuthError()),
    );
    await kit.run(parcelId).catch(() => undefined);

    // Act
    await kit.run(parcelId);

    // Assert
    const parcel = await kit.rowOf(parcelId);
    expect(parcel).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer' });
    expect(parcel['callStartedAt']).not.toBeNull();
  });

  it.each([
    ['another reference', { reference: 'someone-else' }],
    ['an empty number', { trackingNumber: ' ' }],
    ['a number that is not one', { trackingNumber: 'T-1\u0000' }],
  ])('never dispatches on %s, and stops after five calls', async (_case, over) => {
    // Arrange
    const { order, parcelId, atCarrier } = await aParcel('idempotent');
    const odd = vi.spyOn(fakes.idempotent, 'createParcels').mockImplementation(((
      _account: unknown,
      [input]: readonly [{ reference: string }],
    ) => {
      fakes.idempotent.creates.push(input as never);
      const yes = { kind: 'accepted', trackingNumber: 'T-X', carrierParcelId: null, awaitingValidation: false };
      return Promise.resolve([{ ...yes, reference: input.reference, ...over }]);
    }) as never);

    // Act
    for (let call = 0; call < 6; call += 1) await kit.run(parcelId).catch(() => undefined);
    odd.mockRestore();

    // Assert
    expect(atCarrier()).toMatchObject({ creates: 5 });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', attempts: 5 });
    await expectReleased(order);
  });

  it('never dispatches on a number another live parcel of the account has', async () => {
    // Arrange
    const taken = await aParcel('neither', answering({ trackingNumber: 'T-TWICE' }));
    await kit.run(taken.parcelId);
    const order = await kit.confirmed();
    const parcelId = await kit.parcel(order, taken.accountId);
    fakes.neither.script.push(answering({ trackingNumber: 'T-TWICE' }));

    // Act
    await kit.run(parcelId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({
      state: 'failed',
      reason: 'carrierNoAnswer',
      trackingNumber: null,
    });
    await expectReleased(order);
  });

  it.each(['finds', 'idempotent'] as const)('ships no older version of the order (a carrier that %s)', async (kind) => {
    // Arrange
    const { order, parcelId, atCarrier } = await aParcel(kind, losing(new CarrierNoAnswerError()));
    await kit.run(parcelId).catch(() => undefined);
    await kit.api().sql(`UPDATE cod_order SET address = 'Another street' WHERE id = $1`, [order.codOrderId]);

    // Act
    await kit.run(parcelId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({
      state: 'failed',
      reason: 'carrierNoAnswer',
      reasonDetail: 'outdated',
      trackingNumber: null,
    });
    expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
    await expectReleased(order);
  });

  it('finds a parcel the carrier made only after it said it had none, and makes no second', async () => {
    // Arrange: the answer is lost, and the carrier is still working on the request
    let makeIt = (): void => undefined;
    const { parcelId, atCarrier } = await aParcel('finds', (_input, make) => {
      makeIt = () => void make();
      return Promise.reject(new CarrierNoAnswerError());
    });
    await kit.run(parcelId).catch(() => undefined);
    const { callStartedAt } = await kit.rowOf(parcelId);
    kit.jobs.length = 0;

    // Act
    await kit.run(parcelId);
    const waiting = await kit.rowOf(parcelId);
    const [next] = [...kit.jobs];
    makeIt();
    await kit.passGrace(parcelId);
    await kit.run(parcelId);

    // Assert
    expect(waiting).toMatchObject({
      state: 'dispatching',
      attempts: 2,
      callStartedAt,
      claimedUntil: expect.any(Date) as Date,
    });
    expect(next?.delayMs).toBeGreaterThan(60_000);
    expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', attempts: 3 });
  });

  it('creates again once the carrier has had the time and still has none', async () => {
    // Arrange
    const { parcelId, atCarrier } = await aParcel('finds', failing(new CarrierNoAnswerError()));
    await kit.run(parcelId).catch(() => undefined);
    await kit.passGrace(parcelId);

    // Act
    await kit.run(parcelId);

    // Assert
    expect(atCarrier()).toEqual({ creates: 2, parcels: 1 });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', attempts: 2 });
  });

  it('ends as unanswered when the carrier never says whether it has it', async () => {
    // Arrange
    const { order, parcelId, atCarrier } = await aParcel('finds', losing(new CarrierNoAnswerError()));
    fakes.finds.onFind = () => Promise.reject(new CarrierNoAnswerError());

    // Act
    for (let call = 0; call < 6; call += 1) await kit.run(parcelId).catch(() => undefined);
    fakes.finds.onFind = () => Promise.resolve();

    // Assert
    expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', attempts: 5 });
    await expectReleased(order);
  });

  it.each(['finds', 'idempotent'] as const)(
    'asks nothing more once the account has another login (a carrier that %s)',
    async (kind) => {
      // Arrange
      const { order, accountId, parcelId, atCarrier } = await aParcel(kind, losing(new CarrierNoAnswerError()));
      await kit.run(parcelId).catch(() => undefined);
      await kit.changeLogin(accountId);
      const { finds } = fakes[kind];

      // Act
      await kit.run(parcelId);

      // Assert
      expect(await kit.rowOf(parcelId)).toMatchObject({
        state: 'failed',
        reason: 'carrierNoAnswer',
        reasonDetail: 'outdated',
      });
      expect(fakes[kind].finds).toBe(finds);
      expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
      await expectReleased(order);
    },
  );
});
