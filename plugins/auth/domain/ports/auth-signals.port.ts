import type { AuthEmailKind } from '../email';
import type { OAuthProviderName } from '../oauth';

export const LOGIN_RESULTS = ['ok', 'bad_credentials', 'locked', 'rate_limited'] as const;
export const REGISTRATION_RESULTS = ['ok', 'challenge_failed', 'email_taken', 'invalid', 'error'] as const;
export const OAUTH_RESULTS = ['ok', 'refused', 'provider_failed', 'error'] as const;
export const DELIVERY_RESULTS = ['ok', 'failed'] as const;

export type LoginResult = (typeof LOGIN_RESULTS)[number];
export type RegistrationResult = (typeof REGISTRATION_RESULTS)[number];
export type OAuthResult = (typeof OAUTH_RESULTS)[number];
export type DeliveryResult = (typeof DELIVERY_RESULTS)[number];
/** `unreadable` and `invalid` are queued requests that never named a usable kind. */
export type DeliveryKind = AuthEmailKind | 'unreadable' | 'invalid' | 'password-reset-request';
export type AuthSpanName = 'auth.oauth.callback' | 'auth.email.send';

/** What the account flows report (ADR 0015). No method takes an address, an id or a token. */
export interface AuthSignalsPort {
  login(result: LoginResult): void;
  registration(result: RegistrationResult): void;
  oauth(provider: OAuthProviderName, result: OAuthResult): void;
  emailDelivery(kind: DeliveryKind, result: DeliveryResult): void;
  /** Runs a call to another system inside a span. */
  traced<T>(name: AuthSpanName, run: () => Promise<T>): Promise<T>;
}
