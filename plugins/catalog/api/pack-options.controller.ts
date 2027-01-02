import { requireAnyPermission } from '@cod/plugin-rbac/guard';
import type { StorefrontPack } from '@cod/shared';
import { Controller, Get, Param, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { PackChoicesService } from '../application/pack-choices.service';
import { ProductNotFoundError } from '../domain/errors';
import { asOperationContext } from '../domain/ports/operation-context';
import { CATALOG_REST_FILTERS, restCall } from './error-mapping';
import { PACK_OPTIONS_PERMISSIONS } from './permissions';
import { scopeOf } from './store-scope-of';

@Controller('catalog/packs')
@UseFilters(...CATALOG_REST_FILTERS)
export class PackOptionsController {
  constructor(private readonly packs: PackChoicesService) {}

  @Get(':variantId/options')
  @requireAnyPermission(...PACK_OPTIONS_PERMISSIONS)
  options(@Ctx() ctx: RequestContext, @Param('variantId') variantId: string): Promise<StorefrontPack> {
    return restCall(async () => {
      const packs = await this.packs.ofVariants(asOperationContext(ctx), scopeOf(ctx), [variantId]);
      const pack = packs.get(variantId);
      if (pack === undefined) throw new ProductNotFoundError();
      return pack;
    });
  }
}
