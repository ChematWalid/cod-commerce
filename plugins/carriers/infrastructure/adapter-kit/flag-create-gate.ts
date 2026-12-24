import type { FeatureFlags } from '@cod/plugin-platform-flags';
import type { PlatformStoreLookup } from '@cod/plugin-tenancy';
import { FLAG_KEYS, toSnowflake } from '@cod/shared';
import { Logger } from '@vendure/core';
import type { CreateGate } from '../../domain/ports/create-gate.port';

const LOG_CONTEXT = 'CarrierAdapter';

/**
 * {@link CreateGate} over `experimental-carriers.enabled` for the store's business. A store that no longer serves
 * buyers, or a flag that cannot be read, is closed.
 */
export class FlagCreateGate implements CreateGate {
  constructor(
    private readonly flags: Pick<FeatureFlags, 'isEnabledFor'>,
    private readonly stores: Pick<PlatformStoreLookup, 'findById'>,
  ) {}

  async isOpen(storeId: string): Promise<boolean> {
    try {
      const store = await this.stores.findById(toSnowflake(storeId));
      if (store === null) return false;
      return await this.flags.isEnabledFor({ businessId: store.businessId }, FLAG_KEYS.experimentalCarriers);
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'carriers.adapter.flag_unreadable', errorClass }), LOG_CONTEXT);
      return false;
    }
  }
}
