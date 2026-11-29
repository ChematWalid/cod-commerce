import { runsWithUntrustedEdgeOverride } from '../config/delivery-env';
import { loadStorefrontEnv, StorefrontEnvError } from '../config/storefront-env';

/** The exit code of a storefront that cannot start with its configuration. */
export const CONFIG_ERROR_EXIT_CODE = 1;

/** The structured log event written just before that exit. */
export const CONFIG_INVALID_EVENT = 'storefront.config_invalid';

/** The structured warning of a deployed storefront running with the edge untrusted (DNS-only fallback, #323). */
export const UNTRUSTED_EDGE_EVENT = 'storefront.untrusted_edge';

/**
 * Exits the process when the environment is invalid: a missing `REDIS_URL` or `NEXT_DEPLOYMENT_ID` outside
 * development, or a missing or malformed `INTERNAL_API_URL`. Without it a production server stays up, reports
 * ready and answers 500 to every page; exiting lets the orchestrator (compose `restart: unless-stopped`)
 * surface and retry it. A deployed environment that boots with the edge untrusted under
 * `STOREFRONT_ALLOW_UNTRUSTED_EDGE_IP` logs one warning: every buyer of a store then shares one quote bucket.
 *
 * @throws whatever {@link loadStorefrontEnv} throws other than a {@link StorefrontEnvError}
 */
export function failFastOnInvalidEnv(env: NodeJS.Dict<string>): void {
  try {
    loadStorefrontEnv(env);
  } catch (error) {
    if (!(error instanceof StorefrontEnvError)) throw error;
    console.error(JSON.stringify({ level: 'fatal', event: CONFIG_INVALID_EVENT, issues: error.issues }));
    process.exit(CONFIG_ERROR_EXIT_CODE);
  }
  if (runsWithUntrustedEdgeOverride(env)) {
    const reason = 'STOREFRONT_ALLOW_UNTRUSTED_EDGE_IP lets a deployed APP_ENV run with STOREFRONT_TRUST_EDGE_IP off';
    console.warn(JSON.stringify({ level: 'warn', event: UNTRUSTED_EDGE_EVENT, reason }));
  }
}
