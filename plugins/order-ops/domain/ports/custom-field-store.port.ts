import type { CustomFieldKind, CustomFieldValues, TenantScope } from '@cod/shared';
import type { ActionOrder } from './order-actions.port';

/** A business's custom order field (D4307) as stored; `options` is null for the kinds that take none. */
export interface CustomFieldRow {
  readonly id: string;
  readonly key: string;
  readonly label: { readonly ar: string; readonly en: string };
  readonly kind: CustomFieldKind;
  readonly options: readonly string[] | null;
  readonly required: boolean;
  readonly active: boolean;
  readonly sortOrder: number;
}

/** A field to add; the key is its identity. */
export type NewCustomField = Omit<CustomFieldRow, 'id'>;

/** The business's custom order fields; every call reads and writes only `scope.businessId`'s rows. */
export interface CustomFieldStore {
  /** Every field, active or not, by `sortOrder` then id. */
  list(scope: TenantScope): Promise<readonly CustomFieldRow[]>;
  /** Adds a field. @throws {NameTakenError} when the business has one with that key. */
  insert(scope: TenantScope, field: NewCustomField): Promise<void>;
  /** Replaces the field `id`'s settings (not its key). */
  update(scope: TenantScope, id: string, field: Omit<NewCustomField, 'key'>): Promise<void>;
}

/** An order's custom field values, on the `cod_order` row. */
export interface OrderCustomValuesPort {
  lock(scope: TenantScope, order: ActionOrder): Promise<void>;
  /** The values of `order`, `{}` before any is set. */
  read(scope: TenantScope, order: ActionOrder): Promise<CustomFieldValues>;
  /** Replaces the values of `order`, in the caller's transaction. @throws {OrderNotFoundError} for no such row. */
  write(scope: TenantScope, order: ActionOrder, values: CustomFieldValues): Promise<void>;
}
