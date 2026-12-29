import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  consolidateStockBodySchema,
  type ConsolidateStockView,
  IDEMPOTENCY_KEY_HEADER,
  LOCATION_ROUTES as R,
  transferStockBodySchema,
} from '@cod/shared';
import { Body, Controller, Headers, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { TransferStockService } from '../../application/locations/transfer-stock.service';
import { LocationTelemetry } from '../../domain/ports/location-telemetry.port';
import { InventoryRestErrorFilter } from '../error-mapping';
import { parsed } from '../parsed-body';
import { INVENTORY_KEYS as K } from '../permissions';
import { StockDesk } from '../stock-desk';
import { stockRequestOf } from '../stock-request';

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class TransfersController {
  constructor(
    private readonly desk: StockDesk,
    private readonly transfers: TransferStockService,
    private readonly signals: LocationTelemetry,
  ) {}

  @Post(R.transfer)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.transfer)
  async transfer(
    @Ctx() ctx: RequestContext,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<void> {
    this.desk.assertHolds(ctx, K.viewLocations);
    const transfer = parsed(transferStockBodySchema, body);
    const request = stockRequestOf(key, 'transfer', transfer);
    await this.signals.transfer(transfer, () =>
      this.desk.run(ctx, async (caller) => ({
        businessId: caller.scope.businessId,
        storeId: caller.storeId,
        outcome: await this.transfers.transfer(caller, transfer, request),
      })),
    );
  }

  @Post(R.consolidate)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.transfer)
  async consolidate(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<ConsolidateStockView> {
    this.desk.assertHolds(ctx, K.viewLocations);
    const target = parsed(consolidateStockBodySchema, body);
    const { left } = await this.signals.consolidate(target, () =>
      this.desk.run(ctx, async (caller) => ({
        businessId: caller.scope.businessId,
        storeId: caller.storeId,
        left: await this.transfers.consolidate(caller, target),
      })),
    );
    return { left };
  }
}
