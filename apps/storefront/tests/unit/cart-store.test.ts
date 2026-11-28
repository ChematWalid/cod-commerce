import { describe, expect, it } from 'vitest';
import {
  addToCart,
  CART_STORAGE_KEY,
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
    updateQuantity(storage, '6001', 5);
    const afterEdit = readCart(storage);
    updateQuantity(storage, '6001', 500);
    // Assert
    expect(afterEdit).toEqual([{ variantId: '6001', quantity: 5, display: DISPLAY }]);
    expect(readCart(storage)[0]?.quantity).toBe(99);
  });

  it('leaves the cart as is when the edited variant is not in it', () => {
    // Arrange
    const storage = memoryStorage();
    addToCart(storage, { variantId: '6001', quantity: 1 });
    // Act
    const lines = updateQuantity(storage, '6002', 3);
    // Assert
    expect(lines).toEqual([{ variantId: '6001', quantity: 1 }]);
  });

  it('persists a removal', () => {
    // Arrange
    const storage = memoryStorage();
    addToCart(storage, { variantId: '6001', quantity: 1, display: DISPLAY });
    addToCart(storage, { variantId: '6002', quantity: 1 });
    // Act
    removeFromCart(storage, '6001');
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
