import type { DispatchRequest } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DispatchPlanner, type PlannerPorts } from '../../application/dispatch-plan';
import { RegisteredDispatchOrigins } from '../../application/dispatch-origins.registry';
import { DispatchService } from '../../application/dispatch.service';
import type { ParcelRecord } from '../../domain/parcel';
import type { DispatchOrderFacts } from '../../domain/ports/dispatch-orders.port';
import type { DispatchBatchRecord } from '../../domain/ports/dispatch-request.port';
import type { DispatchCaller } from '../../domain/ports/order-carrier.port';
import { SCOPE } from './accounts-world';

const AGENT: DispatchCaller = {
  scope: SCOPE,
  storeIds: ['11'],
  assigned: { storeIds: ['11'], administratorId: '41' },
};
const orderOf = (id: string, assigneeId: string) =>
  ({
    id,
    storeId: '11',
    assigneeId,
    status: 'Shipped',
    carrierAccountId: null,
    exchange: null,
  }) as unknown as DispatchOrderFacts;
const ORDERS = [orderOf('1', '41'), orderOf('2', '42')];
const NOTHING_SEEN = { locations: new Set<string>(), units: new Set<string>() };
const requestOf = (...ids: string[]) => ({ ids }) as unknown as DispatchRequest;

/** A planner over {@link ORDERS}, whose parcels are `live`; `locked` is what it asked to lock. */
function plannerOf(live: readonly Partial<ParcelRecord>[] = []) {
  const locked: string[][] = [];
  const among = (ids: readonly string[]) => ORDERS.filter(({ id }) => ids.includes(id));
  const ports: PlannerPorts = {
    orders: {
      placesOf: (_scope, _stores, ids) => Promise.resolve(among(ids)),
      findForDispatch: (_scope, _stores, ids, options) => {
        if (options?.lock === true) locked.push([...ids]);
        return Promise.resolve(among(ids));
      },
    },
    parcels: { ofOrders: () => Promise.resolve(live as ParcelRecord[]) },
    accounts: { shareAll: () => Promise.resolve([]) },
    adapters: { find: () => undefined },
    places: { check: () => Promise.resolve({ wilaya: true, commune: true }) },
    stock: { shortOrdersOf: () => Promise.resolve(new Set()) },
    origins: new RegisteredDispatchOrigins(),
    units: { stillHeld: () => Promise.resolve(true) },
  };
  return { planner: new DispatchPlanner(ports), locked };
}

describe('starting a dispatch', () => {
  it("never locks an order out of the caller's reach", async () => {
    // Arrange
    const { planner, locked } = plannerOf();

    // Act
    const plan = await planner.plan(AGENT, requestOf('1', '2'), {
      lock: true,
      sight: NOTHING_SEEN,
      answerableStoreIds: new Set(),
    });

    // Assert
    expect(locked).toEqual([['1']]);
    expect(plan.failures).toContainEqual({ codOrderId: '2', reason: 'notFound', detail: null });
  });

  it('lists the live parcel the plan saw, though it failed before the parcels are read back', async () => {
    // Arrange
    const parcel = { id: '50', codOrderId: '1', batchId: '7', state: 'dispatching' } as const;
    const { planner } = plannerOf([parcel]);
    const batches: DispatchBatchRecord[] = [];
    const service = new DispatchService<null>({
      reach: { run: (_ctx, work) => work(AGENT) },
      planner,
      parcels: {
        ofOrders: () => Promise.resolve([{ ...parcel, state: 'failed' } as unknown as ParcelRecord]),
        insertAbsent: () => Promise.resolve(),
      },
      batches: { newId: () => '8', insert: (_scope, batch) => (batches.push(batch), Promise.resolve()) },
      activity: { dispatchAsked: () => Promise.resolve() },
      queue: { add: () => Promise.resolve() },
      signals: { preflightRefused: () => undefined, notQueued: () => undefined, batch: (work) => work() },
      requesterOf: () => Promise.resolve(null),
      origins: new RegisteredDispatchOrigins(),
      sightOf: () => Promise.resolve(NOTHING_SEEN),
      answerableStoresOf: () => Promise.resolve(new Set()),
    });

    // Act
    await service.start(null, requestOf('1'));

    // Assert
    expect(batches).toMatchObject([{ preflightFailures: [], parcelIds: ['50'] }]);
  });
});
