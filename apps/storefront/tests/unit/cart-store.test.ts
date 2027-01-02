import { cartLineKeyOf } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  addToCart,
  choosePackAgain,
  CART_STORAGE_KEY,
  type CartLine,
  type CartStorage,
  readCart,
  removeFromCart,
  updateQuantity,
} from '../../src/client/cart-store';

const DISPLAY = { productId: '5002', name: 'Wool Scarf', variantLabel: 'Red', image: 'b/1/s/1001/preview/scarf.jpg' };

function memoryStorage(initial: Record<string, string> = {}): CartStorage {
  const values = new Map(Object.entries(initial));
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

function storedLines(storage: CartStorage): unknown {
  return JSON.parse(storage.getItem(CART_STORAGE_KEY) ?? 'null');
}

describe('cart store with display snapshots', () => {
  it('keeps an added line with its display snapshot on a fresh read', () => {
    // Arrange
    const storage = memoryStorage();
    // Act
    addToCart(storage, { variantId: '6001', quantity: 2, display: DISPLAY });
    const lines = readCart(storage);
    // Assert
    expect(lines).toEqual([{ variantId: '6001', quantity: 2, display: DISPLAY }]);
  });

  it('persists a quantity edit, clamped to 1..99', () => {
    // Arrange
    const storage = memoryStorage();
    addToCart(storage, { variantId: '6001', quantity: 1, display: DISPLAY });
    // Act
    updateQuantity(storage, 'cart:6001', 5);
    const afterEdit = readCart(storage);
    updateQuantity(storage, 'cart:6001', 500);
    // Assert
    expect(afterEdit).toEqual([{ variantId: '6001', quantity: 5, display: DISPLAY }]);
    expect(readCart(storage)[0]?.quantity).toBe(99);
  });

  it('leaves the cart as is when the edited variant is not in it', () => {
    // Arrange
    const storage = memoryStorage();
    addToCart(storage, { variantId: '6001', quantity: 1 });
    // Act
    const lines = updateQuantity(storage, 'cart:6002', 3);
    // Assert
    expect(lines).toEqual([{ variantId: '6001', quantity: 1 }]);
  });

  it('persists a removal', () => {
    // Arrange
    const storage = memoryStorage();
    addToCart(storage, { variantId: '6001', quantity: 1, display: DISPLAY });
    addToCart(storage, { variantId: '6002', quantity: 1 });
    // Act
    removeFromCart(storage, 'cart:6001');
    // Assert
    expect(readCart(storage)).toEqual([{ variantId: '6002', quantity: 1 }]);
  });

  it('reads a line stored before display snapshots existed', () => {
    // Arrange
    const storage = memoryStorage({ [CART_STORAGE_KEY]: JSON.stringify([{ variantId: '6001', quantity: 3 }]) });
    // Act
    const lines = readCart(storage);
    // Assert
    expect(lines).toEqual([{ variantId: '6001', quantity: 3 }]);
  });

  it('keeps the line but drops a forged display snapshot', () => {
    // Arrange
    const forged = { ...DISPLAY, image: 'javascript:alert(1)' };
    const storage = memoryStorage({
      [CART_STORAGE_KEY]: JSON.stringify([{ variantId: '6001', quantity: 1, display: forged }]),
    });
    // Act
    const lines = readCart(storage);
    // Assert
    expect(lines).toEqual([{ variantId: '6001', quantity: 1 }]);
  });

  it('keeps the existing snapshot when the same variant is added again without one', () => {
    // Arrange
    const storage = memoryStorage();
    addToCart(storage, { variantId: '6001', quantity: 1, display: DISPLAY });
    // Act
    addToCart(storage, { variantId: '6001', quantity: 1 });
    // Assert
    expect(storedLines(storage)).toEqual([{ variantId: '6001', quantity: 2, display: DISPLAY }]);
  });
});

describe('packs in the cart', () => {
  const pack = (variantId: string, label: string, quantity = 1): CartLine => ({
    ...{ variantId: '6001', quantity, display: DISPLAY },
    contents: [{ variantId, quantity: 2 }],
    packed: [{ name: 'Cap', variantLabel: label, quantity: 2 }],
  });
  const [red, blue] = [pack('71', 'Red'), pack('72', 'Blue')];
  const chosen = ({ contents = [], packed = [] }: CartLine) => ({ contents, packed });

  it('keeps two colours as two lines across a reload, and counts up a colour added again', () => {
    const storage = memoryStorage();

    addToCart(storage, red);
    addToCart(storage, blue);
    addToCart(storage, red);

    const text = storage.getItem(CART_STORAGE_KEY) ?? '';
    expect(readCart(memoryStorage({ [CART_STORAGE_KEY]: text }))).toEqual([blue, { ...red, quantity: 2 }]);
  });

  it('changes or removes one of the two and leaves the other', () => {
    const storage = memoryStorage();
    addToCart(storage, red);
    addToCart(storage, blue);

    updateQuantity(storage, cartLineKeyOf(red), 4);
    removeFromCart(storage, cartLineKeyOf(blue));

    expect(readCart(storage)).toEqual([{ ...red, quantity: 4 }]);
  });

  it.each([
    ['no contents', {}],
    ['contents that are not contents', { contents: [{ variantId: 'x', quantity: -1 }], packed: red.packed }],
  ])('keeps a pack stored with %s, for the server to ask again', (_name, stored) => {
    const line = { variantId: '6001', quantity: 3, display: DISPLAY };
    const storage = memoryStorage({ [CART_STORAGE_KEY]: JSON.stringify([{ ...line, ...stored }]) });

    expect(readCart(storage)).toEqual([line]);
  });

  it('keeps the contents but drops names that were tampered with', () => {
    const storage = memoryStorage({ [CART_STORAGE_KEY]: JSON.stringify([{ ...red, packed: [{ name: 7 }] }]) });

    expect(readCart(storage)).toEqual([{ ...red, packed: undefined }]);
    expect(readCart(storage)[0]).not.toHaveProperty('packed');
  });

  it('replaces the contents of a line chosen again, in its place and with its quantity', () => {
    const old: CartLine = { variantId: '6001', quantity: 3, display: DISPLAY };
    const other: CartLine = { variantId: '6002', quantity: 1 };
    const storage = memoryStorage({ [CART_STORAGE_KEY]: JSON.stringify([old, other]) });

    choosePackAgain(storage, cartLineKeyOf(old), chosen(red));

    expect(readCart(storage)).toEqual([{ ...red, quantity: 3 }, other]);
  });

  it('joins a line chosen again with the line that already holds that choice', () => {
    const storage = memoryStorage();
    addToCart(storage, { ...red, quantity: 2 });
    addToCart(storage, { ...blue, quantity: 3 });

    choosePackAgain(storage, cartLineKeyOf(blue), chosen(red));

    expect(readCart(storage)).toEqual([{ ...red, quantity: 5 }]);
  });
});
