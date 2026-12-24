import { Inject } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { TenantSecretProviderRegistry } from '../../application/provider-registry';
import { PlatformSecretsPlugin } from '../../platform-secrets.plugin';

/** The provider the integration tests store secrets for, and the shape of its refs. */
export const TEST_PROVIDER = 'test-provider';
export const TEST_REF_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;

/** A provider whose secrets a feature manages itself (`internal`); the generic Admin API never sees them. */
export const INTERNAL_PROVIDER = 'internal-provider';

/** Registers {@link TEST_PROVIDER} and {@link INTERNAL_PROVIDER} the way a real provider plugin does, in `onModuleInit`. */
@VendurePlugin({ imports: [PluginCommonModule, PlatformSecretsPlugin] })
export class TestProviderPlugin {
  constructor(@Inject(TenantSecretProviderRegistry) private readonly registry: TenantSecretProviderRegistry) {}

  onModuleInit(): void {
    this.registry.register({ provider: TEST_PROVIDER, refPattern: TEST_REF_PATTERN });
    this.registry.register({ provider: INTERNAL_PROVIDER, refPattern: TEST_REF_PATTERN, internal: true });
  }
}
