import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { handleStoreApiRequest, type StoreApiDeps } from '../../src/store-api/handle-store-api';
import type { NormalizedHost } from '../../src/tenancy/host';
import type { ResolvedStore } from '../../src/tenancy/store-resolver';

const STORE_A: ResolvedStore = {
  storeId: '1001',
  businessId: '1',
  name: 'Store A',
  logo: null,
  defaultLocale: 'ar',
  primaryHost: 'a.localhost' as NormalizedHost,
  status: 'active',
};
const STORE_B_ID = '2002';
/** The store's wilaya list as the api answers it; only the codes matter to the relay. */
const PROVINCE_LIST = JSON.stringify([{ id: '16', code: '16', name: 'Alger' }]);
const LIST_UPSTREAM = '/store/provinces?storeId=1001';
const DETAIL_UPSTREAM = '/store/provinces/code/16?storeId=1001';

function depsWith(overrides: Partial<StoreApiDeps> = {}) {
  const fetchUpstream = vi.fn<StoreApiDeps['fetchUpstream']>(() => Promise.resolve(Response.json({ items: [] })));
  const resolveStore = vi.fn<StoreApiDeps['resolveStore']>(() => Promise.resolve(STORE_A));
  const loadProvinces = vi.fn<StoreApiDeps['loadProvinces']>(() =>
    Promise.resolve({ status: 200, body: PROVINCE_LIST }),
  );
  const deps: StoreApiDeps = {
    fetchUpstream,
    resolveStore,
    loadProvinces,
    trustEdgeIp: () => false,
    orderSubmitMode: () => 'live',
    mockOrderIntake: vi.fn<StoreApiDeps['mockOrderIntake']>(),
    ...overrides,
  };
  return { deps, fetchUpstream, loadProvinces };
}

/** A same-origin store api GET on host A; `path` is the raw path after `/api/store/`. */
function call(path: string, headers: Record<string, string> = {}): { request: NextRequest; segments: string[] } {
  const request = new NextRequest(`http://a.localhost:3001/api/store/${path}`, {
    headers: { host: 'a.localhost', ...headers },
  });
  // Next hands the route the catch-all segments decoded, as here.
  const segments = request.nextUrl.pathname.slice('/api/store/'.length).split('/').map(decodeURIComponent);
  return { request, segments };
}

describe('same-origin provinces relay', () => {
  it('reads the list through the per-store cache with the host store in the query', async () => {
    // Arrange
    const { deps, fetchUpstream, loadProvinces } = depsWith();
    const { request, segments } = call('provinces');
    // Act
    const response = await handleStoreApiRequest(request, segments, deps);
    // Assert
    expect([response.status, await response.text()]).toEqual([200, PROVINCE_LIST]);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(loadProvinces.mock.calls).toEqual([[STORE_A.storeId, LIST_UPSTREAM]]);
    expect(fetchUpstream).not.toHaveBeenCalled();
  });

  it("reads a wilaya of the store's cached list through the per-store cache", async () => {
    // Arrange
    const detail = JSON.stringify({ id: '16', code: '16', towns: [] });
    const loadProvinces = vi.fn<StoreApiDeps['loadProvinces']>((_storeId, path) =>
      Promise.resolve({ status: 200, body: path === LIST_UPSTREAM ? PROVINCE_LIST : detail }),
    );
    const { deps, fetchUpstream } = depsWith({ loadProvinces });
    const { request, segments } = call('provinces/16');
    // Act
    const response = await handleStoreApiRequest(request, segments, deps);
    // Assert
    expect([response.status, await response.text()]).toEqual([200, detail]);
    expect(loadProvinces.mock.calls).toEqual([
      [STORE_A.storeId, LIST_UPSTREAM],
      [STORE_A.storeId, DETAIL_UPSTREAM],
    ]);
    expect(fetchUpstream).not.toHaveBeenCalled();
  });

  it.each(['17', '99', 'zz'])(
    "answers 404 for code %s outside the store's list without a by-code read",
    async (code) => {
      // Arrange
      const { deps, loadProvinces } = depsWith();
      const { request, segments } = call(`provinces/${code}`);
      // Act
      const response = await handleStoreApiRequest(request, segments, deps);
      // Assert
      expect([response.status, await response.text()]).toEqual([404, '']);
      expect(loadProvinces.mock.calls).toEqual([[STORE_A.storeId, LIST_UPSTREAM]]);
    },
  );

  it('answers 502 without a by-code read when the cached list is not a province list', async () => {
    // Arrange
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const loadProvinces = vi.fn<StoreApiDeps['loadProvinces']>(() =>
      Promise.resolve({ status: 200, body: '{"code":"16"}' }),
    );
    const { deps } = depsWith({ loadProvinces });
    const { request, segments } = call('provinces/16');
    // Act
    const response = await handleStoreApiRequest(request, segments, deps);
    // Assert
    expect([response.status, await response.text()]).toEqual([502, '']);
    expect(loadProvinces).toHaveBeenCalledTimes(1);
  });

  it("refuses another store's id with 400 and no read", async () => {
    // Arrange
    const { deps, loadProvinces } = depsWith();
    const { request, segments } = call(`provinces/16?storeId=${STORE_B_ID}`);
    // Act
    const response = await handleStoreApiRequest(request, segments, deps);
    // Assert
    expect([response.status, await response.text()]).toEqual([400, '']);
    expect(loadProvinces).not.toHaveBeenCalled();
  });

  it('keys two reads with different client noise on the same cache entry', async () => {
    // Arrange
    const { deps, loadProvinces } = depsWith({ trustEdgeIp: () => true });
    const first = call('provinces?skip=1&q=x', { 'cf-connecting-ip': '198.51.100.7' });
    const second = call(`provinces?storeId=${STORE_A.storeId}`, { 'cf-connecting-ip': '203.0.113.9' });
    // Act
    await handleStoreApiRequest(first.request, first.segments, deps);
    await handleStoreApiRequest(second.request, second.segments, deps);
    // Assert
    expect(loadProvinces.mock.calls).toEqual([
      [STORE_A.storeId, LIST_UPSTREAM],
      [STORE_A.storeId, LIST_UPSTREAM],
    ]);
  });

  it.each(['provinces/123456789', 'provinces/16/x', 'provinces/a.b'])('answers 404 for %s', async (path) => {
    const { deps, loadProvinces } = depsWith();
    const { request, segments } = call(path);
    const response = await handleStoreApiRequest(request, segments, deps);
    expect(response.status).toBe(404);
    expect(loadProvinces).not.toHaveBeenCalled();
  });

  it('passes a 404 through empty and answers 502 when the read fails', async () => {
    // Arrange
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const missing = depsWith({ loadProvinces: () => Promise.resolve({ status: 404, body: '' }) });
    const failing = depsWith({ loadProvinces: () => Promise.reject(new Error('upstream 500')) });
    const first = call('provinces/16');
    const second = call('provinces');
    // Act
    const notFound = await handleStoreApiRequest(first.request, first.segments, missing.deps);
    const broken = await handleStoreApiRequest(second.request, second.segments, failing.deps);
    // Assert
    expect([notFound.status, await notFound.text()]).toEqual([404, '']);
    expect([broken.status, await broken.text()]).toEqual([502, '']);
  });
});
