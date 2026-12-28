import type { TenantScope } from '@cod/shared';
import {
  Allocation,
  Cancellation,
  type EventBus,
  ProductVariant,
  Release,
  type RequestContext,
  Sale,
  StockAdjustment,
  type StockMovement,
  StockMovementEvent,
  type TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { SoldOutWatcher } from '../../infrastructure/sold-out.watcher';

const shirt = { businessId: '7', storeId: '5', productId: '1', variantId: '42' };
const cap = { businessId: '8', storeId: '6', productId: '2', variantId: '43' };
const productVariant = new ProductVariant({ id: 42 });

function watcherOver(...left: readonly (typeof shirt & { readonly sellable: number })[]) {
  const told: unknown[] = [];
  const asked: unknown[] = [];
  let handler: (event: StockMovementEvent) => Promise<void> = () => Promise.resolve();
  const bus = {
    registerBlockingEventHandler: (registered: { handler: typeof handler }) => {
      handler = registered.handler;
    },
  };
  const connection = {
    getRepository: () => ({
      query: (_sql: string, [ids]: [string[]]) => {
        asked.push(ids);
        return Promise.resolve(left.filter(({ variantId }) => ids.includes(variantId)));
      },
    }),
  };
  new SoldOutWatcher(bus as unknown as EventBus, connection as unknown as TransactionalConnection, {
    changed: ({ businessId }: TenantScope, storeId, productId) => {
      told.push([businessId, storeId, productId]);
      return Promise.resolve();
    },
  }).onModuleInit();
  const move = (...movements: StockMovement[]) => handler(new StockMovementEvent({} as RequestContext, movements));
  return { move, told, asked };
}

describe('telling the storefront that an order took or gave back the last unit', () => {
  it.each([
    ['a hold of the last units', new Allocation({ quantity: 2, productVariant }), 0],
    ['a hold past the shelf', new Allocation({ quantity: 3, productVariant }), -1],
    ['a release of the last units', new Release({ quantity: 2, productVariant }), 2],
    ['a cancelled sale', new Cancellation({ quantity: 1, productVariant }), 1],
    ['an adjustment to nothing', new StockAdjustment({ quantity: -4, productVariant }), 0],
  ])('tells once, in the scope of the item: %s', async (_case, movement, sellable) => {
    const { move, told } = watcherOver({ ...shirt, sellable });

    await move(movement);

    expect(told).toEqual([['7', '5', '1']]);
  });

  it.each([
    ['a hold that leaves some', new Allocation({ quantity: 2, productVariant }), 1],
    ['a hold of what was out already', new Allocation({ quantity: 2, productVariant }), -2],
    ['a release that leaves it out', new Release({ quantity: 2, productVariant }), 0],
  ])('tells nothing: %s', async (_case, movement, sellable) => {
    const { move, told } = watcherOver({ ...shirt, sellable });

    await move(movement);

    expect(told).toEqual([]);
  });

  it('reads nothing for a sale, which takes what the order already held', async () => {
    const { move, asked } = watcherOver({ ...shirt, sellable: 0 });

    await move(new Sale({ quantity: -2, productVariant }));

    expect(asked).toEqual([]);
  });

  it('adds up two lines of one variant, and leaves an uncounted one out', async () => {
    const { move, told } = watcherOver({ ...shirt, sellable: 0 });
    const uncounted = new ProductVariant({ id: 44 });

    await move(
      new Allocation({ quantity: 1, productVariant }),
      new Allocation({ quantity: 2, productVariant }),
      new Allocation({ quantity: 9, productVariant: uncounted }),
    );

    expect(told).toEqual([['7', '5', '1']]);
  });

  it('tells each product in its own store, one event for two sizes of one', async () => {
    const small = { ...shirt, variantId: '41', sellable: 0 };
    const { move, told } = watcherOver(small, { ...shirt, sellable: 0 }, { ...cap, sellable: 0 });
    const holdOf = (id: number) => new Allocation({ quantity: 1, productVariant: new ProductVariant({ id }) });

    await move(holdOf(41), holdOf(42), holdOf(43));

    expect(told).toEqual([
      ['7', '5', '1'],
      ['8', '6', '2'],
    ]);
  });
});
