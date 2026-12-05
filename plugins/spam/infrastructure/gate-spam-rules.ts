import type { SpamRuleView, StoreId, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { SPAM_RULES, type SpamRuleStore, type SpamRulesPort } from '../application/ports/spam-rules.port';
import { GATE_RULES_TTL_MS } from '../domain/constants';
import { OtelSpamSignals } from './spam-signals';

const LOG_CONTEXT = 'SpamRules';

/** A store's checked rules, as of `stamp`. */
interface CachedRules {
  readonly stamp: string;
  readonly rules: readonly SpamRuleView[];
  readonly expiresAt: number;
}

/**
 * {@link SpamRulesPort} over the store's saved rules (tenant-safe through {@link SpamRuleStore}). A read that fails is
 * logged and answered `null` (fail open, like velocity, D4503): a rule never stops an order by failing. A row that no
 * longer reads as a rule is logged (ids only, never its values) and skipped; the store's other rules still run.
 * Each submit reads only the store's rule stamp; the rules are read and checked again only when it changed (D4615),
 * kept per business and store, and dropped after {@link GATE_RULES_TTL_MS} without a hit. Failed reads and skipped rows
 * (per read, not per submit) are counted too.
 */
@Injectable()
export class GateSpamRules implements SpamRulesPort {
  private readonly cache = new Map<string, CachedRules>();

  constructor(
    @Inject(SPAM_RULES) private readonly rules: SpamRuleStore,
    @Inject(OtelSpamSignals) private readonly signals: OtelSpamSignals,
  ) {}

  async rulesOf(scope: TenantScope, storeId: StoreId): Promise<readonly SpamRuleView[] | null> {
    const { businessId } = scope;
    const key = `${businessId}:${storeId}`;
    try {
      const stamp = await this.rules.stamp(scope, storeId);
      const now = Date.now();
      const hit = this.cache.get(key);
      if (hit?.stamp === stamp && hit.expiresAt > now) {
        this.cache.set(key, { ...hit, expiresAt: now + GATE_RULES_TTL_MS });
        return hit.rules;
      }
      const rules = this.usable(await this.rules.list(scope, storeId), scope, storeId);
      this.forgetExpired(now);
      this.cache.set(key, { stamp, rules, expiresAt: now + GATE_RULES_TTL_MS });
      return rules;
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: 'spam.rules.unavailable', storeId, businessId, errorClass }), LOG_CONTEXT);
      this.signals.rulesUnavailable();
      return null;
    }
  }

  /** The rules that still read as rules; each one that does not is logged by id. */
  private usable(rules: readonly SpamRuleView[], { businessId }: TenantScope, storeId: StoreId): SpamRuleView[] {
    const invalid = rules.filter(({ invalid }) => invalid);
    for (const { id: ruleId } of invalid) {
      Logger.warn(JSON.stringify({ event: 'spam.rules.invalid_row', ruleId, storeId, businessId }), LOG_CONTEXT);
    }
    this.signals.rulesInvalid(invalid.length);
    return rules.filter(({ invalid }) => invalid !== true);
  }

  private forgetExpired(now: number): void {
    for (const [key, { expiresAt }] of this.cache) if (expiresAt <= now) this.cache.delete(key);
  }
}
