import type { StatusColor, TenantScope } from '@cod/shared';

/** A business's cancel reason (ADR 0009 §5): data, never a process state. */
export interface CancelReasonRow {
  readonly id: string;
  readonly name: string;
  readonly color: StatusColor;
  readonly askForNote: boolean;
  readonly archived: boolean;
  readonly sortOrder: number;
}

/** A reason to add; it starts unarchived. */
export type NewCancelReason = Omit<CancelReasonRow, 'id' | 'archived'>;

/** What may change on a reason. */
export type CancelReasonPatch = Partial<Omit<CancelReasonRow, 'id'>>;

/** The business's cancel reasons; every call reads and writes only `scope.businessId`'s rows. */
export interface CancelReasonStore {
  /** Every reason, archived ones too, by `sortOrder` then id. */
  list(scope: TenantScope): Promise<readonly CancelReasonRow[]>;
  /** The reason `id`, or null when the business has none with that id. */
  find(scope: TenantScope, id: string): Promise<CancelReasonRow | null>;
  /** Adds a reason and returns its id. @throws {NameTakenError} when the business has one of that name. */
  insert(scope: TenantScope, reason: NewCancelReason): Promise<string>;
  /** Changes the reason `id`; false for no such id of the business. @throws {NameTakenError} on a used name. */
  update(scope: TenantScope, id: string, patch: CancelReasonPatch): Promise<boolean>;
}
