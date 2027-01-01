import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { toCoreId } from '../../domain/core-id';
import type { ProductSettingsRepositoryPort } from '../../domain/ports/product-settings-repository.port';
import type { ProductSaleState } from '../../domain/sold-out';
import { CatalogOrderability } from '../../infrastructure/catalog-orderability';
import type { CatalogStoreContexts } from '../../infrastructure/store-context';
import type { VendureProductFactsQuery } from '../../infrastructure/vendure-product-facts.query';
import { scopeA } from '../support/builders';
import { aSaleState } from '../support/sale-states';

const CTX = {} as RequestContext;
const VARIANTS = [
  { variantId: '71', productId: '7', productType: 'physical' },
  { variantId: '72', productId: '7', productType: 'physical' },
  { variantId: '81', productId: '8', productType: 'physical' },
];
const PACKS = Array.from({ length: 10 }, (_, index) => {
  const productId = String(100 + index);
  return { variantId: `${productId}1`, productId, productType: 'pack' };
});
const [STOPPED_PACK, SHORT_PACK] = ['1001', '1011'];
const packState = (productId: string): ProductSaleState => {
  const variantId = `${productId}1`;
  return aSaleState({
    isPack: true,
    shortPacks: new Set([STOPPED_PACK, SHORT_PACK].filter((id) => id === variantId)),
    stoppedPacks: new Set([STOPPED_PACK].filter((id) => id === variantId)),
  });
};
const STATES: ReadonlyMap<string, ProductSaleState> = new Map([
  [
    '7',
    aSaleState({
      countedFromStock: true,
      unitsLeft: new Map([
        ['71', 0],
        ['72', 3],
      ]),
    }),
  ],
  ['8', aSaleState({ isSwitchedOff: true, soldOut: true })],
  ...PACKS.map(({ productId }) => [productId, packState(productId)] as const),
]);
interface Reads {
  readonly settings: (readonly string[])[];
  readonly states: (readonly string[])[];
}
const noReads = (): Reads => ({ settings: [], states: [] });

function orderabilityWith(openProductIds: readonly string[], reads = noReads()): CatalogOrderability {
  const query = {
    stockVariants: (_ctx: unknown, ids: readonly string[]) =>
      Promise.resolve([...VARIANTS, ...PACKS].filter(({ variantId }) => ids.includes(variantId))),
  } as unknown as VendureProductFactsQuery;
  const settings = {
    findByProducts: (_ctx: unknown, _scope: unknown, ids: readonly string[]) => {
      reads.settings.push(ids);
      return Promise.resolve(
        ids.map((productId) => ({ productId, allowOutOfStockOrders: openProductIds.includes(productId) })),
      );
    },
  } as unknown as ProductSettingsRepositoryPort;
  return new CatalogOrderability(
    { assertScope: () => Promise.resolve() } as unknown as CatalogStoreContexts,
    query,
    {
      of: (_ctx, _scope, ids) => {
        reads.states.push(ids);
        return Promise.resolve(
          new Map([...STATES].filter(([id]) => ids.includes(toCoreId(id))).map(([id, s]) => [toCoreId(id), s])),
        );
      },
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
    const reads = noReads();
    const lines = VARIANTS.map(({ variantId }) => ({ variantId, quantity: 1 }));

    await orderabilityWith([], reads).problemsOf(CTX, scopeA, lines);

    expect(reads.settings).toEqual([['7', '8']]);
  });

  it('names a pack whose products take no orders, whatever is stored for the pack itself', async () => {
    const reason = [{ variantId: STOPPED_PACK, reason: 'sold-out' }];

    expect(await problemsOf([], [STOPPED_PACK, 1])).toEqual(reason);
    expect(await problemsOf(['100'], [STOPPED_PACK, 1])).toEqual(reason);
  });

  it('takes a short pack whose products keep selling', async () => {
    expect(await problemsOf([], [SHORT_PACK, 3])).toEqual([]);
  });

  it('reads the settings and the states once for ten packs and what is in them', async () => {
    const reads = noReads();
    const lines = [...PACKS, ...VARIANTS].map(({ variantId }) => ({ variantId, quantity: 1 }));

    await orderabilityWith(['8'], reads).problemsOf(CTX, scopeA, lines);

    expect(reads.settings).toEqual([['7', '8']]);
    expect(reads.states.map((ids) => [...ids].sort())).toEqual([
      [...PACKS.map(({ productId }) => productId), '7'].sort(),
    ]);
  });

  it('leaves out a variant the store does not sell', async () => {
    expect(await problemsOf([], ['999', 1], ['abc', 1])).toEqual([]);
  });
});
