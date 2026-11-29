import { FeatureFlags } from '@cod/plugin-platform-flags';
import { FLAG_KEYS } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { IntakeScope } from '../domain/intake';
import type { IntakeSpoolFlagPort } from '../domain/ports/intake-spool.port';

const LOG_CONTEXT = 'OrderIntakeSpool';

/**
 * {@link IntakeSpoolFlagPort} over the platform flags (D116): `intake.spool.enabled` for the store. The flags serve
 * their last snapshot while Postgres is down; a process that never read one gets an error, which reads as off (503),
 * logged by class name: without a snapshot the staff switch cannot be honoured, and the spool is a kill-switched path.
 */
@Injectable()
export class FlagIntakeSpoolSwitch implements IntakeSpoolFlagPort {
  constructor(@Inject(FeatureFlags) private readonly flags: FeatureFlags) {}

  async enabled({ businessId, storeId }: IntakeScope): Promise<boolean> {
    try {
      return await this.flags.isEnabledFor({ businessId, storeId }, FLAG_KEYS.intakeSpool);
    } catch (error: unknown) {
      const kind = error instanceof Error ? error.name : typeof error;
      Logger.warn(`The intake spool flag could not be read (${kind}); the spool is treated as off`, LOG_CONTEXT);
      return false;
    }
  }
}
