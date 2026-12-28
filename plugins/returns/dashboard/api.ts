import { createApiRequest } from '@cod/plugin-merchant-shell/shell-api';
import { ReturnsApiError } from './model/errors';

/** This page's REST request (see the shell's `createApiRequest`): a refusal throws `ReturnsApiError`. */
export const returnsRequest = createApiRequest((status, code) => new ReturnsApiError(status, code));
