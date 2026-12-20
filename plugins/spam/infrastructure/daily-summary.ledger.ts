import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { type OutboxEventInput, OutboxService } from '@cod/plugin-platform-outbox';
import {
  DOMAIN_EVENT_NAMES,
  SPAM_SETTINGS_DEFAULTS,
  type StoreId,
  spamDailySummaryPayloadSchema,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { IsNull, LessThan, Or } from 'typeorm';
import { SPAM_TRANSACTIONS, type SpamTransactionPort } from '../application/ports/spam-blocks.port';
import type { DailySummaryLedger } from '../application/ports/daily-summary.port';
import { SpamEntryExistsError } from '../domain/errors';
import type { SummaryState } from '../domain/summary-schedule';
import { SpamSettingsEntity } from './spam-settings.entity';

/** The `spam.daily-summary` event of one store and local day; the day is its dedupe key. */
export function dailySummaryEvent(storeId: StoreId, day: string, heldCount: number): OutboxEventInput {
  const payload = spamDailySummaryPayloadSchema.parse({ storeId, day, heldCount });
  const topic = DOMAIN_EVENT_NAMES.SpamDailySummary;
  return { topic, storeId, aggregateId: storeId, payload, dedupeKey: `${topic}:${storeId}:${day}` };
}

/**
 * {@link DailySummaryLedger} on `spam_settings.lastSummaryOn` and the transactional outbox (ADR 0016): the day is
 * marked by a conditional update (only a smaller day moves), so of two concurrent runs one sends. A store without a
 * row gets one on its first summary, with the defaults.
 */
@Injectable()
export class SettingsDailySummaryLedger implements DailySummaryLedger {
  private readonly settings: TenantRepository<SpamSettingsEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
    @Inject(SPAM_TRANSACTIONS) private readonly transactions: SpamTransactionPort,
    @Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>,
  ) {
    this.settings = repositories.for(SpamSettingsEntity);
  }

  async stateOf(scope: TenantScope, storeId: StoreId): Promise<SummaryState> {
    const row = await this.settings.findOne(scope, { storeId });
    if (row === null) return { settings: { ...SPAM_SETTINGS_DEFAULTS }, lastSummaryOn: null };
    const { level, summaryEnabled, summaryTime, timezone, lastSummaryOn } = row;
    return { settings: { level, summaryEnabled, summaryTime, timezone }, lastSummaryOn };
  }

  async send(scope: TenantScope, storeId: StoreId, day: string, heldCount: number): Promise<boolean> {
    try {
      return await this.transactions.run(scope, async (tx) => {
        if (!(await this.markDay(tx, storeId, day))) return false;
        await this.outbox.add(tx, dailySummaryEvent(storeId, day, heldCount));
        return true;
      });
    } catch (error: unknown) {
      // A concurrent run inserted the store's first row (and sent) between our read and insert.
      if (error instanceof SpamEntryExistsError) return false;
      throw error;
    }
  }

  private async markDay(tx: TenantScope, storeId: StoreId, day: string): Promise<boolean> {
    const moved = await this.settings.update(
      tx,
      { storeId, lastSummaryOn: Or(IsNull(), LessThan(day)) },
      { lastSummaryOn: day },
    );
    if (moved > 0) return true;
    if ((await this.settings.findOne(tx, { storeId })) !== null) return false;
    await this.settings.insert(tx, { ...SPAM_SETTINGS_DEFAULTS, id: this.ids.next(), storeId, lastSummaryOn: day });
    return true;
  }
}
