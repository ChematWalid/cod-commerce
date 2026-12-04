import type { HeldDeviceListQuery, HeldOrderListQuery, HeldStoreCount, HoldReviewScope } from '@cod/shared';
import type { IntakeScope } from '../intake';
import type { NewIntakeHold } from '../intake-hold-record';
import type { IntakeHoldRow } from '../rows';
import type { OperationContext } from './operation-context.port';

/** Writes held intakes (D3411); every call joins `ctx`'s transaction. */
export interface IntakeHoldStore {
  /**
   * Inserts the hold, its stored answer completed with the new id; answers that id.
   *
   * @throws QuoteClaimConflictError when a concurrent intake claimed the same quote hash first.
   */
  insert(ctx: OperationContext, hold: NewIntakeHold): Promise<string>;

  /**
   * Deletes the hold `holdId` of the store; answers whether it was there. Inside a transaction the row lock makes a
   * concurrent delete wait and then find nothing (D3450, D4507).
   */
  delete(ctx: OperationContext, scope: IntakeScope, holdId: string): Promise<boolean>;
}

/** The spam review's reads of held intakes (D4500): only the caller's business and stores, never another's. */
export interface IntakeHoldReader {
  /** The scope's holds, newest first, as {@link HeldOrderListQuery} narrows them. */
  list(ctx: OperationContext, scope: HoldReviewScope, query: HeldOrderListQuery): Promise<readonly IntakeHoldRow[]>;

  /** The hold `holdId` when it belongs to one of the scope's stores, else null. */
  find(ctx: OperationContext, scope: HoldReviewScope, holdId: string): Promise<IntakeHoldRow | null>;

  /** The scope's devices with holds, the newest hold first: each device's hold count and newest hold. */
  devices(ctx: OperationContext, scope: HoldReviewScope, query: HeldDeviceListQuery): Promise<readonly HeldDeviceRow[]>;

  /** How many holds each of the scope's stores has; a store without any is left out. */
  counts(ctx: OperationContext, scope: HoldReviewScope): Promise<readonly HeldStoreCount[]>;
}

/** A device with holds as the reader groups them. */
export interface HeldDeviceRow {
  readonly deviceKey: string;
  readonly heldCount: number;
  readonly latest: IntakeHoldRow;
}
