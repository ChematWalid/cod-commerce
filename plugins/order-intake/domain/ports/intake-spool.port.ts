import type { IntakeScope } from '../intake';
import type { SpoolEntry, SpooledEntry } from '../spool';
import type { OperationContext } from './operation-context.port';

/** How an append ended: kept, or already kept under the same quote hash (a resend), which answers the same. */
export type SpoolAppendOutcome = 'appended' | 'duplicate';

/**
 * The degraded-mode spool (D3417, D3424, D3493): a Valkey stream that never trims an entry and never queues a command
 * while Valkey is down. Every method throws on a Valkey fault; the caller decides what that answers.
 */
export interface IntakeSpoolPort {
  /**
   * Appends `entry` unless its quote hash is already spooled.
   *
   * @throws when Valkey cannot be reached, the spool is full, or the store's share of it is.
   */
  append(entry: SpoolEntry): Promise<SpoolAppendOutcome>;
  /** Whether an entry of `quoteHash` is already spooled (its marker exists). */
  isSpooled(quoteHash: string): Promise<boolean>;
  /** Up to `count` entries, oldest first, after the stream id `after` (from the start when null). */
  oldest(count: number, after: string | null): Promise<readonly SpooledEntry[]>;
  /** Deletes `spooled` with its quote-hash marker and store share; only once its order or hold committed. */
  remove(spooled: SpooledEntry): Promise<void>;
  /** Counts one failed replay of `streamId`; answers how many it has had. */
  failedAttempt(streamId: string): Promise<number>;
  /** Moves `spooled` to the dead-letter stream with `reason`, for a person to look at. */
  deadLetter(spooled: SpooledEntry, reason: string): Promise<void>;
  /** How many entries wait. */
  length(): Promise<number>;
}

/** The kill switch `intake.spool.enabled` for the store (D116, D3424); an unreadable flag reads as off. */
export interface IntakeSpoolFlagPort {
  enabled(scope: IntakeScope): Promise<boolean>;
}

/**
 * The storefront context a replay places an order in (D3424): the store's own channel with the store as tenant, as the
 * store route's guard builds it, or null when the store no longer takes orders.
 *
 * @throws SpoolScopeMismatchError when the store exists but its business is not the entry's.
 */
export interface SpoolStoreContextPort {
  contextOf(scope: IntakeScope): Promise<OperationContext | null>;
}

/** Where the replay says what needs a person's eye, by stream id and store only (no buyer data). */
export interface SpoolReplayLogger {
  warn(message: string): void;
  error(message: string): void;
}
