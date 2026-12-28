import { createApiRequest } from '@cod/plugin-merchant-shell/shell-api';
import { ReturnsApiError } from './model/errors';

export const returnsRequest = createApiRequest((status, code) => new ReturnsApiError(status, code));
