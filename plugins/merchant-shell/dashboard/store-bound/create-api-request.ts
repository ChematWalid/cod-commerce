import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { type ApiRequestOptions, type ApiTransport, sendApiRequest } from '../model/api-request';
import { readRequestToken } from './store-query';

/** A page's request function, bound to the dashboard's API address and the active store (see `sendApiRequest`). */
export function createApiRequest(toError: ApiTransport['toError'], writeTimeoutMs?: number) {
  return <T>(path: string, options?: ApiRequestOptions): Promise<T> =>
    sendApiRequest<T>({ baseUrl: getApiBaseUrl(), token: readRequestToken(), toError, writeTimeoutMs }, path, options);
}
