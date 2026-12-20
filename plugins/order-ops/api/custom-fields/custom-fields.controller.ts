import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { Body, Controller, Get, Param, Put, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import type { OrderCustomFields } from '../../application/custom-fields/custom-fields.service';
import type { CustomFieldRow } from '../../domain/ports/custom-field-store.port';
import { OrderOpsRestErrorFilter } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { CustomFieldActions } from './custom-field-actions';

/**
 * The business's custom order fields and an order's values for them over REST (ADR 0017, D4307). Definitions are read
 * with `orders.view` and written with `store.settings.edit` held on every live store (D4120); values are read with
 * `orders.view` and written with `orders.edit`, within the stores the caller reaches (another's order is 404).
 */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class CustomFieldsController {
  constructor(private readonly actions: CustomFieldActions) {}

  /** Every field, active or not. */
  @Get('custom-field-definitions')
  @requirePermission(P.view)
  definitions(@Ctx() ctx: RequestContext): Promise<readonly CustomFieldRow[]> {
    return this.actions.list(ctx);
  }

  /** Adds or changes the fields in `{fields: [...]}` by key; answers every field. */
  @Put('custom-field-definitions')
  @requirePermission(P.settingsEdit)
  saveDefinitions(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<readonly CustomFieldRow[]> {
    return this.actions.save(ctx, body);
  }

  /** `{values, missingFields}` of the order: the required active fields without a value. */
  @Get(':id/custom-fields')
  @requirePermission(P.view)
  values(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderCustomFields> {
    return this.actions.valuesOf(ctx, id);
  }

  /** Replaces the order's values with `{values: {key: value}}`; a key left out is cleared. */
  @Put(':id/custom-fields')
  @requirePermission(P.edit)
  setValues(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<OrderCustomFields> {
    return this.actions.setValues(ctx, id, body);
  }
}
