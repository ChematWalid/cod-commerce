import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { RegisteredFoundExchanges } from '../../infrastructure/vendure/found-exchange.registry';

const SCOPE = { businessId: toBusinessId('9') };
const FOUND = { storeId: '2', sentForId: '6', exchangeId: '8' };

describe('who links the order of a found exchange', () => {
  it('hears of it with the same ids', async () => {
    const registry = new RegisteredFoundExchanges();
    const follow = vi.fn(() => Promise.resolve());
    registry.register({ follow });

    await registry.follow(SCOPE, FOUND);

    expect(follow).toHaveBeenCalledExactlyOnceWith(SCOPE, FOUND);
  });

  it('must be there: without it the order is not made', async () => {
    await expect(new RegisteredFoundExchanges().follow(SCOPE, FOUND)).rejects.toThrow('Nothing links');
  });

  it('is only one', () => {
    const registry = new RegisteredFoundExchanges();
    const exchanges = { follow: () => Promise.resolve() };
    registry.register(exchanges);

    expect(() => {
      registry.register(exchanges);
    }).toThrow('already registered');
  });
});
