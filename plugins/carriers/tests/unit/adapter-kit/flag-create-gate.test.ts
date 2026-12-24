import { FLAG_KEYS } from '@cod/shared';
import { Logger } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { FlagCreateGate } from '../../../infrastructure/adapter-kit/flag-create-gate';

describe('FlagCreateGate', () => {
  const row = { businessId: '5' } as never;

  it("asks the flag for the store's business", async () => {
    // Arrange
    const isEnabledFor = vi.fn(() => Promise.resolve(true));

    // Act
    const isOpen = await new FlagCreateGate({ isEnabledFor }, { findById: () => Promise.resolve(row) }).isOpen('3');

    // Assert
    expect(isOpen).toBe(true);
    expect(isEnabledFor).toHaveBeenCalledWith({ businessId: '5' }, FLAG_KEYS.experimentalCarriers);
  });

  it('is closed for a store that is not served and for a flag that cannot be read', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockReturnValue();
    const on = { isEnabledFor: () => Promise.resolve(true) };
    const broken = { isEnabledFor: () => Promise.reject(new TypeError('secret-text')) };

    // Act
    const closed = [
      await new FlagCreateGate(on, { findById: () => Promise.resolve(null) }).isOpen('3'),
      await new FlagCreateGate(broken, { findById: () => Promise.resolve(row) }).isOpen('3'),
    ];

    // Assert
    expect(closed).toEqual([false, false]);
    expect(warn.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toEqual([
      { event: 'carriers.adapter.flag_unreadable', errorClass: 'TypeError' },
    ]);
    warn.mockRestore();
  });
});
