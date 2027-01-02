import { describe, expect, it, vi } from 'vitest';
import type { PackedProduct } from '../../application/catalog-read.service';
import { PackChoicesService } from '../../application/pack-choices.service';
import { toCoreId } from '../../domain/core-id';
import type { PackPosition } from '../../domain/pack-positions';
import { asOperationContext } from '../../domain/ports/operation-context';
import { scopeA } from '../support/builders';

const CTX = asOperationContext({});
const PACK = '90';
const choice = (variantId: string) => ({ variantId, listPrice: 2000 });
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

const CAP: PackedProduct = { id: toCoreId('6'), title: 'Cap', variants: [variant('61', [])] };

function setUp(options: ReadonlyMap<string, readonly PackPosition[]>, products: readonly PackedProduct[] = [SHIRT]) {
  const ports = {
    options: { of: vi.fn(() => Promise.resolve(options)) },
    products: { packedProducts: vi.fn(() => Promise.resolve(products)) },
  };
  return { ports, service: new PackChoicesService(ports) };
}

const packOf = async (positions: readonly PackPosition[], products?: readonly PackedProduct[]) =>
  (await setUp(new Map([[PACK, positions]]), products).service.ofVariants(CTX, scopeA, [PACK])).get(PACK);

describe('what may be put in a pack', () => {
  it('names each allowed choice and says what is sold out, never what a product costs', async () => {
    const pack = await packOf([position()]);

    expect(pack?.positions).toEqual([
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

  it('leaves out a variant that is no pack of the store', async () => {
    const packs = await setUp(new Map()).service.ofVariants(CTX, scopeA, ['31']);

    expect([...packs]).toEqual([]);
  });

  it('answers a pack that cannot be packed now without positions', async () => {
    const unpackable = await packOf([]);
    const oneProductGone = await packOf([
      position(),
      position({ position: 1, productId: '6', choices: [choice('61')] }),
    ]);

    expect([unpackable, oneProductGone]).toEqual([{ positions: [] }, { positions: [] }]);
  });

  it('reads the options once and the products once for two packs', async () => {
    const caps = position({ productId: '6', quantity: 1, choices: [choice('61')] });
    const options = new Map([
      [PACK, [position()]],
      ['91', [caps]],
    ]);
    const { ports, service } = setUp(options, [SHIRT, CAP]);

    const packs = await service.ofVariants(CTX, scopeA, [PACK, '91']);

    expect([...packs].map(([id, { positions }]) => [id, positions.map(({ productName }) => productName)])).toEqual([
      [PACK, ['Shirt']],
      ['91', ['Cap']],
    ]);
    expect(ports.options.of.mock.calls).toEqual([[CTX, scopeA, [PACK, '91']]]);
    expect(ports.products.packedProducts.mock.calls).toEqual([[CTX, [toCoreId('5'), toCoreId('6')]]]);
  });
});
