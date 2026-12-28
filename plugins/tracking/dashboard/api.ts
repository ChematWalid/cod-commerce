import { createApiRequest } from '@cod/plugin-merchant-shell/shell-api';
import { TrackingApiError } from './model/errors';

export const trackingRequest = createApiRequest((status, code) => new TrackingApiError(status, code));
