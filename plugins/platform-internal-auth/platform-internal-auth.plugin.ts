import type { InternalSigningKey } from '@cod/shared/internal-auth';
import { Logger, PluginCommonModule, type RuntimeVendureConfig, VendurePlugin } from '@vendure/core';
import { internalOnlyMiddleware } from './api/internal-only.middleware';
import { INTERNAL_BODY_LIMIT_BYTES, INTERNAL_GUARD_LOG_CONTEXT } from './domain/constants';
import { internalOnlyPrefixes } from './domain/internal-prefixes';

/** How the server configures {@link PlatformInternalAuthPlugin}. */
export interface PlatformInternalAuthOptions {
  readonly internalKeys: readonly InternalSigningKey[];
}

export function guardInternalPrefixes(config: RuntimeVendureConfig): RuntimeVendureConfig {
  const { options } = PlatformInternalAuthPlugin;
  if (options === undefined || options.internalKeys.length === 0) {
    throw new Error(
      'PlatformInternalAuthPlugin needs at least one internal key: use PlatformInternalAuthPlugin.init(...)',
    );
  }
  const handler = internalOnlyMiddleware({
    keys: options.internalKeys,
    maxBodyBytes: INTERNAL_BODY_LIMIT_BYTES,
    log: (message) => {
      Logger.warn(message, INTERNAL_GUARD_LOG_CONTEXT);
    },
  });
  for (const route of internalOnlyPrefixes(config.apiOptions.shopApiPath)) {
    config.apiOptions.middleware.push({ route, handler, beforeListen: true });
  }
  return config;
}

/** Lets only calls with a valid internal signature reach the Shop API, `/store` and `/_internal`, on every host (D112). */
@VendurePlugin({
  imports: [PluginCommonModule],
  configuration: guardInternalPrefixes,
  compatibility: '^3.8.0',
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- Vendure plugins are classes configured through a static init()
export class PlatformInternalAuthPlugin {
  static options: PlatformInternalAuthOptions | undefined;

  static init(options: PlatformInternalAuthOptions): typeof PlatformInternalAuthPlugin {
    PlatformInternalAuthPlugin.options = options;
    return PlatformInternalAuthPlugin;
  }
}
