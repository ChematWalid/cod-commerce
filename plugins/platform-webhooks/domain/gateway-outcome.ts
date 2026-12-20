import { UNKNOWN_PROVIDER_LABEL } from './constants';

/** What the gateway decided about one request; the controller maps it to a status (D109). */
export type GatewayOutcome =
  'accepted' | 'duplicate' | 'disabled' | 'unknown-provider' | 'unknown-account' | 'bad-signature';

/**
 * The `provider` label of a request's count: the path segment only when a registered handler took the request (an
 * answer past the provider lookup), else `unknown`, so a caller cannot mint label values on a public route.
 */
export const providerLabelOf = (provider: string, outcome: GatewayOutcome): string =>
  outcome === 'unknown-provider' || outcome === 'disabled' ? UNKNOWN_PROVIDER_LABEL : provider;
