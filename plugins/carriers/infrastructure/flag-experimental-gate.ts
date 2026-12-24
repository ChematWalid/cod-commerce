import { FeatureFlags } from '@cod/plugin-platform-flags';
import { FLAG_KEYS, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { ExperimentalGate } from '../domain/ports/experimental-gate.port';

const LOG_CONTEXT = 'Carriers';

/** {@link ExperimentalGate} over the platform flag `experimental-carriers.enabled`; one that cannot be read is off. */
@Injectable()
export class FlagExperimentalGate implements ExperimentalGate {
  constructor(@Inject(FeatureFlags) private readonly flags: Pick<FeatureFlags, 'isEnabledFor'>) {}

  async isOpen({ businessId }: TenantScope): Promise<boolean> {
    try {
      return await this.flags.isEnabledFor({ businessId }, FLAG_KEYS.experimentalCarriers);
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'carriers.experimental_flag.unreadable', errorClass }), LOG_CONTEXT);
      return false;
    }
  }
}
