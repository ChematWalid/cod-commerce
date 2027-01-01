import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  adjustPackagingBodySchema,
  createPackagingBodySchema,
  IDEMPOTENCY_KEY_HEADER,
  idSchema,
  PACKAGING_ROUTES as R,
  type PackagingView,
  updatePackagingBodySchema,
} from '@cod/shared';
import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Patch, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { PackagingAdminService } from '../../application/packaging/packaging-admin.service';
import { PackagingListService } from '../../application/packaging/packaging-list.service';
import { PackagingNotFoundError } from '../../domain/packaging/errors';
import { InventoryRestErrorFilter } from '../error-mapping';
import { parsed } from '../parsed-body';
import { INVENTORY_KEYS as K } from '../permissions';
import { StockDesk } from '../stock-desk';
import { stockRequestOf } from '../stock-request';

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class PackagingController {
  constructor(
    private readonly desk: StockDesk,
    private readonly packagings: PackagingAdminService,
    private readonly lists: PackagingListService,
  ) {}

  @Get(R.all)
  @requirePermission(K.viewPackaging)
  async list(@Ctx() ctx: RequestContext): Promise<{ packages: readonly PackagingView[] }> {
    const seesPrices = this.desk.holds(ctx, K.viewPrices);
    return { packages: await this.desk.run(ctx, (caller) => this.lists.ofStore(caller, { seesPrices })) };
  }

  @Post(R.all)
  @requirePermission(K.editPackaging)
  async create(
    @Ctx() ctx: RequestContext,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<{ id: string }> {
    const details = parsed(createPackagingBodySchema, body);
    this.desk.assertMaySet(ctx, [{ price: details.price }]);
    if (details.quantity > 0) this.desk.assertHolds(ctx, K.adjustPackaging);
    const request = stockRequestOf(key, 'packaging', details);
    return { id: await this.desk.run(ctx, (caller) => this.packagings.create(caller, details, request)) };
  }

  @Patch(R.one)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.editPackaging)
  change(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<void> {
    const packagingId = packagingIdOf(id);
    const change = parsed(updatePackagingBodySchema, body);
    this.desk.assertMaySet(ctx, [{ price: change.price }]);
    return this.desk.run(ctx, (caller) => this.packagings.change(caller, packagingId, change));
  }

  @Post(R.adjust)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.adjustPackaging)
  adjust(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<void> {
    const packagingId = packagingIdOf(id);
    const adjustment = parsed(adjustPackagingBodySchema, body);
    const request = stockRequestOf(key, `packaging:${packagingId}`, adjustment);
    return this.desk.run(ctx, (caller) => this.packagings.adjust(caller, packagingId, adjustment, request));
  }
}

function packagingIdOf(id: string): string {
  if (!idSchema.safeParse(id).success) throw new PackagingNotFoundError();
  return id;
}
