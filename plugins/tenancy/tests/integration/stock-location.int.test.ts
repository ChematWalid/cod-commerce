import { failureOf } from '@cod/testing';
import {
  ChannelService,
  LanguageCode,
  ProductService,
  ProductVariantService,
  type RequestContext,
  RequestContextService,
  StockLocationService,
  TransactionalConnection,
} from '@vendure/core';
import gql from 'graphql-tag';
import { describe, expect, it } from 'vitest';
import { channelTokenOf } from './admin-api-session';
import { useStoreApi } from './store-api-harness';

type VariantInput = Parameters<ProductVariantService['create']>[1][number];
type VariantStock = Pick<VariantInput, 'trackInventory' | 'stockOnHand'>;
// eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- GlobalFlag lives in @vendure/common, not a dependency here
const UNCOUNTED: VariantStock = { trackInventory: 'FALSE' as VariantInput['trackInventory'] };
const countedAt = (stockOnHand: number): VariantStock => ({
  // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- GlobalFlag lives in @vendure/common, not a dependency here
  trackInventory: 'TRUE' as VariantInput['trackInventory'],
  stockOnHand,
});

const ADD_ITEM = gql`
  mutation ($variantId: ID!, $quantity: Int!) {
    addItemToOrder(productVariantId: $variantId, quantity: $quantity) {
      __typename
    }
  }
`;

describe("the platform's one stock location (D6103)", () => {
  const api = useStoreApi(1021);

  const sql = <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    api.server.app.get(TransactionalConnection).rawConnection.query<T[]>(statement, [...parameters]);

  const contextOn = async (channelId: number): Promise<RequestContext> => {
    const contexts = api.server.app.get(RequestContextService);
    const onDefault = await contexts.create({ apiType: 'admin' });
    const channelOrToken = await api.server.app.get(ChannelService).findOne(onDefault, channelId);
    return contexts.create({ apiType: 'admin', channelOrToken });
  };

  const locationsOn = async (channelId: number): Promise<string[]> => {
    const { items } = await api.server.app.get(StockLocationService).findAll(await contextOn(channelId));
    return items.map(({ id }) => String(id));
  };

  async function aVariant(channelId: number, slug: string, stock: VariantStock = UNCOUNTED): Promise<number> {
    const ctx = await contextOn(channelId);
    const translation = { languageCode: LanguageCode.en, name: slug, slug, description: '' };
    const product = await api.server.app.get(ProductService).create(ctx, { translations: [translation] });
    const [variant] = await api.server.app
      .get(ProductVariantService)
      .create(ctx, [{ productId: product.id, sku: slug, translations: [translation], ...stock }]);
    if (variant === undefined) throw new Error(`${slug} has no variant`);
    return variant.id as number;
  }

  it('puts the stores of every business on it, one opened by an owner in another store too', async () => {
    await api.asAlpha();
    const second = await api.createStore('alpha-second');
    const { channelId } = await api.rows().findOneByOrFail({ id: second.id });

    const everywhere = await sql<{ id: string }>('SELECT id::text AS id FROM stock_location');

    expect(everywhere).toHaveLength(1);
    for (const store of [api.alpha.store.channelId, api.bravo.store.channelId, channelId]) {
      expect(await locationsOn(store)).toEqual(everywhere.map(({ id }) => id));
    }
  });

  it('refuses a second location in the database of a plugin test server', async () => {
    const creating = api.server.app
      .get(StockLocationService)
      .create(await contextOn(api.alpha.store.channelId), { name: 'Second' });

    await expect(creating).rejects.toMatchObject({ driverError: { code: '23505' } });
  });

  it('gives a new variant its one level row, and never calls an uncounted one short', async () => {
    const { channelId } = api.alpha.store;
    const variantId = await aVariant(channelId, 'uncounted');

    const levels = await sql(
      'SELECT "stockOnHand" AS "onHand", "stockAllocated" AS allocated FROM stock_level WHERE "productVariantId" = $1',
      [variantId],
    );
    const ctx = await contextOn(channelId);
    const variants = api.server.app.get(ProductVariantService);
    const variant = await variants.findOne(ctx, variantId);
    if (variant === undefined) throw new Error('the variant is gone');

    expect(levels).toEqual([{ onHand: 0, allocated: 0 }]);
    expect(await variants.getSaleableStockLevel(ctx, variant)).toBe(Number.MAX_SAFE_INTEGER);
    expect(await variants.getFulfillableStockLevel(ctx, variant)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("tells a shopper of one store nothing about another store's product, in stock, sold out or uncounted", async () => {
    const { alpha, bravo, shopClient, server } = api;
    const own = await aVariant(alpha.store.channelId, 'own', countedAt(3));
    const foreign = [
      await aVariant(bravo.store.channelId, 'foreign-uncounted'),
      await aVariant(bravo.store.channelId, 'foreign-in-stock', countedAt(3)),
      await aVariant(bravo.store.channelId, 'foreign-sold-out', countedAt(0)),
    ];
    shopClient.setChannelToken(await channelTokenOf(server.app, alpha.store.channelId));
    const add = (variantId: number, quantity: number) =>
      shopClient.query<{ addItemToOrder: { __typename: string } }>(ADD_ITEM, {
        variantId: `T_${String(variantId)}`,
        quantity,
      });

    const added = await add(own, 1);
    const tooMany = await add(own, 9);

    expect(added.addItemToOrder.__typename).toBe('Order');
    expect(tooMany.addItemToOrder.__typename).toBe('InsufficientStockError');
    for (const variantId of foreign) {
      for (const quantity of [1, 9]) {
        expect(await failureOf(add(variantId, quantity))).toEqual({ codes: ['ENTITY_NOT_FOUND'], data: null });
      }
    }
  });
});
