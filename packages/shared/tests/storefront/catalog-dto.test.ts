import { describe, expect, it } from 'vitest';
import { storefrontIdSchema, storefrontPackSchema, storefrontProductSchema } from '../../src/storefront/catalog-dto';

describe('whether a variant can be ordered', () => {
  const parsed = (variant: object) =>
    storefrontProductSchema.parse({
      ...{ id: '1', slug: 'shirt', name: 'Shirt', description: '', images: [], optionGroups: [] },
      ...{ metaTitle: '', metaDescription: '' },
      variants: [{ id: '4', sku: '', price: 900, oldPrice: null, optionCodes: [], imagePath: null, ...variant }],
    }).variants[0]?.orderable;

  it.each([
    [{ soldOut: true, orderable: true }, true],
    [{ soldOut: false, orderable: false }, false],
  ])('is what the server says: %o', (variant, orderable) => {
    expect(parsed(variant)).toBe(orderable);
  });

  it.each([true, false])('follows sold out = %s when an older server does not say', (soldOut) => {
    expect(parsed({ soldOut })).toBe(!soldOut);
  });
});

describe('the pack of a variant', () => {
  const choice = { variantId: '7', label: 'Red', imagePath: null, soldOut: false, orderable: true };
  const position = { position: 0, productName: 'Cap', quantity: 2, choices: [choice] };

  it('is none when an older server does not say', () => {
    const product = storefrontProductSchema.parse({
      ...{ id: '1', slug: 'shirt', name: 'Shirt', description: '', images: [], optionGroups: [] },
      ...{ metaTitle: '', metaDescription: '' },
      variants: [{ id: '4', sku: '', price: 900, oldPrice: null, optionCodes: [], imagePath: null, soldOut: false }],
    });

    expect(product.variants[0]?.pack).toBeNull();
  });

  it('may hold nothing, for a pack that cannot be packed, but never a position without a choice', () => {
    expect(storefrontPackSchema.safeParse({ positions: [] }).success).toBe(true);
    expect(storefrontPackSchema.safeParse({ positions: [position] }).success).toBe(true);
    expect(storefrontPackSchema.safeParse({ positions: [{ ...position, choices: [] }] }).success).toBe(false);
  });
});

describe('storefrontIdSchema (ADR 0003)', () => {
  it('accepts the largest bigint id and keeps its exact digits', () => {
    // Arrange
    const largest = '9223372036854775807';

    // Act
    const result = storefrontIdSchema.safeParse(largest);

    // Assert
    expect(result.data).toBe(largest);
  });

  it.each([
    ['19 digits past the bigint range', '9223372036854775808'],
    ['a leading zero', '01'],
    ['zero', '0'],
  ])('refuses %s', (_name, value) => {
    expect(storefrontIdSchema.safeParse(value).success).toBe(false);
  });

  it('refuses a number', () => {
    expect(storefrontIdSchema.safeParse(12).success).toBe(false);
  });
});
