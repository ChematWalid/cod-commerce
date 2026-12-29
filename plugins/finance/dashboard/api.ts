import {
  createApiRequest,
  readRequestToken,
  sendForStore,
  type StoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import { FinanceApiError } from './model/errors';

export const financeRequest = createApiRequest((status, code, body) => new FinanceApiError(status, code, body));

export interface Write {
  readonly path: string;
  readonly method?: 'POST' | 'PATCH' | 'PUT';
  readonly body: object;
}

export const sendWrite = <T>(scope: StoreScope | null, { path, method = 'POST', body }: Write): Promise<T> =>
  sendForStore(scope?.channelToken ?? null, readRequestToken, () => financeRequest<T>(path, { method, body }));
