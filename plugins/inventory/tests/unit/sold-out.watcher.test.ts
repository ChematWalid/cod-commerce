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
const SHIRT = { productId: '1', variantId: '42' };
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
    changed: () => Promise.reject(new Error('a movement neither starts nor stops counting')),
    stockChanged: ({ businessId }: TenantScope, storeId, changes) => {
      told.push([businessId, storeId, changes]);
      return Promise.resolve();
    },
  }).onModuleInit();
  const move = (...movements: StockMovement[]) => handler(new StockMovementEvent({} as RequestContext, movements));
  return { move, told, asked };
}

describe('telling the storefront what an order took or gave back', () => {
  it.each([
    ['a hold', new Allocation({ quantity: 2, productVariant }), 1, { before: 3, after: 1 }],
    ['a hold past the shelf', new Allocation({ quantity: 3, productVariant }), -1, { before: 2, after: -1 }],
    ['a release', new Release({ quantity: 2, productVariant }), 2, { before: 0, after: 2 }],
    ['a cancelled sale', new Cancellation({ quantity: 1, productVariant }), 1, { before: 0, after: 1 }],
    ['an adjustment', new StockAdjustment({ quantity: -4, productVariant }), 0, { before: 4, after: 0 }],
  ])('passes on what was left before and after, in the scope of the item: %s', async (_case, movement, left, units) => {
    const { move, told } = watcherOver({ ...shirt, sellable: left });

    await move(movement);

    expect(told).toEqual([['7', '5', [{ ...SHIRT, ...units }]]]);
  });

  it('reads and tells nothing for a sale, which takes what the order already held', async () => {
    const { move, asked, told } = watcherOver({ ...shirt, sellable: 0 });

    await move(new Sale({ quantity: -2, productVariant }));

    expect([asked, told]).toEqual([[], []]);
  });

  it('adds up two lines of one variant, and leaves an uncounted one out', async () => {
    const { move, told } = watcherOver({ ...shirt, sellable: 0 });
    const uncounted = new ProductVariant({ id: 44 });

    await move(
      new Allocation({ quantity: 1, productVariant }),
      new Allocation({ quantity: 2, productVariant }),
      new Allocation({ quantity: 9, productVariant: uncounted }),
    );

    expect(told).toEqual([['7', '5', [{ ...SHIRT, before: 3, after: 0 }]]]);
  });

  it('tells each store once, of its own variants only', async () => {
    const small = { ...shirt, variantId: '41', sellable: 0 };
    const { move, told } = watcherOver(small, { ...shirt, sellable: 1 }, { ...cap, sellable: 0 });
    const holdOf = (id: number) => new Allocation({ quantity: 1, productVariant: new ProductVariant({ id }) });

    await move(holdOf(41), holdOf(42), holdOf(43));

    expect(told).toEqual([
      [
        '7',
        '5',
        [
          { ...SHIRT, variantId: '41', before: 1, after: 0 },
          { ...SHIRT, before: 2, after: 1 },
        ],
      ],
      ['8', '6', [{ productId: '2', variantId: '43', before: 1, after: 0 }]],
    ]);
  });
});
