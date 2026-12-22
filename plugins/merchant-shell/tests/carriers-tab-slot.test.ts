import { describe, expect, it } from 'vitest';
import { CarriersTabSlot, registerCarriersTab } from '../dashboard/registry/carriers-tab-slot';

const Tab = (): null => null;

describe('carriers tab slot', () => {
  it('shows the tab a plugin registered, and only one may register', () => {
    const props = { scope: null, held: new Set<string>() };

    const before = CarriersTabSlot(props);
    registerCarriersTab(Tab);
    const after = CarriersTabSlot(props) as { type: unknown };

    expect(before).toBeNull();
    expect(after.type).toBe(Tab);
    expect(() => {
      registerCarriersTab(Tab);
    }).toThrow('already registered');
  });
});
