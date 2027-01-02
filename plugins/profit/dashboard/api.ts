import { createApiRequest } from '@cod/plugin-merchant-shell/shell-api';
import { ProfitApiError } from './model/errors';

export const profitRequest = createApiRequest((status, code) => new ProfitApiError(status, code));
