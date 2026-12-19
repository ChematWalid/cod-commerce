import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import { customFieldDefinitionsRequestSchema, customFieldValuesRequestSchema } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { CustomFieldsService, type OrderCustomFields } from '../../application/custom-fields/custom-fields.service';
import { OrderNotFoundError } from '../../domain/errors';
import type { CustomFieldRow } from '../../domain/ports/custom-field-store.port';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf, parseInput } from '../request-body';
import { SettingsGate } from '../settings-gate';

const orderIdOf = (id: unknown): string => idOf(id, () => new OrderNotFoundError());

/**
 * One path per custom field handler for both API surfaces (pattern of `SettingsActions` and `OrderNotes`): the
 * definitions are business-wide, so a write goes through {@link SettingsGate}; the values run as the caller limited to
 * the stores holding the handler's permission.
 */
@Injectable()
export class CustomFieldActions {
  constructor(
    private readonly fields: CustomFieldsService,
    private readonly gate: SettingsGate,
    private readonly stores: ActionStores,
  ) {}

  /** The business's fields, read with `orders.view` like the other settings. */
  list(ctx: RequestContext): Promise<readonly CustomFieldRow[]> {
    return this.fields.list(new RequestTenantScope(ctx, tenantOf(ctx).businessId));
  }

  save(ctx: RequestContext, body: unknown): Promise<readonly CustomFieldRow[]> {
    const { fields } = parseInput(customFieldDefinitionsRequestSchema, body);
    return this.gate.write(ctx, (scope) => this.fields.save(scope, fields));
  }

  valuesOf(ctx: RequestContext, id: unknown): Promise<OrderCustomFields> {
    const orderId = orderIdOf(id);
    return this.stores.run(ctx, P.view, (caller) => this.fields.valuesOf(caller, orderId));
  }

  setValues(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderCustomFields> {
    const orderId = orderIdOf(id);
    const { values } = parseInput(customFieldValuesRequestSchema, body);
    return this.stores.run(ctx, P.edit, (caller) => this.fields.setValues(caller, orderId, values));
  }
}
