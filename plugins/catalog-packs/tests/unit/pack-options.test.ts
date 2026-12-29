import { describe, expect, it } from 'vitest';
import type { PackDefinition } from '../../domain/pack';
import { computePack } from '../../domain/pack-computation';
import { isWritten, packWriteOf } from '../../domain/pack-write';
import { aDefinition, aPackRecord, aProduct, aSizedProduct } from '../support/builders';

const SHIRT = aSizedProduct('11', 'Size', ['S', 'M']);
const TROUSERS = aSizedProduct('12', 'size', ['m', 's']);
const SIZED: PackDefinition = aDefinition({ packVariantMode: 'shared_option', packSharedOption: 'Size' });

describe('the options a pack allows, by id (D6711)', () => {
  it('names the variant of a pinned component', () => {
    // Arrange
    const definition = aDefinition({
      components: [
        { productId: '11', variantId: '1102', quantity: 2 },
        { productId: '12', variantId: null, quantity: 1 },
      ],
    });

    // Act
    const { options } = computePack(definition, [SHIRT, TROUSERS]);

    // Assert
    expect(options).toEqual([
      {
        packValue: null,
        positions: [
          { productId: '11', variantId: '1102', quantity: 2 },
          { productId: '12', variantId: null, quantity: 1 },
        ],
      },
    ]);
  });

  it('names the variant carrying the value at every position of a shared-option pack', () => {
    // Act
    const { options } = computePack(SIZED, [SHIRT, TROUSERS]);

    // Assert
    expect(options).toEqual([
      {
        packValue: 'S',
        positions: [
          { productId: '11', variantId: '1101', quantity: 1 },
          { productId: '12', variantId: '1202', quantity: 1 },
        ],
      },
      {
        packValue: 'M',
        positions: [
          { productId: '11', variantId: '1102', quantity: 1 },
          { productId: '12', variantId: '1201', quantity: 1 },
        ],
      },
    ]);
  });
});

describe('isWritten and the options', () => {
  const definition = aDefinition({ packVariantMode: 'shared_option', packSharedOption: 'Size' });
  const computed = computePack(definition, [SHIRT, TROUSERS]);
  const pack = { ...aPackRecord('20'), ...definition };
  const product = { ...aSizedProduct('20', 'Size', ['S', 'M'], computed.price), type: 'pack' as const, weight: 0 };
  const held = [
    { packVariantId: '2002', positions: computed.options[1]?.positions ?? [] },
    { packVariantId: '2001', positions: computed.options[0]?.positions ?? [] },
  ];

  it('is written when each pack variant holds the options of its own value, in any order', () => {
    expect(isWritten({ product, options: held }, packWriteOf(pack, computed))).toBe(true);
  });

  it('is not written when two pack variants hold the options of each other', () => {
    // Arrange
    const swapped = [
      { packVariantId: '2001', positions: held[0]?.positions ?? [] },
      { packVariantId: '2002', positions: held[1]?.positions ?? [] },
    ];

    // Act
    const written = isWritten({ product, options: swapped }, packWriteOf(pack, computed));

    // Assert
    expect(written).toBe(false);
  });

  it('is not written while the product holds no options', () => {
    expect(isWritten({ product, options: [] }, packWriteOf(pack, computed))).toBe(false);
  });

  it('writes no options for a stale pack', () => {
    // Arrange
    const single = aDefinition();
    const priced = computePack(single, [aProduct({ id: '11' }), aProduct({ id: '12' })]);

    // Act
    const write = packWriteOf({ ...aPackRecord('20'), status: 'stale' }, priced);

    // Assert
    expect(write.options).toEqual([]);
  });
});
