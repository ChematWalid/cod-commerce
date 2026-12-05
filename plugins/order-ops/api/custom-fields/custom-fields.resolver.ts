import { requirePermission } from '@cod/plugin-rbac/guard';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import type { OrderCustomFields } from '../../application/custom-fields/custom-fields.service';
import type { CustomFieldRow } from '../../domain/ports/custom-field-store.port';
import { withOrderOpsErrors } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { CustomFieldActions } from './custom-field-actions';

/** The custom order fields on the Admin API, for the dashboard; the same actions as the REST routes. */
@Resolver()
export class CustomFieldsResolver {
  constructor(private readonly actions: CustomFieldActions) {}

  /** Every custom order field (orders.view). */
  @Query()
  @requirePermission(P.view)
  orderCustomFieldDefinitions(@Ctx() ctx: RequestContext): Promise<readonly CustomFieldRow[]> {
    return withOrderOpsErrors(() => this.actions.list(ctx));
  }

  /** The order's custom field values and missing required fields (orders.view). */
  @Query()
  @requirePermission(P.view)
  codOrderCustomFields(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OrderCustomFields> {
    return withOrderOpsErrors(() => this.actions.valuesOf(ctx, id));
  }

  /** Adds or changes custom order fields by key (store.settings.edit on every live store). */
  @Mutation()
  @requirePermission(P.settingsEdit)
  saveOrderCustomFieldDefinitions(
    @Ctx() ctx: RequestContext,
    @Args('fields') fields: unknown,
  ): Promise<readonly CustomFieldRow[]> {
    return withOrderOpsErrors(() => this.actions.save(ctx, { fields }));
  }

  /** Replaces the order's custom field values (orders.edit). */
  @Mutation()
  @requirePermission(P.edit)
  setCodOrderCustomFields(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('values') values: unknown,
  ): Promise<OrderCustomFields> {
    return withOrderOpsErrors(() => this.actions.setValues(ctx, id, { values }));
  }
}
