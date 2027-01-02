import { createApiRequest } from '@cod/plugin-merchant-shell/shell-api';
import { TrackingApiError } from './model/errors';
import { contradictionOf } from './model/end-correction';

export const trackingRequest = createApiRequest(
  (status, code, body) => new TrackingApiError(status, code, contradictionOf(code, body)),
);
