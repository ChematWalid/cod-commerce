import { describe, expect, it, vi } from 'vitest';
import { DEVICE_ID_STORAGE_KEY } from '../../src/checkout/constants';
import { deviceIdOf } from '../../src/checkout/device-id';

const STORED_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const NEW_ID = '1b4e28ba-2fa1-4d3b-a3f5-ef19b5a7633b';

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => items.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      items.set(key, value);
    }),
  };
}

describe('device id', () => {
  it('keeps the id this browser already stored', () => {
    const storage = memoryStorage({ [DEVICE_ID_STORAGE_KEY]: STORED_ID });
    expect(deviceIdOf(storage, () => NEW_ID)).toBe(STORED_ID);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('stores a new id on the first visit', () => {
    const storage = memoryStorage();
    expect(deviceIdOf(storage, () => NEW_ID)).toBe(NEW_ID);
    expect(storage.getItem(DEVICE_ID_STORAGE_KEY)).toBe(NEW_ID);
  });

  it('replaces a stored value that is not a uuid', () => {
    const storage = memoryStorage({ [DEVICE_ID_STORAGE_KEY]: '<script>' });
    expect(deviceIdOf(storage, () => NEW_ID)).toBe(NEW_ID);
    expect(storage.getItem(DEVICE_ID_STORAGE_KEY)).toBe(NEW_ID);
  });

  it('answers a fresh id when the browser has no storage', () => {
    expect(deviceIdOf(null, () => NEW_ID)).toBe(NEW_ID);
  });

  it('answers the same id for the whole page when the browser has no storage', () => {
    // A retry after a lost 201 must replay as the same device, not place a second order (D3409).
    expect(deviceIdOf(null)).toBe(deviceIdOf(null));
  });

  it('answers the new id when the storage refuses the write', () => {
    // Arrange
    const storage = memoryStorage();
    storage.setItem.mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Act + Assert
    expect(deviceIdOf(storage, () => NEW_ID)).toBe(NEW_ID);
  });
});
