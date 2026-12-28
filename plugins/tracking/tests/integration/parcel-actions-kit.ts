import {
  BUSINESS_TIME_ZONE,
  dayOf,
  type ParcelActionBatch,
  type ParcelRef,
  type ParcelStatusEvent,
  TRACKING_ROUTES as R,
  type CarrierTrackingStatus,
} from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, beforeEach, expect } from 'vitest';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import { byHandKit } from '../../../carriers/tests/integration/dispatch-by-hand-kit';
import { type dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelActionRunner } from '../../../carriers/tests/integration/parcel-action-runner';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { ApplyParcelEventService, type ParcelEventInput } from '../../index';

/** `finds` is asked by the worker; `idempotent` stands for a carrier with no network, settled in the request. */
export type ActionCarrier = 'finds' | 'idempotent';
export type ActionRoute = 'undispatch' | 'validate' | 'refresh';

/** Dispatched parcels, the three requests on them, and a carrier that answers as each test says. */
export function trackingActionsKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
  const { acceptedThen, aParcel, cancelOrder, moveFulfilment } = byHandKit(suite, kit);
  const runner = parcelActionRunner(suite, kit);
  const yes = {
    cancel: () => Promise.resolve(true),
    validate: (parcels: readonly ParcelRef[]) => Promise.resolve(parcels.map(({ trackingNumber }) => trackingNumber)),
    statuses: () => Promise.resolve([]),
  };
  /** What the carrier does; reset to a plain yes before each test. */
  const carrier: {
    cancel: () => Promise<boolean>;
    validate: (parcels: readonly ParcelRef[]) => Promise<readonly string[]>;
    statuses: (parcels: readonly ParcelRef[]) => Promise<readonly ParcelStatusEvent[]>;
    asked: string[];
  } = { ...yes, asked: [] };

  beforeAll(() => {
    const offered = { undispatch: true, validation: true, manualStatus: true };
    Object.assign(fakes.finds.capabilities, { ...offered, polling: true });
    Object.assign(fakes.idempotent.capabilities, { ...offered, polling: false, usesNetwork: false });
    const asking = <T>(name: string, work: () => Promise<T>): Promise<T> => {
      carrier.asked.push(name);
      return work();
    };
    const calls = {
      cancel: () => asking('cancel', () => carrier.cancel()),
      validate: (_account: never, parcels: readonly ParcelRef[]) => asking('validate', () => carrier.validate(parcels)),
      getStatuses: (_account: never, parcels: readonly ParcelRef[]) =>
        asking('statuses', () => carrier.statuses(parcels)),
    };
    for (const fake of [fakes.finds, fakes.idempotent]) Object.assign(fake, calls);
  });
  beforeEach(() => {
    Object.assign(carrier, yes, { asked: [] });
  });

  /** A parcel the carrier took, its order Shipped; the owner of A stays signed in. */
  const dispatched = async (kind: ActionCarrier = 'finds', awaitingValidation = false) => {
    const made = await aParcel(kind, answering({ awaitingValidation }));
    await kit.run(made.parcelId);
    return { ...made, id: made.order.codOrderId };
  };

  const ask = (route: ActionRoute, ids: readonly string[]) => kit.api().rest('POST', R[route], { ids });

  /** Asks as the signed-in member; anything but 202 fails the test. */
  const asked = async (route: ActionRoute, ...ids: string[]): Promise<ParcelActionBatch> => {
    const answer = await ask(route, ids);
    expect([answer.status, answer.text]).toEqual([202, expect.any(String)]);
    return answer.body as unknown as ParcelActionBatch;
  };
  const poll = (batchId: string | null) => kit.api().rest('GET', pathOf(R.actions, batchId ?? '0'));

  /** Something heard of the parcel, as the carrier's webhook would bring it. */
  const hear = async (
    parcelId: string,
    status: CarrierTrackingStatus,
    event: Partial<ParcelEventInput> = {},
    business: BusinessFixture = suite.fixtures.a,
  ) =>
    suite.app.get(ApplyParcelEventService).apply(await kit.api().scopeOf(business), {
      parcelId,
      eventKey: `heard-${status}`,
      occurredAt: new Date(),
      status,
      rawStatus: null,
      source: 'carrier',
      ...event,
    });

  /** Says that the parcel is lost, as the owner of A, who stays signed in. */
  const markLost = async (parcelId: string): Promise<void> => {
    await kit.api().asOwner(suite.fixtures.a);
    const { codOrderId } = await kit.rowOf(parcelId);
    const body = { reason: 'Stolen', lostAt: dayOf(new Date(), BUSINESS_TIME_ZONE) };
    const answer = await kit.api().rest('POST', pathOf(R.lost, String(codOrderId)), body);
    expect(answer.status, answer.text).toBe(201);
  };

  const historyOf = async (parcelId: string) =>
    (
      await kit
        .api()
        .sql<{ status: string | null }>('SELECT status FROM parcel_event WHERE "parcelId" = $1 ORDER BY id', [parcelId])
    ).map(({ status }) => status);

  return {
    ...runner,
    dispatchParcel: kit.run,
    carrier,
    acceptedThen,
    cancelOrder,
    moveFulfilment,
    dispatched,
    ask,
    asked,
    poll,
    hear,
    markLost,
    historyOf,
  };
}
