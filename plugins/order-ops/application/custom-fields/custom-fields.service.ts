import {
  ACTIVITY_ACTIONS,
  CUSTOM_FIELDS_MAX,
  type CustomFieldDefinition,
  type CustomFieldValues,
  type TenantScope,
  toSnowflake,
} from '@cod/shared';
import { missingFieldsOf } from '../../domain/custom-fields/missing';
import { currentValuesOf, valuesAfter } from '../../domain/custom-fields/values';
import { InvalidInputError } from '../../domain/errors';
import type {
  CustomFieldRow,
  CustomFieldStore,
  OrderCustomValuesPort,
} from '../../domain/ports/custom-field-store.port';
import type { ActionOrderReader, OrderActivityPort } from '../../domain/ports/order-actions.port';
import { type ActionCaller, callerOrderOf } from '../action-caller';

/** What the custom fields read and write through. */
export interface CustomFieldsPorts {
  readonly orders: ActionOrderReader;
  readonly fields: CustomFieldStore;
  readonly values: OrderCustomValuesPort;
  readonly activity: OrderActivityPort;
}

/** An order's custom field values and the required fields they leave empty. */
export interface OrderCustomFields {
  readonly values: CustomFieldValues;
  readonly missingFields: string[];
}

/**
 * A business's custom order fields and the values an order holds for them (D4307). Definitions are business-wide and
 * never deleted (a retired field is made inactive, so its values stay); values are read and written within the
 * caller's reach, one activity row per change naming only the field group, never the values.
 */
export class CustomFieldsService {
  constructor(private readonly ports: CustomFieldsPorts) {}

  /** Every field of the business, active or not. */
  list(scope: TenantScope): Promise<readonly CustomFieldRow[]> {
    return this.ports.fields.list(scope);
  }

  /**
   * Adds the fields of `input` whose key is new and replaces the settings of those whose key exists; a key not named
   * is left as it is. Answers every field.
   *
   * @throws {InvalidInputError} when the business would hold more than {@link CUSTOM_FIELDS_MAX} fields.
   */
  async save(scope: TenantScope, input: readonly CustomFieldDefinition[]): Promise<readonly CustomFieldRow[]> {
    const existing = await this.ports.fields.list(scope);
    const byKey = new Map(existing.map((row) => [row.key, row]));
    const keys = new Set([...byKey.keys(), ...input.map((field) => field.key)]);
    // shortcut: no lock, so two saves at once can together pass the cap; lock the business's fields if that happens.
    if (keys.size > CUSTOM_FIELDS_MAX) throw new InvalidInputError();
    for (const [index, { key, sortOrder, options, ...rest }] of input.entries()) {
      const settings = { ...rest, options: options ?? null, sortOrder: sortOrder ?? index };
      const row = byKey.get(key);
      if (row === undefined) await this.ports.fields.insert(scope, { key, ...settings });
      else await this.ports.fields.update(scope, row.id, settings);
    }
    return this.ports.fields.list(scope);
  }

  /**
   * The order's values its fields take now (see {@link currentValuesOf}) and its missing required fields.
   *
   * @throws {OrderNotFoundError}
   */
  async valuesOf(caller: ActionCaller, id: string): Promise<OrderCustomFields> {
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const [fields, stored] = await Promise.all([
      this.ports.fields.list(caller.scope),
      this.ports.values.read(caller.scope, order),
    ]);
    const values = currentValuesOf(fields, stored);
    return { values, missingFields: missingFieldsOf(fields, values) };
  }

  /**
   * Saves the order's values (see {@link valuesAfter}) and records one activity row.
   *
   * @throws {OrderNotFoundError}
   * @throws {InvalidInputError} for a key of no active field or a value its field does not take.
   */
  async setValues(caller: ActionCaller, id: string, input: CustomFieldValues): Promise<OrderCustomFields> {
    const { scope } = caller;
    const order = await callerOrderOf(this.ports.orders, caller, id);
    const fields = await this.ports.fields.list(scope);
    // shortcut: read then write without a row lock, so two saves at once keep the later, upgrade if agents co-edit.
    const values = valuesAfter(fields, await this.ports.values.read(scope, order), input);
    await this.ports.values.write(scope, order, values);
    await this.ports.activity.recordOrder(scope, {
      action: ACTIVITY_ACTIONS.ORDER_UPDATED,
      summary: 'Order custom fields changed',
      storeId: order.storeId,
      diff: { codOrderId: toSnowflake(order.id), from: null, to: null, changedFields: ['customFields'] },
    });
    return { values, missingFields: missingFieldsOf(fields, values) };
  }
}
