import { createApiRequest } from '@cod/plugin-merchant-shell/shell-api';
import { TrackingApiError } from './model/errors';

/** This page's REST request (see the shell's `createApiRequest`): a refusal throws `TrackingApiError`. */
export const trackingRequest = createApiRequest((status, code) => new TrackingApiError(status, code));
