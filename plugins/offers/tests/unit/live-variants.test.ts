import type { Product, ProductService, ProductVariant, ProductVariantService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { VendureLiveVariants } from '../../infrastructure/live-variants';

const ctx = asOperationContext({});
const DRAFT_PRODUCT = 2;
const DELETED_PRODUCT = 3;

const aVariant = (id: number, over: object = {}) =>
  ({ id, productId: 1, enabled: true, deletedAt: null, customFields: {}, ...over }) as unknown as ProductVariant;

const STORED = [
  aVariant(31),
  aVariant(32, { customFields: { isHidden: true } }),
  aVariant(33, { enabled: false }),
  aVariant(34, { deletedAt: new Date() }),
  aVariant(35, { productId: DRAFT_PRODUCT }),
  aVariant(36, { productId: DELETED_PRODUCT }),
];

function setUp() {
  const reads: (readonly string[])[] = [];
  const variants = {
    findByIds: (_ctx: unknown, ids: readonly string[]) => {
      reads.push(ids);
      return Promise.resolve(STORED.filter((variant) => ids.includes(String(variant.id))));
    },
  } as unknown as ProductVariantService;
  const products = {
    findByIds: (_ctx: unknown, ids: readonly string[]) =>
      Promise.resolve(
        ids
          .filter((id) => Number(id) !== DELETED_PRODUCT)
          .map((id) => ({ id, enabled: Number(id) !== DRAFT_PRODUCT }) as unknown as Product),
      ),
  } as unknown as ProductService;
  return { live: new VendureLiveVariants(variants, products), reads };
}

describe('VendureLiveVariants', () => {
  it('finds a variant the store sells and a hidden one, in one read', async () => {
    const { live, reads } = setUp();

    expect(await live.liveIdsAmong(ctx, ['31', '32', '31'])).toEqual(new Set(['31', '32']));
    expect(reads).toEqual([['31', '32']]);
  });

  it.each([
    ['disabled', '33'],
    ['deleted', '34'],
    ['of a draft product', '35'],
    ["not on the store's channel", '99'],
  ])('leaves out a variant that is %s', async (_name, variantId) => {
    const { live } = setUp();

    expect(await live.liveIdsAmong(ctx, [variantId])).toEqual(new Set());
  });

  it('tells a product taken off sale from one that is gone', async () => {
    const { live } = setUp();

    const existing = await live.existingIdsAmong(ctx, ['31', '32', '33', '34', '35', '36', '99']);

    expect(existing).toEqual(new Set(['31', '32', '33', '35']));
  });

  it('reads nothing for no variant', async () => {
    const { live, reads } = setUp();

    await live.liveIdsAmong(ctx, []);

    expect(reads).toEqual([]);
  });
});
