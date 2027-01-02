import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { type ApiRequestOptions, type ApiTransport, sendApiRequest } from '../model/api-request';
import { readRequestToken } from './store-query';

/** A page's REST request; every write gives up after 30 s with a `TimeoutError`. */
export function createApiRequest(toError: ApiTransport['toError']) {
  return <T>(path: string, options?: ApiRequestOptions): Promise<T> =>
    sendApiRequest<T>({ baseUrl: getApiBaseUrl(), token: readRequestToken(), toError }, path, options);
}
