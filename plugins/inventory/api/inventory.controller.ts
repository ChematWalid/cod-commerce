import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  addStockBatchBodySchema,
  addStockBodySchema,
  adjustStockBodySchema,
  editStockItemBodySchema,
  IDEMPOTENCY_KEY_HEADER,
  idSchema,
  INVENTORY_ROUTES as R,
  type StockCountView,
  stockCountQuerySchema,
  type StockItemView,
} from '@cod/shared';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseFilters,
} from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { AdjustStockService } from '../application/adjust-stock.service';
import { CountStockService } from '../application/count-stock.service';
import { StockItemNotFoundError } from '../domain/errors';
import { CountDesk } from './count-desk';
import { InventoryRestErrorFilter } from './error-mapping';
import { parsed } from './parsed-body';
import { INVENTORY_KEYS as K } from './permissions';
import { StockDesk } from './stock-desk';
import { stockRequestOf } from './stock-request';

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class InventoryController {
  constructor(
    private readonly desk: StockDesk,
    private readonly counting: CountStockService,
    private readonly adjusting: AdjustStockService,
    private readonly counts: CountDesk,
  ) {}

  @Post(R.batch)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.add)
  async addAll(
    @Ctx() ctx: RequestContext,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<{ items: readonly StockItemView[] }> {
    const goods = parsed(addStockBatchBodySchema, body);
    const { inventories } = goods;
    this.desk.assertMaySet(ctx, [goods, ...inventories]);
    const request = stockRequestOf(key, 'batch', goods);
    const variantIds = inventories.map(({ variantId }) => variantId);
    const items = await this.desk.changedAll(ctx, variantIds, (caller) => this.counting.addAll(caller, goods, request));
    return { items };
  }

  @Post(R.add)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.add)
  add(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<StockItemView> {
    const itemId = itemIdOf(id);
    const goods = parsed(addStockBodySchema, body);
    this.desk.assertMaySet(ctx, [goods]);
    const request = stockRequestOf(key, `add:${itemId}`, goods);
    return this.desk.changed(ctx, itemId, (caller) => this.counting.addTo(caller, itemId, goods, request));
  }

  @Post(R.adjust)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.adjust)
  adjust(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<StockItemView> {
    const itemId = itemIdOf(id);
    const adjustment = parsed(adjustStockBodySchema, body);
    this.desk.assertMaySet(ctx, [adjustment]);
    const request = stockRequestOf(key, `adjust:${itemId}`, adjustment);
    return this.counts.answering(ctx, { itemId, locationId: adjustment.locationId }, () =>
      this.desk.changed(ctx, itemId, (caller) => this.adjusting.adjust(caller, itemId, adjustment, request)),
    );
  }

  @Get(R.count)
  @requirePermission(K.adjust)
  countOf(@Ctx() ctx: RequestContext, @Param('id') id: string, @Query() query: unknown): Promise<StockCountView> {
    const itemId = itemIdOf(id);
    const { locationId } = parsed(stockCountQuerySchema, query);
    this.desk.assertMaySet(ctx, [{ locationId }]);
    return this.counts.questionsOf(ctx, { itemId, locationId });
  }

  @Patch(R.one)
  @requireAnyPermission(K.editPrices, K.editLowStock)
  edit(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<StockItemView> {
    const itemId = itemIdOf(id);
    const change = parsed(editStockItemBodySchema, body);
    this.desk.assertMaySet(ctx, [change]);
    return this.desk.changed(ctx, itemId, (caller) => this.counting.edit(caller, itemId, { ...change, quantity: 0 }));
  }

  @Post(R.stopCounting)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.stopCounting)
  stopCounting(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    const itemId = itemIdOf(id);
    return this.desk.run(ctx, (caller) => this.adjusting.stopCounting(caller, itemId));
  }
}

function itemIdOf(id: string): string {
  if (!idSchema.safeParse(id).success) throw new StockItemNotFoundError();
  return id;
}
