import { createApiRequest } from '@cod/plugin-merchant-shell/shell-api';
import { WRITE_TIMEOUT_MS } from './constants';
import { ReturnsApiError } from './model/errors';

/** This page's REST request (see the shell's `createApiRequest`): a refusal throws `ReturnsApiError`. */
export const returnsRequest = createApiRequest((status, code) => new ReturnsApiError(status, code), WRITE_TIMEOUT_MS);
