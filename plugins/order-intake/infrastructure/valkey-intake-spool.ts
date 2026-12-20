import { Inject, Injectable } from '@nestjs/common';
import type { IntakeSpoolPort, SpoolAppendOutcome } from '../domain/ports/intake-spool.port';
import { type SpoolEntry, type SpooledEntry, spoolEntryFromFields, spoolFieldsOf } from '../domain/spool';
import {
  INTAKE_SPOOL_ATTEMPTS_KEY_PART,
  INTAKE_SPOOL_DEAD_KEY_PART,
  INTAKE_SPOOL_DEAD_TTL_SECONDS,
  INTAKE_SPOOL_HASH_KEY_PART,
  INTAKE_SPOOL_KEY_PART,
  INTAKE_SPOOL_MARKER_TTL_SECONDS,
  INTAKE_SPOOL_MAX,
  INTAKE_SPOOL_STORE_KEY_PART,
  INTAKE_SPOOL_STORE_MAX,
} from '../domain/spool-constants';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';
import { type RemoveKeys, SPOOL_VALKEY, type SpoolValkey } from './spool-valkey';

/** The spool refused an entry: it holds {@link INTAKE_SPOOL_MAX} entries, or the store holds its share of them. */
export class IntakeSpoolFullError extends Error {
  constructor(readonly scope: 'spool' | 'store') {
    super(`the intake spool is full (${scope})`);
    this.name = 'IntakeSpoolFullError';
  }
}

/**
 * {@link IntakeSpoolPort} on the Valkey stream `{APP_ENV}:intake:spool` (D3417, D3493): capped at
 * {@link INTAKE_SPOOL_MAX} without trimming and at {@link INTAKE_SPOOL_STORE_MAX} per store, one entry per quote hash,
 * read oldest first; an entry is deleted only when the replay says so, or moved to `{APP_ENV}:intake:spool:dead`. The
 * stream codec re-checks every entry it reads. Every Valkey fault is thrown: the caller answers 503, or the replay
 * stops and tries again later.
 */
@Injectable()
export class ValkeyIntakeSpool implements IntakeSpoolPort {
  constructor(
    @Inject(SPOOL_VALKEY) private readonly valkey: SpoolValkey,
    @Inject(ORDER_INTAKE_OPTIONS) private readonly options: OrderIntakePluginOptions,
  ) {}

  async append(entry: SpoolEntry): Promise<SpoolAppendOutcome> {
    const keys = {
      stream: this.key(INTAKE_SPOOL_KEY_PART),
      marker: this.key(INTAKE_SPOOL_HASH_KEY_PART, entry.quoteHash),
      storeCounter: this.key(INTAKE_SPOOL_STORE_KEY_PART, entry.scope.storeId),
      max: INTAKE_SPOOL_MAX,
      storeMax: INTAKE_SPOOL_STORE_MAX,
      ttlSeconds: INTAKE_SPOOL_MARKER_TTL_SECONDS,
    };
    const appended = await this.valkey.append(keys, spoolFieldsOf(entry));
    if (appended.kind === 'full') throw new IntakeSpoolFullError('spool');
    if (appended.kind === 'store_full') throw new IntakeSpoolFullError('store');
    return appended.kind;
  }

  async isSpooled(quoteHash: string): Promise<boolean> {
    return (await this.valkey.exists(this.key(INTAKE_SPOOL_HASH_KEY_PART, quoteHash))) > 0;
  }

  async oldest(count: number, after: string | null): Promise<readonly SpooledEntry[]> {
    const entries = await this.valkey.range(this.key(INTAKE_SPOOL_KEY_PART), after, count);
    return entries.map(([streamId, fields]) => ({ streamId, entry: spoolEntryFromFields(fields) }));
  }

  remove(spooled: SpooledEntry): Promise<void> {
    return this.valkey.remove(this.removeKeys(spooled, null), spooled.streamId);
  }

  deadLetter(spooled: SpooledEntry, reason: string): Promise<void> {
    const dead = { stream: this.key(INTAKE_SPOOL_DEAD_KEY_PART), reason, ttlSeconds: INTAKE_SPOOL_DEAD_TTL_SECONDS };
    return this.valkey.remove(this.removeKeys(spooled, dead), spooled.streamId);
  }

  failedAttempt(streamId: string): Promise<number> {
    return this.valkey.countAttempt(
      this.key(INTAKE_SPOOL_ATTEMPTS_KEY_PART),
      streamId,
      INTAKE_SPOOL_MARKER_TTL_SECONDS,
    );
  }

  length(): Promise<number> {
    return this.valkey.length(this.key(INTAKE_SPOOL_KEY_PART));
  }

  /** Entries the replay gave up on (`{APP_ENV}:intake:spool:dead`): each is an order that was never written. */
  deadLetterLength(): Promise<number> {
    return this.valkey.length(this.key(INTAKE_SPOOL_DEAD_KEY_PART));
  }

  private removeKeys({ entry }: SpooledEntry, dead: RemoveKeys['dead']): RemoveKeys {
    return {
      stream: this.key(INTAKE_SPOOL_KEY_PART),
      attempts: this.key(INTAKE_SPOOL_ATTEMPTS_KEY_PART),
      marker: entry === null ? null : this.key(INTAKE_SPOOL_HASH_KEY_PART, entry.quoteHash),
      storeCounter: entry === null ? null : this.key(INTAKE_SPOOL_STORE_KEY_PART, entry.scope.storeId),
      dead,
    };
  }

  private key(...parts: string[]): string {
    return [this.options.appEnv, ...parts].join(':');
  }
}
