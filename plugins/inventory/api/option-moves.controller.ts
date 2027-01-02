import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { IDEMPOTENCY_KEY_HEADER, INVENTORY_ROUTES as R, moveToOptionBodySchema } from '@cod/shared';
import { Body, Controller, Headers, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { MoveToOptionService } from '../application/move-to-option.service';
import { OptionMoveTelemetry } from '../domain/ports/option-move-telemetry.port';
import { InventoryRestErrorFilter } from './error-mapping';
import { itemIdOf } from './item-id';
import { parsed } from './parsed-body';
import { INVENTORY_KEYS as K } from './permissions';
import { StockDesk } from './stock-desk';
import { stockRequestOf } from './stock-request';

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class OptionMovesController {
  constructor(
    private readonly desk: StockDesk,
    private readonly options: MoveToOptionService,
    private readonly signals: OptionMoveTelemetry,
  ) {}

  @Post(R.moveToOption)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.adjust)
  async move(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<void> {
    const itemId = itemIdOf(id);
    const units = parsed(moveToOptionBodySchema, body);
    this.desk.assertMaySet(ctx, [{ locationId: units.locationId }]);
    const request = stockRequestOf(key, `move-to-option:${itemId}`, units);
    const asked = { itemId, units, seesPrices: this.desk.holds(ctx, K.viewPrices) };
    await this.signals.moved({ itemId, ...units }, () =>
      this.desk.run(ctx, async (caller) => ({
        businessId: caller.scope.businessId,
        storeId: caller.storeId,
        outcome: await this.options.move(caller, asked, request),
      })),
    );
  }
}
