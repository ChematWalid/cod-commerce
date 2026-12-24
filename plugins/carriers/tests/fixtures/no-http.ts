import type { CarrierHttpOf } from '../../application/answer-within';

/** The HTTP client of a test whose adapter reaches no carrier. */
export const NO_HTTP: CarrierHttpOf = () => ({
  request: () => Promise.reject(new Error('this test reaches no carrier')),
});
