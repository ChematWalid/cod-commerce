import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { toCoreId } from '../../domain/core-id';
import type { ProductSettingsRepositoryPort } from '../../domain/ports/product-settings-repository.port';
import type { ProductSaleState } from '../../domain/sold-out';
import { CatalogOrderability } from '../../infrastructure/catalog-orderability';
import type { CatalogStoreContexts } from '../../infrastructure/store-context';
import type { VendureProductFactsQuery } from '../../infrastructure/vendure-product-facts.query';
import { scopeA } from '../support/builders';

const CTX = {} as RequestContext;
const VARIANTS = [
  { variantId: '71', productId: '7' },
  { variantId: '72', productId: '7' },
  { variantId: '81', productId: '8' },
];
const STATES: ReadonlyMap<string, ProductSaleState> = new Map([
  [
    '7',
    {
      countedFromStock: true,
      soldOut: false,
      unitsLeft: new Map([
        ['71', 0],
        ['72', 3],
      ]),
    },
  ],
  ['8', { countedFromStock: false, soldOut: true, unitsLeft: new Map<string, number>() }],
]);

function orderabilityWith(openProductIds: readonly string[], reads: (readonly string[])[] = []): CatalogOrderability {
  const query = {
    stockVariants: (_ctx: unknown, ids: readonly string[]) =>
      Promise.resolve(VARIANTS.filter(({ variantId }) => ids.includes(variantId))),
  } as unknown as VendureProductFactsQuery;
  const settings = {
    findByProducts: (_ctx: unknown, _scope: unknown, ids: readonly string[]) => {
      reads.push(ids);
      return Promise.resolve(
        ids.map((productId) => ({ productId, allowOutOfStockOrders: openProductIds.includes(productId) })),
      );
    },
  } as unknown as ProductSettingsRepositoryPort;
  return new CatalogOrderability(
    { assertScope: () => Promise.resolve() } as unknown as CatalogStoreContexts,
    query,
    {
      of: (_ctx, _scope, ids) =>
        Promise.resolve(
          new Map([...STATES].filter(([id]) => ids.includes(toCoreId(id))).map(([id, s]) => [toCoreId(id), s])),
        ),
    },
    settings,
  );
}

const problemsOf = (openProductIds: readonly string[], ...lines: readonly (readonly [string, number])[]) =>
  orderabilityWith(openProductIds).problemsOf(
    CTX,
    scopeA,
    lines.map(([variantId, quantity]) => ({ variantId, quantity })),
  );

describe('CatalogOrderability', () => {
  it('names a counted size that is out and an uncounted product that is switched off', async () => {
    expect(await problemsOf([], ['71', 1], ['72', 1], ['81', 1])).toEqual([
      { variantId: '71', reason: 'sold-out' },
      { variantId: '81', reason: 'sold-out' },
    ]);
  });

  it('counts the units of one variant over all its lines', async () => {
    expect(await problemsOf([], ['72', 2], ['72', 1])).toEqual([]);
    expect(await problemsOf([], ['72', 2], ['72', 2])).toEqual([{ variantId: '72', reason: 'too-few-left' }]);
  });

  it('finds no problem in a product that takes orders when it is out', async () => {
    expect(await problemsOf(['7', '8'], ['71', 5], ['72', 5], ['81', 5])).toEqual([]);
  });

  it('reads the settings of every product in the cart at once', async () => {
    const reads: (readonly string[])[] = [];
    const lines = VARIANTS.map(({ variantId }) => ({ variantId, quantity: 1 }));

    await orderabilityWith([], reads).problemsOf(CTX, scopeA, lines);

    expect(reads).toEqual([['7', '8']]);
  });

  it('leaves out a variant the store does not sell', async () => {
    expect(await problemsOf([], ['999', 1], ['abc', 1])).toEqual([]);
  });
});
