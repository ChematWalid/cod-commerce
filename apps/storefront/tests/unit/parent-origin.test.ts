import { describe, expect, it, vi } from 'vitest';
import { parentOriginOf } from '../../src/challenge/parent-origin';

/** The stores the fake resolver knows, by normalized host. */
const STORES: Readonly<Record<string, string>> = { 'demo.localhost': '1001', 'shop.example.dz': '2002' };

function resolver() {
  return vi.fn((host: string) => Promise.resolve(STORES[host] ?? null));
}

describe('challenge parent origin', () => {
  it('parent origin must resolve to a store', async () => {
    // Arrange
    const resolve = resolver();
    // Act
    const foreign = await parentOriginOf('https://evil.example', resolve);
    const store = await parentOriginOf('https://shop.example.dz', resolve);
    // Assert
    expect(foreign).toBeNull();
    expect(store).toEqual({ origin: 'https://shop.example.dz', storeId: '2002' });
  });

  it('reads the store host without its port', async () => {
    const resolve = resolver();
    const parent = await parentOriginOf('http://demo.localhost:3001', resolve, { allowHttp: true });
    expect(parent).toEqual({ origin: 'http://demo.localhost:3001', storeId: '1001' });
    expect(resolve).toHaveBeenCalledWith('demo.localhost');
  });

  it('refuses http outside development', async () => {
    const resolve = resolver();
    expect(await parentOriginOf('http://shop.example.dz', resolve)).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });

  it.each([
    null,
    '',
    'shop.example.dz',
    'https://shop.example.dz/',
    'https://shop.example.dz/checkout',
    'https://shop.example.dz?x=1',
    'https://user:pw@shop.example.dz',
    'javascript:alert(1)',
    'data:text/html,x',
    'null',
    'HTTPS://SHOP.EXAMPLE.DZ',
  ])('refuses %j, which is not exactly an origin, without asking the resolver', async (param) => {
    const resolve = resolver();
    expect(await parentOriginOf(param, resolve, { allowHttp: true })).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });
});
