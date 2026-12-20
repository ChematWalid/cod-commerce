import { UNKNOWN_PROVIDER_LABEL } from './constants';

/** What the gateway decided about one request; the controller maps it to a status (D109). */
export type GatewayOutcome =
  'accepted' | 'duplicate' | 'disabled' | 'unknown-provider' | 'unknown-account' | 'bad-signature';

/** What a request counts as: the gateway's answer, or `error` when the gateway threw (a 500). */
export type ReceiveResult = GatewayOutcome | 'error';

/**
 * The `provider` label of a request's count: the path segment only when a registered handler took the request (an
 * answer past the provider lookup), else `unknown`, so a caller cannot mint label values on a public route.
 */
export const providerLabelOf = (provider: string, outcome: ReceiveResult): string =>
  outcome === 'unknown-provider' || outcome === 'disabled' || outcome === 'error' ? UNKNOWN_PROVIDER_LABEL : provider;
