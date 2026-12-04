import type { CodOrderState, CUSTOM_STATUS_KINDS, StatusColor, TenantScope } from '@cod/shared';

/** One of the `CUSTOM_STATUS_KINDS`: an order status, or a label on the Tracking page. */
export type CustomStatusKind = (typeof CUSTOM_STATUS_KINDS)[number];

/** A business's custom status (ADR 0009 §5): data on top of a base state, never a process state. */
export interface CustomStatusRow {
  readonly id: string;
  readonly kind: CustomStatusKind;
  readonly name: string;
  readonly description: string;
  readonly color: StatusColor;
  readonly isActive: boolean;
  /** The state it sits on; null when it may sit on any. */
  readonly baseState: CodOrderState | null;
}

/** A custom status to add. */
export type NewCustomStatus = Omit<CustomStatusRow, 'id'>;

/** What may change on a custom status. */
export type CustomStatusPatch = Partial<NewCustomStatus>;

/** The business's custom statuses; every call reads and writes only `scope.businessId`'s rows. */
export interface CustomStatusStore {
  /** Every custom status, by id. */
  list(scope: TenantScope): Promise<readonly CustomStatusRow[]>;
  /** The status `id`, or null when the business has none with that id. */
  find(scope: TenantScope, id: string): Promise<CustomStatusRow | null>;
  /** Adds a status and returns its id. @throws {NameTakenError} when the business has one of that kind and name. */
  insert(scope: TenantScope, status: NewCustomStatus): Promise<string>;
  /** Changes the status `id`; false for no such id of the business. @throws {NameTakenError} on a used name. */
  update(scope: TenantScope, id: string, patch: CustomStatusPatch): Promise<boolean>;
}
