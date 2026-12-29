import { RequestTenantScope } from '@cod/plugin-tenancy';
import { ACTIVITY_ACTIONS, type Snowflake, toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type RequestContext, type VendureEvent } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_METRICS } from '../../../domain/constants';
import { StockItemNotFoundError } from '../../../domain/errors';
import { LocationSignals } from '../../../infrastructure/locations/location.signals';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const BODY = {
  variantId: '42' as Snowflake,
  fromLocationId: '1' as Snowflake,
  toLocationId: '2' as Snowflake,
  quantity: 3,
};
const MOVED = { businessId: '9', storeId: '5', outcome: 'moved' } as const;

const added: [string, Attributes][] = [];
const lines: Record<string, unknown>[] = [];

function booted() {
  const pending: VendureEvent[] = [];
  let deliver: (event: VendureEvent) => void = () => undefined;
  const signals = new LocationSignals({
    ofType: () => ({
      subscribe: (handle: (event: VendureEvent) => void) => {
        deliver = handle;
      },
    }),
    publish: (event: VendureEvent) => {
      pending.push(event);
      return Promise.resolve();
    },
  } as unknown as EventBus);
  signals.onApplicationBootstrap();
  const commit = () => {
    pending.forEach(deliver);
  };
  return { signals, commit };
}

beforeEach(() => {
  added.length = 0;
  lines.length = 0;
  const createCounter = (name: string) => ({ add: (_: number, on: Attributes) => added.push([name, on]) });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
  vi.spyOn(Logger, 'info').mockImplementation((line) => {
    lines.push(JSON.parse(line) as Record<string, unknown>);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('location signals', () => {
  it('counts a transfer by outcome and logs ids and units', async () => {
    const { signals } = booted();

    await signals.transfer(BODY, () => Promise.resolve(MOVED));

    expect(added).toEqual([[INVENTORY_METRICS.stockTransfers, { outcome: 'moved' }]]);
    expect(lines).toEqual([{ event: 'inventory.transfer', ...MOVED, ...BODY }]);
  });

  it.each([
    ['refused', new StockItemNotFoundError()],
    ['failed', new Error('database gone')],
  ])('counts a transfer that is %s and passes the error on', async (outcome, error) => {
    const { signals } = booted();

    await expect(signals.transfer(BODY, () => Promise.reject(error))).rejects.toBe(error);

    expect(added).toEqual([[INVENTORY_METRICS.stockTransfers, { outcome }]]);
    expect(lines).toEqual([]);
  });

  it('logs what is left after a consolidate step', async () => {
    const { signals } = booted();

    await signals.consolidate({ toLocationId: BODY.toLocationId }, () =>
      Promise.resolve({ businessId: '9', storeId: '5', left: 4 }),
    );

    expect(lines).toEqual([
      { event: 'inventory.consolidate', businessId: '9', storeId: '5', toLocationId: '2', left: 4 },
    ]);
  });

  it('logs a location change only after the commit, without its name', async () => {
    const { signals, commit } = booted();
    const log = signals.telling({ recordLocation: () => Promise.resolve() });
    const caller = { scope: SCOPE, storeId: '5', actorId: 1 };

    await log.recordLocation(caller, {
      action: ACTIVITY_ACTIONS.LOCATION_CLOSED,
      locationId: '2',
      name: 'Depot Sara',
    });
    expect(lines).toEqual([]);
    commit();

    expect(lines).toEqual([
      {
        event: 'inventory.location_changed',
        businessId: '9',
        storeId: '5',
        locationId: '2',
        action: ACTIVITY_ACTIONS.LOCATION_CLOSED,
      },
    ]);
  });
});
