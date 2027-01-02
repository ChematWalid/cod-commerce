import { describe, expect, it } from 'vitest';
import { MoneyMapSlot, registerMoneyMap } from '../dashboard/registry/money-map-slot';

const Map = (): null => null;

describe('money map slot', () => {
  it('shows the map a plugin registered, and only one may register', () => {
    const before = MoneyMapSlot({ scope: null });
    registerMoneyMap(Map);
    const after = MoneyMapSlot({ scope: null }) as { type: unknown };

    expect(before).toBeNull();
    expect(after.type).toBe(Map);
    expect(() => {
      registerMoneyMap(Map);
    }).toThrow('already registered');
  });
});
