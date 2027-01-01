import {
  CATALOG_MAX_PAGE_SIZE,
  productInputSchema,
  type ProductInput,
  productListQuerySchema,
  productPatchSchema,
  type ProductPatchInput,
  soldOutListQuerySchema,
  soldOutOrdersInputSchema,
} from '@cod/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogReadService } from '../../application/catalog-read.service';
import { CreateProductService } from '../../application/create-product.service';
import { GetProductService } from '../../application/get-product.service';
import { ListProductsService } from '../../application/list-products.service';
import type { ProductView } from '../../application/product-view';
import { SoldOutService } from '../../application/sold-out.service';
import { UpdateProductService } from '../../application/update-product.service';
import { SoldOutFromStockError } from '../../domain/errors';
import { ProductWorld } from '../fakes/product-world';
import { scopeA, scopeB } from '../support/builders';

const SIZES = [{ name: 'Size', values: ['S', 'M', 'L'] }];
const LISTED = { skip: 0, take: 20 };

describe('sold out from stock', () => {
  let world: ProductWorld;
  beforeEach(() => {
    world = new ProductWorld();
    world.openStore(scopeA, 'keep');
  });
  const ctx = () => world.ctxOf(scopeA);

  const create = async (input: Partial<ProductInput> = {}, scope = scopeA): Promise<ProductView> => {
    const command = productInputSchema.parse({ title: 'Shirt', status: 'active', price: 1500, ...input });
    return (await new CreateProductService(world.ports).create(world.ctxOf(scope), scope, command)).product;
  };
  const inSizes = () => create({ title: 'Shirt', slug: 'shirt', optionGroups: SIZES });
  const save = async ({ id }: ProductView, patch: ProductPatchInput) =>
    (await new UpdateProductService(world.ports).update(ctx(), scopeA, id, productPatchSchema.parse(patch))).product;
  const opened = ({ id }: ProductView) => new GetProductService(world.ports).byId(ctx(), scopeA, id);
  const bought = () => new CatalogReadService(world.ports).findBySlug(ctx(), 'shirt', 'productPage');

  const count = ({ variants }: ProductView, ...units: readonly (number | null)[]): void => {
    for (const [index, left] of units.entries()) {
      if (left !== null) world.saleStates.unitsLeft.set(variants[index]?.id ?? '', left);
    }
  };
  const marksOf = (variants: readonly { readonly soldOut: boolean }[] = []) => variants.map(({ soldOut }) => soldOut);

  it('marks the one size of three that is out, not the product', async () => {
    const shirt = await inSizes();
    count(shirt, 4, 0, 1);

    const [editor, page] = [await opened(shirt), await bought()];

    expect([editor?.soldOut, marksOf(editor?.variants)]).toEqual([false, [false, true, false]]);
    expect([page?.soldOut, marksOf(page?.variants)]).toEqual([false, [false, true, false]]);
  });

  it('keeps the uncounted sizes available, and the switch working, when one of three is counted', async () => {
    const shirt = await inSizes();
    count(shirt, 0, null, null);

    const before = await opened(shirt);
    const switched = await save(shirt, { settings: { soldOut: true } });

    expect([before?.soldOut, before?.countedFromStock, marksOf(before?.variants)]).toEqual([
      false,
      false,
      [true, false, false],
    ]);
    expect([switched.soldOut, marksOf(switched.variants)]).toEqual([true, [true, true, true]]);
  });

  it('takes orders for a size at 0 only while the product takes orders when out', async () => {
    const shirt = await inSizes();
    count(shirt, 0, 3, 3);

    const taking = await bought();
    await save(shirt, { settings: { allowOutOfStockOrders: false } });
    const stopped = await bought();

    expect(taking?.variants[0]).toMatchObject({ soldOut: true, orderable: true });
    expect(stopped?.variants.map(({ orderable }) => orderable)).toEqual([false, true, true]);
  });

  it('is sold out when every visible size is out, whatever a hidden one has left', async () => {
    const shirt = await inSizes();
    count(shirt, 0, 0, 7);
    const hidden = await save(shirt, { variants: [{ id: shirt.variants[2]?.id ?? '', isHidden: true }] });

    expect([hidden.soldOut, hidden.countedFromStock]).toEqual([true, true]);
    expect(marksOf(hidden.variants)).toEqual([true, true, false]);
  });

  it('sells out a pack with its products and keeps its orders open only while they do', async () => {
    const pack = await create({ title: 'Pack', slug: 'shirt', type: 'pack', price: 0 });
    const packVariantId = pack.variants[0]?.id ?? '';

    world.saleStates.shortPacks.add(packVariantId);
    const [editor, keepsSelling] = [await opened(pack), await bought()];
    world.saleStates.stoppedPacks.add(packVariantId);
    const stopped = await bought();

    expect([editor?.soldOut, editor?.countedFromStock]).toEqual([true, false]);
    expect(keepsSelling).toMatchObject({
      soldOut: true,
      orderable: true,
      variants: [{ soldOut: true, orderable: true }],
    });
    expect(stopped).toMatchObject({ soldOut: true, orderable: false, variants: [{ soldOut: true, orderable: false }] });
  });

  it('a pack switched off by hand cannot be ordered, though its products keep selling', async () => {
    const pack = await create({ title: 'Pack', slug: 'shirt', type: 'pack', price: 0 });

    await save(pack, { settings: { soldOut: true } });

    expect(await bought()).toMatchObject({ soldOut: true, orderable: false, variants: [{ orderable: false }] });
  });

  it('refuses the switch of a fully counted product and writes nothing', async () => {
    const shirt = await inSizes();
    count(shirt, 1, 1, 1);

    await expect(save(shirt, { settings: { soldOut: true, isFragile: true } })).rejects.toBeInstanceOf(
      SoldOutFromStockError,
    );

    expect((await opened(shirt))?.settings).toMatchObject({ soldOut: false, isFragile: false });
  });

  it('saves the other settings of a fully counted product when the switch is sent unchanged', async () => {
    const shirt = await inSizes();
    count(shirt, 1, 1, 1);

    const saved = await save(shirt, { settings: { soldOut: false, isFragile: true } });

    expect(saved.settings.isFragile).toBe(true);
  });

  it('leaves out the switch of a product once stock says it is available', async () => {
    const shirt = await inSizes();
    await save(shirt, { settings: { soldOut: true } });

    count(shirt, 1, 0, 0);

    expect((await opened(shirt))?.soldOut).toBe(false);
  });

  it('gives the admin list, the sold-out tab and the editor the same answer, read once for the page', async () => {
    const [out, left] = [await create({ title: 'Out' }), await create({ title: 'Left' })];
    count(out, 0);
    count(left, 2);
    const list = (tab: string) =>
      new ListProductsService(world.ports).list(ctx(), scopeA, productListQuerySchema.parse({ tab }));
    const editors = [await opened(out), await opened(left)].map((view) => view?.soldOut);
    world.saleStates.reads = 0;

    const all = await list('all');
    const reads = world.saleStates.reads;
    const tab = await list('sold-out');

    expect(editors).toEqual([true, false]);
    expect(Object.fromEntries(all.items.map(({ title, soldOut }) => [title, soldOut]))).toEqual({
      Out: true,
      Left: false,
    });
    expect(reads).toBe(1);
    expect(tab.items.map(({ title }) => title)).toEqual(['Out']);
  });

  it('hides a counted, sold-out product from the lists of a store that hides them', async () => {
    const [out, left] = [await create({ title: 'Out' }), await create({ title: 'Left' })];
    count(out, 0);
    count(left, 2);
    world.openStore(scopeA, 'hide');
    const reads = new CatalogReadService(world.ports);

    const listed = await reads.listVisible(ctx(), 'listing', LISTED);
    const among = await reads.listVisibleAmong(ctx(), 'listing', [out.id, left.id], LISTED);

    expect([listed.items, among.items].map((items) => items.map(({ title }) => title))).toEqual([['Left'], ['Left']]);
  });

  it('names an asked product restocked between the page and the click, decided under its lock', async () => {
    const [lamp, shirt] = [await create({ title: 'Lamp' }), await create()];
    count(lamp, 0);
    count(shirt, 0);
    vi.spyOn(world.products, 'lockForUpdate').mockImplementationOnce(() => {
      count(lamp, 5);
      return Promise.resolve(true);
    });

    const stopped = await new SoldOutService(world.ports).stopOrders(
      ctx(),
      scopeA,
      soldOutOrdersInputSchema.parse({ productIds: [lamp.id, shirt.id] }),
    );

    expect(stopped.changed.map(({ productId }) => productId)).toEqual([shirt.id]);
    expect(stopped.notSoldOut).toEqual([lamp.id]);
  });

  it('stops orders of every sold-out product page by page, in id order, without skipping one restocked meanwhile', async () => {
    const products: ProductView[] = [];
    for (let index = 0; index < CATALOG_MAX_PAGE_SIZE + 2; index += 1) products.push(await create());
    const foreign = await create({}, scopeB);
    for (const product of [...products, foreign]) count(product, 0);
    const [first] = products;
    const paging = vi.spyOn(world.products, 'listIdsAfter').mockImplementationOnce(async (...page) => {
      const found = await world.products.listIdsAfter(...page);
      if (first !== undefined) count(first, 5);
      return found;
    });
    const service = new SoldOutService(world.ports);

    const stopped = await service.stopOrders(ctx(), scopeA, soldOutOrdersInputSchema.parse({}));

    expect(stopped.changed.map(({ productId }) => productId)).toEqual(products.slice(1).map(({ id }) => id));
    expect(stopped.notSoldOut).toEqual([]);
    expect(new Set(paging.mock.calls.map(([, { take }]) => take))).toEqual(new Set([CATALOG_MAX_PAGE_SIZE]));
    expect((await service.list(ctx(), scopeA, soldOutListQuerySchema.parse({}))).totalItems).toBe(products.length - 1);
  });
});
