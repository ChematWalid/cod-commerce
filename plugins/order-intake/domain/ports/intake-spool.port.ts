import type { IntakeScope } from '../intake';
import type { SpoolEntry, SpooledEntry } from '../spool';
import type { OperationContext } from './operation-context.port';

/**
 * The degraded-mode spool (D3417, D3424): a Valkey stream that never trims an entry and never queues a command while
 * Valkey is down. Every method throws on a Valkey fault; the caller decides what that answers.
 */
export interface IntakeSpoolPort {
  /** Appends `entry`. @throws when Valkey cannot be reached or the spool is full. */
  append(entry: SpoolEntry): Promise<void>;
  /** Up to `count` entries, oldest first, after the stream id `after` (from the start when null). */
  oldest(count: number, after: string | null): Promise<readonly SpooledEntry[]>;
  /** Deletes the entries `streamIds`; only once their order or hold committed. */
  remove(streamIds: readonly string[]): Promise<void>;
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
 */
export interface SpoolStoreContextPort {
  contextOf(scope: IntakeScope): Promise<OperationContext | null>;
}

/** Where the replay says what needs a person's eye: an entry it could neither place nor hold. */
export interface SpoolReplayLogger {
  error(message: string): void;
}
