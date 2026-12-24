import { UNKNOWN_PROVIDER_LABEL } from './constants';

/** What the gateway decided about one request; the controller maps it to a status (D109). */
export type GatewayOutcome =
  'accepted' | 'duplicate' | 'disabled' | 'unknown-provider' | 'unknown-account' | 'bad-signature' | 'no-secret';

/** How a `GET` subscription check ended (D5413): the token was echoed, or the answer was the one 404. */
export type SubscriptionResult = 'subscription-echoed' | 'subscription-refused';

/** What a request counts as: the gateway's answer, or `error` when the gateway threw (a 500). */
export type ReceiveResult = GatewayOutcome | SubscriptionResult | 'error';

const UNVOUCHED: ReadonlySet<ReceiveResult> = new Set([
  'unknown-provider',
  'disabled',
  'subscription-refused',
  'error',
]);

/**
 * The `provider` label of a request's count: the path segment only when a registered handler took the request (an
 * answer past the provider lookup), else `unknown`, so a caller cannot mint label values on a public route.
 */
export const providerLabelOf = (provider: string, outcome: ReceiveResult): string =>
  UNVOUCHED.has(outcome) ? UNKNOWN_PROVIDER_LABEL : provider;
