import { vendurePermissionName } from '@cod/shared';
import { ForbiddenError, type Permission, type RequestContext } from '@vendure/core';
import { DELIVERY_PRICING_PERMISSIONS } from './permissions';

const VIEW_PRICES = vendurePermissionName(DELIVERY_PRICING_PERMISSIONS.view) as unknown as Permission;

export function assertReadsPrices(ctx: RequestContext): void {
  if (!ctx.userHasPermissions([VIEW_PRICES])) throw new ForbiddenError();
}
