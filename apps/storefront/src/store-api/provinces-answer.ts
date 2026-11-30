import { STOREFRONT_API_ROUTES } from '@cod/shared';
import type { NextRequest } from 'next/server';
import type { ResolvedStore } from '../tenancy/store-resolver';
import { RELAY_STATUS } from './constants';
import { provinceCodesOf } from './province-codes';
import type { CachedUpstreamAnswer } from './provinces-cache';
import { emptyResponse, jsonResponse } from './relay-policy';
import { STORE_ID_PARAM } from './store-api-query';
import type { ProvincesRoute } from './store-api-route';

/** What the province reads need: the per-store cached read of the api. */
export interface ProvincesDeps {
  loadProvinces(storeId: string, path: string): Promise<CachedUpstreamAnswer>;
}

/**
 * Whether the store's cached province list holds `code`. A by-code read is cached per code, so asking only for listed
 * codes keeps a flood of made-up codes on one cached list read instead of one signed api call each (D3314).
 *
 * @throws ProvinceListShapeError when the cached list is not a province list
 */
async function storeListsProvince(storeId: string, code: string, query: string, deps: ProvincesDeps): Promise<boolean> {
  const list = await deps.loadProvinces(storeId, `${STOREFRONT_API_ROUTES.provinces}?${query}`);
  if (list.status === RELAY_STATUS.notFound) return false;
  return provinceCodesOf(list.body).has(code);
}

/**
 * `provinces*` through the per-store cache; the query is only the host's store, which the api checks (D3305). A code
 * outside the store's list is 404 with no by-code read. An upstream failure is thrown for the caller to answer.
 */
export async function provincesAnswer(
  request: NextRequest,
  route: ProvincesRoute,
  store: ResolvedStore,
  deps: ProvincesDeps,
): Promise<Response> {
  const claimed = request.nextUrl.searchParams.get(STORE_ID_PARAM);
  if (claimed !== null && claimed !== store.storeId) return emptyResponse(RELAY_STATUS.badRequest);
  const query = new URLSearchParams({ [STORE_ID_PARAM]: store.storeId }).toString();
  if (route.code !== null && !(await storeListsProvince(store.storeId, route.code, query, deps))) {
    return emptyResponse(RELAY_STATUS.notFound);
  }
  const answer = await deps.loadProvinces(store.storeId, `${route.path}?${query}`);
  return answer.status === RELAY_STATUS.notFound
    ? emptyResponse(answer.status)
    : jsonResponse(answer.status, answer.body);
}
