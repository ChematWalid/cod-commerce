import { Inject, Injectable } from '@nestjs/common';
import type { IntakeSpoolPort } from '../domain/ports/intake-spool.port';
import { type SpoolEntry, type SpooledEntry, spoolEntryFromFields, spoolFieldsOf } from '../domain/spool';
import { INTAKE_SPOOL_KEY_PART, INTAKE_SPOOL_MAX } from '../domain/spool-constants';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';
import { SPOOL_VALKEY, type SpoolValkey } from './spool-valkey';

/** The spool refused an entry because it already holds {@link INTAKE_SPOOL_MAX}. */
export class IntakeSpoolFullError extends Error {
  constructor() {
    super('the intake spool is full');
    this.name = 'IntakeSpoolFullError';
  }
}

/**
 * {@link IntakeSpoolPort} on the Valkey stream `{APP_ENV}:intake:spool` (D3417): capped at {@link INTAKE_SPOOL_MAX}
 * without trimming, read oldest first, an entry deleted only when the replay says so. The stream codec re-checks every
 * entry it reads. Every Valkey fault is thrown: the caller answers 503, or the replay stops and tries again later.
 */
@Injectable()
export class ValkeyIntakeSpool implements IntakeSpoolPort {
  constructor(
    @Inject(SPOOL_VALKEY) private readonly valkey: SpoolValkey,
    @Inject(ORDER_INTAKE_OPTIONS) private readonly options: OrderIntakePluginOptions,
  ) {}

  async append(entry: SpoolEntry): Promise<void> {
    const id = await this.valkey.appendCapped(this.streamKey(), INTAKE_SPOOL_MAX, spoolFieldsOf(entry));
    if (id === null) throw new IntakeSpoolFullError();
  }

  async oldest(count: number, after: string | null): Promise<readonly SpooledEntry[]> {
    const entries = await this.valkey.range(this.streamKey(), after, count);
    return entries.map(([streamId, fields]) => ({ streamId, entry: spoolEntryFromFields(fields) }));
  }

  async remove(streamIds: readonly string[]): Promise<void> {
    if (streamIds.length === 0) return;
    await this.valkey.remove(this.streamKey(), streamIds);
  }

  length(): Promise<number> {
    return this.valkey.length(this.streamKey());
  }

  private streamKey(): string {
    return `${this.options.appEnv}:${INTAKE_SPOOL_KEY_PART}`;
  }
}
