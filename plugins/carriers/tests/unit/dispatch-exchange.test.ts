import type { DispatchRequest } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DispatchPlanner } from '../../application/dispatch-plan';
import { RegisteredDispatchOrigins } from '../../application/dispatch-origins.registry';
import type { ParcelRecord } from '../../domain/parcel';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { DispatchOrderFacts } from '../../domain/ports/dispatch-orders.port';
import { DispatchingCarrier } from '../fixtures/dispatching-carrier';
import { SCOPE } from './accounts-world';

const ORDER = {
  ...{ id: '1', orderId: '5', storeId: '11', assigneeId: null, status: 'Confirmed', carrierAccountId: '9' },
  recipient: { phoneE164: '+213555000001', wilayaCode: '16', communeOns: 1601 },
  exchange: { originalId: '900', isCurrent: true, goodsValue: 800 },
} as unknown as DispatchOrderFacts;
const DELIVERED = {
  ...{ id: '50', codOrderId: '900', state: 'dispatched', trackingStatus: 'delivered' },
  ...{ carrierAccountId: '9', reference: 'r0', trackingNumber: 'T-1', carrierParcelId: null },
} as unknown as ParcelRecord;

interface Given {
  readonly order?: Partial<DispatchOrderFacts>;
  readonly parcels?: readonly ParcelRecord[];
  readonly agentId?: string;
  readonly supportsExchange?: boolean;
}

/** The plan of one dispatch request for one order. */
const planOf = ({ order, parcels = [DELIVERED], agentId, supportsExchange = true }: Given) =>
  new DispatchPlanner({
    orders: {
      placesOf: () => Promise.resolve([ORDER]),
      findForDispatch: () => Promise.resolve([{ ...ORDER, ...order }]),
    },
    parcels: { ofOrders: (_scope, ids) => Promise.resolve(parcels.filter((p) => ids.includes(p.codOrderId))) },
    accounts: {
      shareAll: (_scope, ids) =>
        Promise.resolve(
          ids.map((id) => ({ id, system: 'noest', status: 'active' }) as unknown as CarrierAccountRecord),
        ),
    },
    adapters: { find: () => new DispatchingCarrier('finds', { supportsExchange }) },
    places: { check: () => Promise.resolve({ wilaya: true, commune: true }) },
    stock: { shortOrdersOf: () => Promise.resolve(new Set()) },
    origins: new RegisteredDispatchOrigins(),
    units: { stillHeld: () => Promise.resolve(true) },
  }).plan(
    { scope: SCOPE, storeIds: ['11'] },
    { ids: ['1'], ...(agentId === undefined ? {} : { agentId }) } as unknown as DispatchRequest,
    { lock: true, sight: { locations: new Set(), units: new Set() }, answerableStoreIds: new Set() },
  );

describe('planning the dispatch of an exchange (D5310)', () => {
  it("lets the original's current exchange go with the account of the delivered parcel", async () => {
    const plan = await planOf({});

    expect(plan.failures).toEqual([]);
    expect(plan.parcels).toMatchObject([{ codOrderId: '1', carrierAccountId: '9' }]);
  });

  it.each<[string, Given]>([
    ['with another account', { agentId: '10' }],
    ['with an account that takes no exchange', { supportsExchange: false }],
    [
      'that another exchange replaced',
      { order: { exchange: { originalId: '900', isCurrent: false, goodsValue: 800 } } },
    ],
    ['whose original has no delivered parcel', { parcels: [] }],
  ])('refuses one %s', async (_case, given) => {
    const plan = await planOf(given);

    expect(plan.failures).toEqual([{ codOrderId: '1', reason: 'exchangeUnavailable', detail: null }]);
    expect(plan.parcels).toEqual([]);
  });

  it('asks nothing of the kind of an ordinary order', async () => {
    const plan = await planOf({ order: { exchange: null }, parcels: [], supportsExchange: false, agentId: '10' });

    expect(plan.failures).toEqual([]);
    expect(plan.parcels).toHaveLength(1);
  });
});
