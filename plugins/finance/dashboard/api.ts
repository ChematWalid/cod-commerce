import {
  createApiRequest,
  readRequestToken,
  sendForStore,
  type StoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import { FinanceApiError } from './model/errors';
import type { Write } from './model/write';

export const financeRequest = createApiRequest((status, code, body) => new FinanceApiError(status, code, body));

export const sendWrite = <T>(scope: StoreScope | null, { path, method = 'POST', body }: Write): Promise<T> =>
  sendForStore(scope?.channelToken ?? null, readRequestToken, () => financeRequest<T>(path, { method, body }));
