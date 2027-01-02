import type { AccountIdentityPort, EmailClaimPort } from '../domain/ports/account-identity.port';
import type { AuthSignalsPort } from '../domain/ports/auth-signals.port';
import type { ClockPort } from '../domain/ports/clock.port';
import type { ExternalIdentityPort } from '../domain/ports/external-identity.port';
import type { OAuthProviderPort } from '../domain/ports/oauth-provider.port';
import type { OAuthStateStorePort } from '../domain/ports/oauth-state-store.port';
import type { SecretHasherPort } from '../domain/ports/secret-hasher.port';
import type { SessionTerminatorPort } from '../domain/ports/session-terminator.port';
import type { OAuthProviderName } from '../domain/oauth';
import type { AccountTokenService } from './account-token.service';
import type { ProviderLinkPorts } from './provider-link';

/** The PKCE pair of one flow. */
export interface PkcePair {
  readonly verifier: string;
  readonly challenge: string;
}

/** What {@link OAuthSignInService} works with. */
export interface OAuthSignInPorts extends ProviderLinkPorts {
  readonly providers: Partial<Readonly<Record<OAuthProviderName, OAuthProviderPort>>>;
  readonly state: OAuthStateStorePort;
  readonly signals: Pick<AuthSignalsPort, 'oauth' | 'traced'>;
  readonly identity: Pick<
    AccountIdentityPort,
    'inTransaction' | 'findByEmail' | 'findByUserId' | 'markEmailVerified' | 'setProviderLinkUnproven'
  >;
  readonly external: ExternalIdentityPort;
  readonly claims: EmailClaimPort;
  readonly tokens: Pick<AccountTokenService, 'issue' | 'consumeBound' | 'peekBound' | 'lockAccount' | 'voidOpen'>;
  readonly terminator: Pick<SessionTerminatorPort, 'endOthers' | 'flushCache'>;
  readonly hasher: SecretHasherPort;
  readonly clock: ClockPort;
  readonly newPkce: () => PkcePair;
  /** The absolute address of the API; the provider sends the browser back under it. */
  readonly apiBaseUrl: string;
}
