import { productInputSchema, soldOutListQuerySchema, soldOutOrdersInputSchema } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { CreateProductService } from '../../application/create-product.service';
import { SoldOutService } from '../../application/sold-out.service';
import { UpdateProductService } from '../../application/update-product.service';
import type { CoreId } from '../../domain/core-id';
import { InvalidCatalogInputError } from '../../domain/errors';
import { ProductWorld } from '../fakes/product-world';
import { scopeA, scopeA2, scopeB } from '../support/builders';

describe('stopping and resuming the orders of sold-out packs', () => {
  let world: ProductWorld;
  let service: SoldOutService;

  beforeEach(() => {
    world = new ProductWorld();
    service = new SoldOutService(world.ports);
  });

  async function switchedOff(title: string, type: 'physical' | 'pack', scope = scopeA): Promise<CoreId> {
    const ctx = world.ctxOf(scope);
    const input = productInputSchema.parse({ title, type, status: 'active', price: 1500 });
    const { product } = await new CreateProductService(world.ports).create(ctx, scope, input);
    await new UpdateProductService(world.ports).update(ctx, scope, product.id, { settings: { soldOut: true } });
    return product.id;
  }

  const apply = (action: 'stopOrders' | 'resumeOrders', productIds: readonly CoreId[]) =>
    service[action](world.ctxOf(scopeA), scopeA, soldOutOrdersInputSchema.parse({ productIds }));

  it.each([
    ['stopOrders', false],
    ['resumeOrders', true],
  ] as const)('%s for all leaves packs as they are, and a named pack is refused', async (action, allows) => {
    const lamp = await switchedOff('Lamp', 'physical');
    const pack = await switchedOff('Pack', 'pack');
    world.events.length = 0;

    const all = await apply(action, []);
    const named = apply(action, [lamp, pack]);

    expect(all).toEqual({
      changed: [{ productId: lamp, title: 'Lamp', allowOutOfStockOrders: allows }],
      notSoldOut: [],
    });
    await expect(named).rejects.toBeInstanceOf(InvalidCatalogInputError);
    expect(world.events.map(({ productId }) => productId)).toEqual([lamp]);
    expect(await world.settings.findByProduct(world.ctxOf(scopeA), scopeA, pack)).toMatchObject({
      soldOut: true,
      allowOutOfStockOrders: null,
    });
  });

  it('says nothing of a pack of another store or business', async () => {
    const elsewhere = [
      await switchedOff('Other store pack', 'pack', scopeA2),
      await switchedOff('Foreign pack', 'pack', scopeB),
    ];

    expect(await apply('stopOrders', elsewhere)).toEqual({ changed: [], notSoldOut: [] });
  });

  it('lists a sold-out pack without a stock setting', async () => {
    const pack = await switchedOff('Pack', 'pack');

    const { items } = await service.list(world.ctxOf(scopeA), scopeA, soldOutListQuerySchema.parse({}));

    expect(items).toEqual([{ productId: pack, title: 'Pack', allowOutOfStockOrders: null }]);
  });
});
