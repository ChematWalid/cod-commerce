import type { SpamRuleView, StoreId, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { SPAM_RULES, type SpamRuleStore, type SpamRulesPort } from '../application/ports/spam-rules.port';

const LOG_CONTEXT = 'SpamRules';

/**
 * {@link SpamRulesPort} over the store's saved rules (tenant-safe through {@link SpamRuleStore}). A read that fails is
 * logged and answered `null` (fail open, like velocity, D4503): a rule never stops an order by failing.
 */
@Injectable()
export class GateSpamRules implements SpamRulesPort {
  constructor(@Inject(SPAM_RULES) private readonly rules: SpamRuleStore) {}

  async rulesOf(scope: TenantScope, storeId: StoreId): Promise<readonly SpamRuleView[] | null> {
    try {
      return await this.rules.list(scope, storeId);
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'spam.rules.unavailable', storeId, errorClass }), LOG_CONTEXT);
      return null;
    }
  }
}
