import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type RequestContext, type VendureEvent } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_METRICS } from '../../domain/constants';
import type { JournalledMovement, RecordedMovement } from '../../domain/ports/movement-recorder.port';
import { CountSignals } from '../../infrastructure/count.signals';
import { InventorySignals } from '../../infrastructure/inventory.signals';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const MOVEMENT: RecordedMovement = {
  id: '1',
  productId: '8',
  recordedAt: new Date(0),
  item: { storeId: '5', variantId: '42', name: 'Kaftan', sku: 'KAF-1' },
  reason: 'received',
  bucket: 'shelf',
  direction: 'in',
  quantity: 3,
  unitCost: 900,
  isAlreadyPaid: false,
  previousUnitCost: 800,
  note: 'from Sara',
  links: {},
  actorId: 1,
};

function booted() {
  const pending: VendureEvent[] = [];
  let deliver: (event: VendureEvent) => void = () => undefined;
  const bus = {
    ofType: () => ({
      subscribe: (handle: (event: VendureEvent) => void) => {
        deliver = handle;
      },
    }),
    publish: (event: VendureEvent) => {
      pending.push(event);
      return Promise.resolve();
    },
  } as unknown as EventBus;
  const signals = new InventorySignals(bus, new CountSignals());
  signals.onApplicationBootstrap();
  const commit = () => {
    pending.forEach(deliver);
  };
  return { signals, commit };
}

const added: [string, number, Attributes][] = [];
const lines: Record<string, unknown>[] = [];

beforeEach(() => {
  added.length = 0;
  lines.length = 0;
  const createCounter = (name: string) => ({
    add: (value: number, on: Attributes) => added.push([name, value, on]),
  });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
  vi.spyOn(Logger, 'info').mockImplementation((line) => {
    lines.push(JSON.parse(line) as Record<string, unknown>);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('inventory signals', () => {
  it.each([
    ['variant', MOVEMENT.item],
    ['package', { storeId: '5', packagingId: '11', name: 'Small box' }],
  ])('counts a movement of a %s once by item, reason and direction, only after the commit', async (kind, item) => {
    const { signals, commit } = booted();

    await signals.recorded(SCOPE, { ...MOVEMENT, item } as JournalledMovement);
    expect(added).toEqual([]);
    commit();

    expect(added).toEqual([[INVENTORY_METRICS.stockMovements, 1, { item: kind, reason: 'received', direction: 'in' }]]);
  });

  it('logs ids and units, never a price, a note or a name', async () => {
    const { signals, commit } = booted();

    await signals.recorded(SCOPE, MOVEMENT);
    commit();

    expect(lines).toEqual([
      {
        event: 'inventory.movement',
        businessId: '9',
        storeId: '5',
        variantId: '42',
        movementId: '1',
        reason: 'received',
        bucket: 'shelf',
        direction: 'in',
        quantity: 3,
      },
    ]);
  });

  it('counts a corrected entry by its reason and logs which entry it was, and by how much', async () => {
    const { signals, commit } = booted();
    const corrects = { movementId: '7', recordedAt: new Date(0), units: -90, isAlreadyPaid: false };

    await signals.recorded(SCOPE, {
      ...MOVEMENT,
      ...{ reason: 'entry_corrected', direction: 'none', quantity: 0, corrects },
    });
    commit();

    expect(added.map(([, , on]) => on)).toEqual([{ item: 'variant', reason: 'entry_corrected', direction: 'none' }]);
    expect(lines).toMatchObject([{ reason: 'entry_corrected', correctsMovementId: '7', correctedUnits: -90 }]);
  });

  it('counts the answers of a count after the commit, and names the orders by their ids', async () => {
    const { signals, commit } = booted();
    const countedShipments = [
      { codOrderId: '70', units: 2, isCounted: true },
      { codOrderId: '71', units: 3, isCounted: false },
    ];

    await signals.recorded(SCOPE, { ...MOVEMENT, reason: 'stock_count', countedShipments });
    const before = added.length;
    commit();

    expect([before, added.slice(1)]).toEqual([
      0,
      [
        [INVENTORY_METRICS.countAnswers, 1, { outcome: 'counted' }],
        [INVENTORY_METRICS.countAnswers, 1, { outcome: 'left_out' }],
      ],
    ]);
    expect(lines[1]).toEqual({
      ...{ event: 'inventory.count_answered', businessId: '9', storeId: '5', variantId: '42', movementId: '1' },
      ...{ countedOrderIds: ['70'], leftOutOrderIds: ['71'] },
    });
  });

  it('still logs when the meter fails', async () => {
    vi.spyOn(metrics, 'getMeter').mockImplementation(() => {
      throw new Error('meter');
    });
    const { signals, commit } = booted();

    await signals.recorded(SCOPE, MOVEMENT);
    commit();

    expect(lines).toHaveLength(1);
  });
});
