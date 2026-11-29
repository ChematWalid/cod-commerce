import { describe, expect, it } from 'vitest';
import { DISPLAY_NAME_MAX } from '../../src/cart/constants';
import { lineDisplaysOf, parseLineDisplay } from '../../src/cart/line-display';
import { productFixture } from '../support/storefront-fixtures';

const VALID = {
  productId: '5002',
  name: 'Wool Scarf',
  variantLabel: 'Red',
  image: 'b/1/s/1001/preview/scarf.jpg',
};

describe('line display snapshot', () => {
  it('keeps a well-formed snapshot with a storage-path image', () => {
    // Act
    const display = parseLineDisplay(VALID);
    // Assert
    expect(display).toEqual(VALID);
  });

  it('keeps a snapshot without an image', () => {
    // Arrange
    const withoutImage = { productId: VALID.productId, name: VALID.name, variantLabel: VALID.variantLabel };
    // Act
    const display = parseLineDisplay(withoutImage);
    // Assert
    expect(display).toEqual(withoutImage);
  });

  it.each([
    ['an absolute URL', 'https://evil/x.png'],
    ['an asset server URL', 'https://api.example/assets/b/1/x.png'],
    ['a script URL', 'javascript:alert(1)'],
    ['a data URL', 'data:image/png;base64,AAAA'],
    ['a protocol-relative URL', '//evil/x.png'],
    ['a path that walks up', 'b/../../etc/passwd'],
    ['an empty path', ''],
  ])('drops a snapshot whose image is %s', (_label, image) => {
    // Act
    const display = parseLineDisplay({ ...VALID, image });
    // Assert
    expect(display).toBeUndefined();
  });

  it('drops a snapshot whose name is longer than the display cap', () => {
    // Act
    const display = parseLineDisplay({ ...VALID, name: 'x'.repeat(5000) });
    // Assert
    expect(display).toBeUndefined();
    expect(parseLineDisplay({ ...VALID, name: 'x'.repeat(DISPLAY_NAME_MAX) })).toBeDefined();
  });

  it.each([
    ['not an object', 'Wool Scarf'],
    ['null', null],
    ['a non-id product', { ...VALID, productId: 'abc' }],
    ['an empty name', { ...VALID, name: '' }],
    ['a non-string variant label', { ...VALID, variantLabel: 3 }],
    ['a too long variant label', { ...VALID, variantLabel: 'x'.repeat(DISPLAY_NAME_MAX + 1) }],
  ])('drops a snapshot that is %s', (_label, value) => {
    expect(parseLineDisplay(value)).toBeUndefined();
  });

  it('keeps only the known fields, never a price', () => {
    // Act
    const display = parseLineDisplay({ ...VALID, price: 1, totalPrice: 1 });
    // Assert
    expect(display).toEqual(VALID);
  });

  it('builds one snapshot per variant from the product, with the variant image or the product image', () => {
    // Act
    const displays = lineDisplaysOf(productFixture());
    // Assert
    expect(displays['6002']?.image).toBe('b/1/s/1001/preview/scarf-blue.jpg');
    expect(displays['6001']?.image).toBe('b/1/s/1001/preview/scarf.jpg');
    expect(displays['6001']?.productId).toBe('5002');
    expect(displays['6001']?.name).toBe(productFixture().name);
    expect(Object.values(displays).every((display) => parseLineDisplay(display) !== undefined)).toBe(true);
  });
});
