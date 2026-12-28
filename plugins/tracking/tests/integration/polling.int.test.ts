import { type ParcelRef, type ParcelStatusEvent, TRACKING_ROUTES, type CarrierTrackingStatus } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { PollAccountService } from '../../application/poll-account.service';
import { POLL_UNKNOWN_ANSWERS } from '../../domain/poll-schedule';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { trackingActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(989, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const actions = trackingActionsKit(suite, kit);

/** The carrier's present word for every parcel it is asked about. */
const nowAt =
  (status: CarrierTrackingStatus | null, rawStatus: string, over: Partial<ParcelStatusEvent> = {}) =>
  (parcels: readonly ParcelRef[]): Promise<ParcelStatusEvent[]> =>
    Promise.resolve(
      parcels.map(({ trackingNumber }) => ({
        ...{ trackingNumber, status, rawStatus, eventKey: '', isCurrent: true as const },
        occurredAt: new Date().toISOString(),
        ...over,
      })),
    );

describe('polling a carrier (P5.S5)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await kit.api().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });

  const accountOf = async (parcelId: string) => String((await kit.rowOf(parcelId))['carrierAccountId']);
  /** One run of the account's poll job. */
  const poll = async (accountId: string, business = suite.fixtures.a) => {
    const scope = await kit.api().scopeOf(business);
    const account = { accountId, businessId: scope.businessId, system: 'test-finds' };
    await suite.app.get<PollAccountService<never>>(PollAccountService).run(scope, account);
  };
  const makeDue = (parcelId: string) =>
    kit.api().sql('UPDATE parcel SET "nextCheckAt" = NULL WHERE id = $1', [parcelId]);
  const changesOf = async (parcelId: string) =>
    (
      await kit
        .api()
        .sql<{ n: number }>(
          `SELECT count(*)::int AS n FROM outbox_event WHERE topic = 'parcel.status_changed' AND payload::text LIKE $1`,
          [`%"${parcelId}"%`],
        )
    )[0]?.n;

  it('tells a change once, however often the carrier repeats it, and a return to an earlier word again', async () => {
    // Arrange
    const { parcelId, id } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    const hear = async (status: CarrierTrackingStatus, raw: string) => {
      actions.carrier.statuses = nowAt(status, raw);
      await makeDue(parcelId);
      await poll(accountId);
    };

    // Act
    for (const raw of ['en_livraison', 'en_livraison']) await hear('out-for-delivery', raw);
    await hear('arrived-at-province', 'en_preparation');
    await hear('out-for-delivery', 'en_livraison');

    // Assert
    expect(await actions.historyOf(parcelId)).toEqual(['out-for-delivery', 'arrived-at-province', 'out-for-delivery']);
    expect(await changesOf(parcelId)).toBe(3);
    const [order] = await kit
      .api()
      .sql('SELECT "trackingStatus", "rawTrackingStatus" FROM cod_order WHERE id = $1', [id]);
    expect(order).toEqual({ trackingStatus: 'out-for-delivery', rawTrackingStatus: 'en_livraison' });
  });

  it('delivers the order, asks for the parcel now and then, and stops long after', async () => {
    // Arrange
    const { parcelId, order } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    actions.carrier.statuses = nowAt('delivered', 'livre_non_encaisse');
    const DAY_MS = 86_400_000;

    // Act
    await poll(accountId);
    const { nextCheckAt } = await kit.rowOf(parcelId);
    await poll(accountId);
    const early = actions.carrier.asked.length;
    await makeDue(parcelId);
    await poll(accountId);
    await kit.api().sql(`UPDATE parcel SET "lastEventAt" = now() - interval '15 days' WHERE id = $1`, [parcelId]);
    for (let round = 0; round < 2; round += 1) {
      await makeDue(parcelId);
      await poll(accountId);
    }

    // Assert
    expect((nextCheckAt as Date).getTime()).toBeGreaterThan(Date.now() + DAY_MS);
    expect([early, actions.carrier.asked.length]).toEqual([1, 2]);
    expect(await kit.rowOf(parcelId)).toMatchObject({ checksStoppedAt: expect.any(Date) as Date, disputedAt: null });
    expect(await actions.historyOf(parcelId)).toEqual(['delivered']);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
  });

  it('asks only for parcels that are due, on their way and still at the carrier', async () => {
    // Arrange
    const { parcelId } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    const set = (values: string) => kit.api().sql(`UPDATE parcel SET ${values} WHERE id = $1`, [parcelId]);

    // Act + Assert
    await poll(accountId);
    await poll(accountId);
    expect(actions.carrier.asked).toHaveLength(1);
    await set(`"nextCheckAt" = NULL, "carrierDeletedAt" = now()`);
    await poll(accountId);
    expect(actions.carrier.asked).toHaveLength(1);
    await set(`"carrierDeletedAt" = NULL, state = 'failed'`);
    await poll(accountId);
    expect(actions.carrier.asked).toHaveLength(1);
    await set(`state = 'dispatched', "nextCheckAt" = now() - interval '1 second'`);
    await poll(accountId);
    expect(actions.carrier.asked).toHaveLength(2);
  });

  it('applies a change once when two polls hear it together', async () => {
    // Arrange
    const { parcelId } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    let arrived = 0;
    let open: () => void = () => undefined;
    const both = new Promise<void>((resolve) => (open = resolve));
    actions.carrier.statuses = async (parcels) => {
      arrived += 1;
      if (arrived === 2) open();
      else await makeDue(parcelId);
      await both;
      return nowAt('in-transit', 'vers_wilaya')(parcels);
    };

    // Act: the second poll starts once the first is asking.
    const first = poll(accountId);
    await expect.poll(() => arrived).toBe(1);
    await makeDue(parcelId);
    await Promise.all([first, poll(accountId)]);

    // Assert
    expect(arrived).toBe(2);
    expect(await actions.historyOf(parcelId)).toEqual(['in-transit']);
    expect(await changesOf(parcelId)).toBe(1);
  });

  it('leaves the parcel alone when an answer is applied after a newer one', async () => {
    // Arrange
    const { parcelId } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    const earlier = new Date().toISOString();
    actions.carrier.statuses = nowAt('out-for-delivery', 'en_livraison');
    await poll(accountId);

    // Act
    actions.carrier.statuses = nowAt('in-transit', 'vers_wilaya', { occurredAt: earlier });
    await makeDue(parcelId);
    await poll(accountId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ trackingStatus: 'out-for-delivery', rawStatus: 'en_livraison' });
  });

  it('moves the parcel once a word it already has is given a stage', async () => {
    // Arrange
    const { parcelId } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    actions.carrier.statuses = nowAt(null, 'nouveau_mot');
    await poll(accountId);

    // Act
    actions.carrier.statuses = nowAt('in-transit', 'nouveau_mot');
    await makeDue(parcelId);
    await poll(accountId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ trackingStatus: 'in-transit' });
  });

  it('stops asking for a parcel the carrier cancelled, and keeps its stage', async () => {
    // Arrange
    const { parcelId } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    actions.carrier.statuses = nowAt(null, '', { isGone: true });

    // Act
    await poll(accountId);
    await makeDue(parcelId);
    await poll(accountId);

    // Assert
    expect(actions.carrier.asked).toHaveLength(1);
    expect(await kit.rowOf(parcelId)).toMatchObject({
      trackingStatus: 'to-desk',
      rawStatus: null,
      carrierDeletedAt: expect.any(Date) as Date,
    });
  });

  it('stops after several "no such parcel" in a row, shows it to its business only, and goes on after a refresh', async () => {
    // Arrange
    const { parcelId, id } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    const hear = async (over: Partial<ParcelStatusEvent>) => {
      actions.carrier.statuses = nowAt(null, '', over);
      await makeDue(parcelId);
      await poll(accountId);
    };
    const detail = () => kit.api().rest('GET', pathOf(TRACKING_ROUTES.parcel, id));
    const unknown = { isUnknown: true as const };

    // The account's rate allows five calls in a row: the dispatch, two polls and two refreshes. So most are counted here.
    await kit
      .api()
      .sql('UPDATE parcel SET "unknownChecks" = $2 WHERE id = $1', [parcelId, String(POLL_UNKNOWN_ANSWERS - 2)]);

    // Act + Assert
    await hear(unknown);
    expect((await detail()).body).toMatchObject({ carrierDeletedAt: null });
    await hear(unknown);
    expect((await detail()).body).toMatchObject({
      trackingStatus: 'to-desk',
      carrierDeletedAt: expect.any(String) as string,
    });
    const asked = actions.carrier.asked.length;
    await hear(unknown);
    expect(actions.carrier.asked).toHaveLength(asked);

    // A refresh that hears the same keeps the mark.
    await actions.asked('refresh', id);
    await actions.run(parcelId);
    expect(actions.carrier.asked).toHaveLength(asked + 1);
    expect((await detail()).body).toMatchObject({ carrierDeletedAt: expect.any(String) as string });

    // The carrier has it after all: a refresh takes the mark away, though the stage is the same.
    actions.carrier.statuses = nowAt('to-desk', 'vers_hub');
    await actions.asked('refresh', id);
    await actions.run(parcelId);
    expect(actions.carrier.asked).toHaveLength(asked + 2);
    expect(await kit.rowOf(parcelId)).toMatchObject({ carrierDeletedAt: null, unknownChecks: 0 });

    await kit.api().asOwner(suite.fixtures.b);
    expect((await detail()).status).toBe(404);
  });

  it('starts the count again on any news of the parcel, also one that moves nothing', async () => {
    // Arrange
    const { parcelId } = await actions.dispatched();
    await kit.api().sql('UPDATE parcel SET "unknownChecks" = 3 WHERE id = $1', [parcelId]);

    // Act
    await actions.hear(parcelId, 'to-desk', { status: null, rawStatus: 'un_mot_inconnu' });

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ unknownChecks: 0, trackingStatus: 'to-desk' });
  });

  it('tells the adapter when the login is no longer the one that made the parcel', async () => {
    // Arrange
    const { parcelId } = await actions.dispatched();
    const accountId = await accountOf(parcelId);
    const seen: (boolean | undefined)[] = [];
    actions.carrier.statuses = (parcels) => {
      seen.push(...parcels.map(({ isSameLogin }) => isSameLogin));
      return Promise.resolve([]);
    };

    // Act
    await poll(accountId);
    await kit
      .api()
      .sql('UPDATE carrier_account SET "credentialsVersion" = "credentialsVersion" + 1 WHERE id = $1', [accountId]);
    await makeDue(parcelId);
    await poll(accountId);

    // Assert
    expect(seen).toEqual([true, false]);
  });

  it("moves none of A's parcels on what B's carrier account answers, the same tracking number or not", async () => {
    // Arrange
    const { parcelId } = await actions.dispatched();
    const { trackingNumber } = await kit.rowOf(parcelId);
    const accountB = await kit.account('finds', {}, suite.fixtures.b);
    const accountA = await accountOf(parcelId);
    actions.carrier.statuses = () => nowAt('delivered', 'livre')([{ trackingNumber } as ParcelRef]);

    // Act
    await poll(accountB, suite.fixtures.b);
    await poll(accountA, suite.fixtures.b);

    // Assert
    expect(actions.carrier.asked).toEqual([]);
    expect(await kit.rowOf(parcelId)).toMatchObject({ trackingStatus: 'to-desk', nextCheckAt: null });
  });
});
