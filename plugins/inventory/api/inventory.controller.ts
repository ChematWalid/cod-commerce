import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  addStockBatchBodySchema,
  addStockBodySchema,
  adjustStockBodySchema,
  editStockItemBodySchema,
  idSchema,
  INVENTORY_ROUTES as R,
  type StockItemView,
} from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Param, Patch, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import type { z } from 'zod';
import { AdjustStockService } from '../application/adjust-stock.service';
import { CountStockService } from '../application/count-stock.service';
import { InventoryInputInvalidError, StockItemNotFoundError } from '../domain/errors';
import type { StockCaller } from '../domain/ports/stock-desk.port';
import { InventoryRestErrorFilter } from './error-mapping';
import { INVENTORY_KEYS as K } from './permissions';
import { StockDesk } from './stock-desk';

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class InventoryController {
  constructor(
    private readonly desk: StockDesk,
    private readonly counting: CountStockService,
    private readonly adjusting: AdjustStockService,
  ) {}

  @Post(R.batch)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.add)
  async addAll(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<{ items: readonly StockItemView[] }> {
    const { inventories } = parsed(addStockBatchBodySchema, body);
    this.desk.assertMaySet(ctx, inventories);
    const items = await this.desk.changed(ctx, async (caller) => {
      await this.counting.addAll(caller, inventories);
      return inventories.map(({ variantId }) => variantId);
    });
    return { items };
  }

  @Post(R.add)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.add)
  add(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<StockItemView> {
    const itemId = itemIdOf(id);
    const goods = parsed(addStockBodySchema, body);
    this.desk.assertMaySet(ctx, [goods]);
    return this.one(ctx, (caller) => this.counting.addTo(caller, itemId, goods));
  }

  @Post(R.adjust)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.adjust)
  adjust(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<StockItemView> {
    const itemId = itemIdOf(id);
    const adjustment = parsed(adjustStockBodySchema, body);
    return this.one(ctx, (caller) => this.adjusting.adjust(caller, itemId, adjustment));
  }

  @Patch(R.one)
  @requireAnyPermission(K.editPrices, K.editLowStock)
  edit(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<StockItemView> {
    const itemId = itemIdOf(id);
    const change = parsed(editStockItemBodySchema, body);
    this.desk.assertMaySet(ctx, [change]);
    return this.one(ctx, (caller) => this.counting.addTo(caller, itemId, { ...change, quantity: 0 }));
  }

  @Post(R.stopCounting)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.stopCounting)
  stopCounting(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    const itemId = itemIdOf(id);
    return this.desk.run(ctx, (caller) => this.adjusting.stopCounting(caller, itemId));
  }

  private async one(ctx: RequestContext, work: (caller: StockCaller) => Promise<string>): Promise<StockItemView> {
    const [item] = await this.desk.changed(ctx, async (caller) => [await work(caller)]);
    if (item === undefined) throw new StockItemNotFoundError();
    return item;
  }
}

function parsed<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  const result = schema.safeParse(body);
  if (!result.success) throw new InventoryInputInvalidError();
  return result.data;
}

function itemIdOf(id: string): string {
  if (!idSchema.safeParse(id).success) throw new StockItemNotFoundError();
  return id;
}
