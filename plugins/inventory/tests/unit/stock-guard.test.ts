import { type UnitsInTheWayKind } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StockGuardService } from '../../application/stock-guard.service';
import { INVENTORY_METRICS } from '../../domain/constants';
import { StockGuardSignals } from '../../infrastructure/stock-guard.signals';
import { CALLER, StockWorld } from '../fakes/stock-world';

describe('the units that keep an option from being removed', () => {
  let world: StockWorld;
  let guard: StockGuardService;
  let withCarrier: Map<string, number>;
  let blocked: [readonly string[], readonly UnitsInTheWayKind[]][];

  beforeEach(() => {
    world = new StockWorld();
    withCarrier = new Map();
    blocked = [];
    guard = new StockGuardService({
      ...world.ports,
      goods: { atCarrierOf: () => Promise.resolve(withCarrier) },
      signals: {
        removalBlocked: (_store, variantIds, kinds) => blocked.push([variantIds, [...kinds]]),
        keptUnderNewOptions: () => undefined,
      },
    });
  });

  it('are counted by where they are: 38 on the shelf, 2 damaged, 3 held, 4 with the carrier', async () => {
    const variantId = world.variant('42');
    await world.add({ variantId, quantity: 40, price: 900 });
    await world.adjust(world.itemOf(variantId).id, { delta: -2, reason: 'damaged' });
    world.shelf.set(variantId, { onHand: 38, allocated: 3, isCounted: true });
    withCarrier.set(variantId, 4);
    world.calls.length = 0;

    const units = await guard.unitsInTheWay(CALLER, [variantId], true);

    expect(units.get(variantId)).toEqual([
      { kind: 'on-shelf', count: 38 },
      { kind: 'damaged', count: 2 },
      { kind: 'held', count: 3 },
      { kind: 'with-carrier', count: 4 },
    ]);
    expect(world.calls).toEqual(['stock 42']);
    expect(blocked).toEqual([[['42'], ['on-shelf', 'damaged', 'held', 'with-carrier']]]);
  });

  it('are read for an option that is not removed without a lock and without a blocked removal', async () => {
    const variantId = world.variant('42');
    await world.add({ variantId, quantity: 40, price: 900 });
    world.calls.length = 0;

    const units = [await guard.unitsOf(CALLER, [variantId], true), await guard.unitsOf(CALLER, [variantId], false)];

    expect(units.map((each) => each.get(variantId))).toEqual([[{ kind: 'on-shelf', count: 40 }], [{ kind: 'untold' }]]);
    expect([world.calls, blocked]).toEqual([[], []]);
  });

  it('are only said to be there to a member who may not see the stock, neither how many nor where', async () => {
    const variantId = world.variant('42');
    await world.add({ variantId, quantity: 40, price: 900 });
    withCarrier.set(variantId, 4);

    const units = await guard.unitsInTheWay(CALLER, [variantId], false);

    expect(units.get(variantId)).toEqual([{ kind: 'untold' }]);
  });

  it('are none for an option without units, one below 0, and one that is not counted', async () => {
    const [empty, short, uncounted] = [world.variant('42'), world.variant('43'), world.variant('44')];
    await world.add({ variantId: empty, quantity: 0 }, { variantId: short, quantity: 0 });
    world.shelf.set(short, { onHand: -2, allocated: 0, isCounted: true });
    world.shelf.set(uncounted, { onHand: 9, allocated: 9, isCounted: false });
    withCarrier.set(uncounted, 9);

    expect((await guard.unitsInTheWay(CALLER, [empty, short, uncounted], true)).size).toBe(0);
    expect(blocked).toEqual([]);
  });
});

describe('a removal that was blocked', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is counted once per place and logged by ids, without a name', () => {
    const added: [string, number, Attributes][] = [];
    const createCounter = (name: string) => ({
      add: (value: number, on: Attributes) => added.push([name, value, on]),
    });
    vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
    const logged = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);

    new StockGuardSignals().removalBlocked(CALLER, ['42', '43'], new Set(['on-shelf', 'held']));

    expect(added).toEqual([
      [INVENTORY_METRICS.removalsBlocked, 1, { kind: 'on-shelf' }],
      [INVENTORY_METRICS.removalsBlocked, 1, { kind: 'held' }],
    ]);
    expect(JSON.parse(logged.mock.calls[0]?.[0] ?? '')).toEqual({
      ...{ event: 'inventory.removal_blocked', businessId: '7', storeId: '5' },
      ...{ variantIds: ['42', '43'], kinds: ['on-shelf', 'held'] },
    });
  });

  it('that a rename avoided is counted per option and logged by ids', () => {
    const added: [string, number][] = [];
    const createCounter = (name: string) => ({ add: (value: number) => added.push([name, value]) });
    vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
    const logged = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);

    new StockGuardSignals().keptUnderNewOptions(CALLER, ['42', '43']);

    expect(added).toEqual([[INVENTORY_METRICS.optionsRenamed, 2]]);
    expect(JSON.parse(logged.mock.calls[0]?.[0] ?? '')).toEqual({
      ...{ event: 'inventory.kept_under_new_options', businessId: '7', storeId: '5', variantIds: ['42', '43'] },
    });
  });
});
