import { describe, expect, it } from 'vitest';
import type { PackedProduct } from '../../application/catalog-read.service';
import { PackChoicesService } from '../../application/pack-choices.service';
import { toCoreId } from '../../domain/core-id';
import { ProductNotFoundError } from '../../domain/errors';
import type { PackPosition } from '../../domain/pack-positions';
import { asOperationContext } from '../../domain/ports/operation-context';
import { scopeA } from '../support/builders';

const CTX = asOperationContext({});
const PACK = '90';
const choice = (variantId: string) => ({ variantId, unitsNeeded: 1, listPrice: 2000 });
const variant = (id: string, optionValues: readonly string[], soldOut = false) => ({
  id: toCoreId(id),
  optionValues,
  soldOut,
  orderable: !soldOut,
  featuredAssetPreview: null,
});
const SHIRT: PackedProduct = {
  id: toCoreId('5'),
  title: 'Shirt',
  variants: [variant('31', ['Red', 'S']), variant('32', ['Blue', 'S'], true), variant('33', ['Green', 'S'])],
};

const position = (over: Partial<PackPosition> = {}): PackPosition => ({
  position: 0,
  productId: '5',
  quantity: 2,
  isOpen: true,
  choices: [choice('31'), choice('32')],
  ...over,
});

const serviceOver = (positions: readonly PackPosition[], products: readonly PackedProduct[] = [SHIRT]) =>
  new PackChoicesService({
    options: { of: () => Promise.resolve(new Map([[PACK, positions]])) },
    products: { packedProducts: () => Promise.resolve(products) },
  });

describe('what staff may put in a pack', () => {
  it('names each allowed choice and says what is sold out, never what a product costs', async () => {
    const pack = await serviceOver([position()]).ofVariant(CTX, scopeA, PACK);

    expect(pack.positions).toEqual([
      {
        position: 0,
        productName: 'Shirt',
        quantity: 2,
        choices: [
          { variantId: '31', label: 'Red · S', imagePath: null, soldOut: false, orderable: true },
          { variantId: '32', label: 'Blue · S', imagePath: null, soldOut: true, orderable: false },
        ],
      },
    ]);
    expect(JSON.stringify(pack)).not.toMatch(/price/i);
  });

  it('answers not found for a variant that is no pack of the store', async () => {
    await expect(serviceOver([]).ofVariant(CTX, scopeA, '31')).rejects.toBeInstanceOf(ProductNotFoundError);
  });

  it('answers a pack that cannot be packed now without positions', async () => {
    const unpackable = await serviceOver([]).ofVariant(CTX, scopeA, PACK);
    const productGone = await serviceOver([position()], []).ofVariant(CTX, scopeA, PACK);

    expect([unpackable, productGone]).toEqual([{ positions: [] }, { positions: [] }]);
  });
});
