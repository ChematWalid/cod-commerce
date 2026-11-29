import { getRewrittenUrl } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proxy } from '../../proxy';

const CDN_CACHE_HEADER = 'cloudflare-cdn-cache-control';

function storefrontRequest(path: string, host: string): NextRequest {
  return new NextRequest(`http://127.0.0.1:3001${path}`, { headers: { host } });
}

function fakeApi(input: URL): Promise<Response> {
  const host = input.searchParams.get('host') ?? '';
  if (host !== 'demo.localhost') return Promise.resolve(new Response('{}', { status: 404 }));
  return Promise.resolve(
    Response.json({
      storeId: '1001',
      businessId: '1',
      name: 'Demo',
      description: '',
      logoPath: null,
      language: 'ar',
      direction: 'rtl',
      primaryHost: 'demo.localhost',
      showAddressField: true,
      soldOutBehavior: 'keep',
      status: 'active',
    }),
  );
}

async function rewrite(path: string, host: string) {
  const response = await proxy(storefrontRequest(path, host));
  const rewritten = getRewrittenUrl(response);
  return { response, url: rewritten === null ? null : new URL(rewritten) };
}

describe('storefront proxy and the challenge host', () => {
  const api = vi.fn(fakeApi);

  beforeEach(() => {
    vi.stubEnv('INTERNAL_API_URL', 'http://api.test:3000');
    vi.stubEnv('INTERNAL_HMAC_KEYS', 'k1:change-me-internal-hmac-000000000000000000000');
    vi.stubEnv('INTERNAL_HMAC_ACTIVE_KID', 'k1');
    vi.stubEnv('PLATFORM_DOMAIN', 'localhost');
    api.mockClear();
    vi.stubGlobal('fetch', api);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('challenge host bypasses store resolution', async () => {
    // Act
    const { response, url } = await rewrite('/?parent=https%3A%2F%2Fdemo.localhost', 'challenge.localhost:3001');
    // Assert
    expect(url?.pathname).toBe('/challenge');
    expect(url?.searchParams.get('parent')).toBe('https://demo.localhost');
    expect(response.headers.get(CDN_CACHE_HEADER)).toBe('no-store');
    expect(api).not.toHaveBeenCalled();
  });

  it('answers 404 for any other path of the challenge host', async () => {
    const { url } = await rewrite('/product/scarf', 'challenge.localhost');
    expect(url?.pathname).toBe('/_404');
    expect(api).not.toHaveBeenCalled();
  });

  it.each(['/challenge', '/Challenge', '/%63hallenge', '/challenge/x'])(
    'a store host does not serve %s (404)',
    async (path) => {
      const { url } = await rewrite(path, 'demo.localhost:3001');
      expect(url?.pathname).toBe('/_404');
    },
  );

  it('keeps the challenge host of the configured platform domain only', async () => {
    vi.stubEnv('PLATFORM_DOMAIN', 'souk.example.dz');
    const { url } = await rewrite('/', 'challenge.localhost');
    expect(url?.pathname).toBe('/_404');
  });
});
