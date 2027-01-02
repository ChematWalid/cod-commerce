import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cacheTag = vi.fn<(...tags: string[]) => void>();
const cacheLife = vi.fn<(profile: unknown) => void>();
vi.mock('next/cache', () => ({ cacheTag, cacheLife }));

const { loadStoreProvinces } = await import('../../src/store-api/provinces-cache');

const PATH = '/store/provinces?storeId=1001';

describe('per-store provinces cache', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const requestHeaders = (): Headers => new Headers(fetchMock.mock.calls[0]?.[1]?.headers);

  beforeEach(() => {
    fetchMock.mockReset();
    cacheTag.mockReset();
    cacheLife.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('INTERNAL_API_URL', 'http://api.test:3000');
    vi.stubEnv('INTERNAL_HMAC_KEYS', 'k1:change-me-internal-hmac-000000000000000000000');
    vi.stubEnv('INTERNAL_HMAC_ACTIVE_KID', 'k1');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('reads the list signed as the store, tagged with the store and where it delivers, and kept for 60 seconds', async () => {
    // Arrange
    fetchMock.mockResolvedValue(Response.json([{ code: '16' }]));
    // Act
    const answer = await loadStoreProvinces('1001', PATH);
    // Assert
    expect(answer).toEqual({ status: 200, body: '[{"code":"16"}]' });
    expect((fetchMock.mock.calls[0]?.[0] as URL).href).toBe(`http://api.test:3000${PATH}`);
    expect(requestHeaders().get('x-store-id')).toBe('1001');
    expect(cacheTag).toHaveBeenCalledWith('store:1001', 'delivery:1001');
    expect(cacheLife).toHaveBeenCalledWith({ revalidate: 60, expire: 60 });
  });

  it('keeps a 404 as an empty answer', async () => {
    fetchMock.mockResolvedValue(new Response('{"code":"geo.store-not-found"}', { status: 404 }));
    await expect(loadStoreProvinces('1001', PATH)).resolves.toEqual({ status: 404, body: '' });
  });

  it('throws on any other failure, so a failed read is never cached', async () => {
    fetchMock.mockResolvedValue(new Response('boom', { status: 500 }));
    await expect(loadStoreProvinces('1001', PATH)).rejects.toThrow('500');
  });

  // vitest runs without the Next compiler, so the directive is checked in the source: it is what makes a flood of
  // reads hit the shared cache instead of the signed, unlimited api route (D3314).
  it("is a 'use cache' function", () => {
    const source = readFileSync(resolve(__dirname, '../../src/store-api/provinces-cache.ts'), 'utf8');
    expect(source).toMatch(/export async function loadStoreProvinces\([^)]*\)[^{]*\{\s*'use cache';/);
  });
});
