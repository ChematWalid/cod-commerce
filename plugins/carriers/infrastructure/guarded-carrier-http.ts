import { CarrierUnavailableError } from '@cod/shared';
import type { CarrierHttpOf } from '../application/answer-within';

/** The HTTP client adapters reach carriers through (D5122). Until the guarded one lands, it sends nothing. */
export const guardedCarrierHttp: CarrierHttpOf = () => ({
  request: () => Promise.reject(new CarrierUnavailableError()),
});
