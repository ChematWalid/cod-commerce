import type { SaleableStockCheck, StockShortage } from '@cod/plugin-order-intake';
import {
  type Order,
  type RequestContext,
  type StockLevelService,
  type StockMovementService,
  type TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { everyLineHolds } from '../fakes/held-units';
import { type LockedSale, OrderStockHold } from '../../infrastructure/vendure/order-stock-hold';

const ctx = {} as RequestContext;
const shortageOf = (over: Partial<StockShortage> = {}): StockShortage => ({
  variantId: 7,
  units: 1,
  takesOrdersWhenOut: false,
  ...over,
});

function aHoldOnOneOfTwoUnits(
  shortages: readonly StockShortage[],
  levels: readonly { readonly stockLocationId: number }[],
) {
  const steps: string[] = [];
  const saleable = {
    lockStockOf: () => Promise.resolve(new Map()),
    shortagesOf: () => Promise.resolve(shortages),
  };
  const stock = {
    createAllocationsForOrderLines: (_ctx: unknown, lines: readonly { quantity: number }[]) => {
      steps.push(`hold ${lines.map(({ quantity }) => quantity).join()}`);
      return Promise.resolve([]);
    },
  };
  const connection = {
    getRepository: () => ({ query: everyLineHolds(1) }),
  };
  const stockLevels = {
    getLockedStockLevelsForVariant: () => Promise.resolve(levels),
    updateStockOnHandForLocation: (_ctx: unknown, variantId: number, locationId: number, change: number) => {
      steps.push(`shelf ${String(variantId)}@${String(locationId)} ${String(change)}`);
      return Promise.resolve();
    },
  };
  const hold = new OrderStockHold(
    saleable as unknown as SaleableStockCheck,
    stock as unknown as StockMovementService,
    connection as unknown as TransactionalConnection,
    stockLevels as unknown as StockLevelService,
  );
  const line = { id: 1, productVariantId: 7, productVariant: { id: 7 }, quantity: 2 };
  const order = { lines: [line] } as unknown as Order;
  const variants: LockedSale['variants'] = new Map();
  const sell = (
    isAtCarrier: boolean,
    open: () => Promise<string> = () => Promise.resolve('55'),
    isShortAtOrigin = () => Promise.resolve(false),
  ) =>
    hold.sellHeld(ctx, { order, variants, isAtCarrier, isShortAtOrigin }, () => {
      steps.push('sell');
      return open();
    });
  const withUnitsAtHand = (work: Parameters<typeof hold.withUnitsAtHand<string>>[2]) =>
    hold.withUnitsAtHand(ctx, order, work);
  return { steps, sell, withUnitsAtHand };
}

const SHELF = [{ stockLocationId: 3 }];

describe('OrderStockHold.sellHeld', () => {
  it('lends the missing units, holds them, sells, then takes the loan back', async () => {
    const { steps, sell } = aHoldOnOneOfTwoUnits([shortageOf()], SHELF);

    const sold = await sell(true);

    expect(sold).toBe('55');
    expect(steps).toEqual(['shelf 7@3 1', 'hold 1', 'sell', 'shelf 7@3 -1']);
  });

  it('holds and sells without a loan when nothing is short', async () => {
    const { steps, sell } = aHoldOnOneOfTwoUnits([], SHELF);

    await sell(false);

    expect(steps).toEqual(['hold 1', 'sell']);
  });

  it('lends for a parcel still here only when every short variant takes orders when out', async () => {
    const all = aHoldOnOneOfTwoUnits([shortageOf({ takesOrdersWhenOut: true })], SHELF);
    const some = aHoldOnOneOfTwoUnits([shortageOf({ takesOrdersWhenOut: true }), shortageOf({ variantId: 8 })], SHELF);

    const answers = [await all.sell(false), await some.sell(false)];

    expect(answers).toEqual(['55', 'stockShort']);
    expect(some.steps).toEqual([]);
  });

  it('refuses a sale the origin lacks units for before it writes, and a total that is short as its own', async () => {
    const isShort = () => Promise.resolve(true);
    const here = aHoldOnOneOfTwoUnits([], SHELF);
    const nowhere = aHoldOnOneOfTwoUnits([shortageOf()], SHELF);

    const answers = [await here.sell(false, undefined, isShort), await nowhere.sell(false, undefined, isShort)];

    expect(answers).toEqual(['locationShort', 'stockShort']);
    expect([here.steps, nowhere.steps]).toEqual([[], []]);
  });

  it.each([
    ['no', []],
    ['two', [{ stockLocationId: 3 }, { stockLocationId: 4 }]],
  ])('fails with nothing written for a variant with %s stock levels', async (_count, levels) => {
    const { steps, sell } = aHoldOnOneOfTwoUnits([shortageOf()], levels);

    const selling = sell(true);

    await expect(selling).rejects.toThrow('not one');
    expect(steps).toEqual([]);
  });

  it('passes on what the sale throws, so that the loan rolls back with the transaction', async () => {
    const { sell } = aHoldOnOneOfTwoUnits([shortageOf()], SHELF);

    const selling = sell(true, () => Promise.reject(new Error('refused')));

    await expect(selling).rejects.toThrow('refused');
  });
});

describe('OrderStockHold.withUnitsAtHand', () => {
  it('lends what the shelf lacks for the whole work, then takes it back', async () => {
    const { steps, withUnitsAtHand } = aHoldOnOneOfTwoUnits([shortageOf({ units: 2 })], SHELF);

    const made = await withUnitsAtHand((shortages) => {
      steps.push(`place, confirm, open, short of ${String(shortages[0]?.units)}`);
      return Promise.resolve('N');
    });

    expect(made).toBe('N');
    expect(steps).toEqual(['shelf 7@3 2', 'place, confirm, open, short of 2', 'shelf 7@3 -2']);
  });
});
