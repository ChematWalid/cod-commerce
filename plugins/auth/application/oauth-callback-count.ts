import { DomainError } from '@cod/shared';
import { OAuthCodeRefusedError } from '../domain/errors';
import type { OAuthProviderName } from '../domain/oauth';
import type { AuthSignalsPort } from '../domain/ports/auth-signals.port';

/** Marks the one step of a callback that the provider answers. */
export type AtProvider = <T>(call: () => Promise<T>) => Promise<T>;

/**
 * Runs a callback inside its span and counts it once. Only a failed `atProvider` step is the provider's, so junk
 * callbacks cannot blame it.
 */
export function countedCallback<R>(
  signals: Pick<AuthSignalsPort, 'oauth' | 'traced'>,
  provider: OAuthProviderName,
  run: (atProvider: AtProvider) => Promise<R>,
): Promise<R> {
  let providerFailed = false;
  const atProvider: AtProvider = async (call) => {
    try {
      return await call();
    } catch (error: unknown) {
      providerFailed = !(error instanceof OAuthCodeRefusedError);
      throw error;
    }
  };
  return signals.traced('auth.oauth.callback', async () => {
    try {
      const result = await run(atProvider);
      signals.oauth(provider, 'ok');
      return result;
    } catch (error: unknown) {
      const local = error instanceof DomainError ? 'refused' : 'error';
      signals.oauth(provider, providerFailed ? 'provider_failed' : local);
      throw error;
    }
  });
}
