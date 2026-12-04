import type { SpamBlockReason, TenantScope } from '@cod/shared';
import type { BlockTarget, SpamBlockRow } from '../../domain/spam-block';

/** A keyset page of a business-wide list, newest first: at most `limit` rows older than the row `afterId`. */
export interface ListPage {
  readonly limit: number;
  readonly afterId?: string;
}

/** The business block list (D4506); every call names the scope's business only. */
export interface SpamBlockStore {
  find(scope: TenantScope, target: BlockTarget): Promise<SpamBlockRow | null>;
  findById(scope: TenantScope, id: string): Promise<SpamBlockRow | null>;
  /** @throws SpamEntryExistsError (through the transaction) when a concurrent writer blocked the target first. */
  insert(scope: TenantScope, block: BlockTarget & { readonly reason: SpamBlockReason }): Promise<SpamBlockRow>;
  /** Deletes the row; false when it was gone (a concurrent unban won). */
  delete(scope: TenantScope, id: string): Promise<boolean>;
  list(scope: TenantScope, page: ListPage): Promise<SpamBlockRow[]>;
}

/** Runs work in one transaction of the scope's business; `work` gets the transaction's scope. */
export interface SpamTransactionPort {
  /** @throws SpamEntryExistsError when a unique index refused an insert of `work` (the transaction rolled back). */
  run<T>(scope: TenantScope, work: (tx: TenantScope) => Promise<T>): Promise<T>;
}

/** The ban events (D4511), written in the caller's transaction so they commit with the block or not at all. */
export interface SpamBanEventsPort {
  banned(scope: TenantScope, block: SpamBlockRow): Promise<void>;
  unbanned(scope: TenantScope, block: SpamBlockRow): Promise<void>;
}

/** Injection tokens of the ports above. */
export const SPAM_BLOCKS: unique symbol = Symbol('SpamBlockStore');
export const SPAM_TRANSACTIONS: unique symbol = Symbol('SpamTransactionPort');
export const SPAM_BAN_EVENTS: unique symbol = Symbol('SpamBanEventsPort');
