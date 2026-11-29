import type { NextRequest } from 'next/server';
import { storefrontTrustEdgeIp } from '../../../../src/config/storefront-env';
import { internalFetch } from '../../../../src/lib/internal-api';
import {
  handleStoreApiPost,
  handleStoreApiRequest,
  type StoreApiDeps,
} from '../../../../src/store-api/handle-store-api';
import { loadStoreProvinces } from '../../../../src/store-api/provinces-cache';
import { resolveStoreFromHost } from '../../../../src/tenancy/resolve-store-from-host';
import { storeResolver } from '../../../../src/tenancy/store-resolver-instance';

const deps: StoreApiDeps = {
  resolveStore: (request) => resolveStoreFromHost(request, storeResolver),
  fetchUpstream: (path, init) => internalFetch(path, init),
  loadProvinces: (storeId, path) => loadStoreProvinces(storeId, path),
  trustEdgeIp: storefrontTrustEdgeIp,
};

/**
 * The same-origin store api of the store's client islands (catalog and provinces reads): the store comes from the
 * `Host` header through the proxy's resolver, never from the client (#209).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await params;
  return handleStoreApiRequest(request, path, deps);
}

/**
 * The same-origin quote, order and capture relay: same-origin JSON only, body capped, the store injected from the
 * `Host` header (ADR 0006/0017). Orders go to the api's order intake (D3401, D3425).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await params;
  return handleStoreApiPost(request, path, deps);
}
