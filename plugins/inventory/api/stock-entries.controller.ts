import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { correctEntryBodySchema, IDEMPOTENCY_KEY_HEADER, idSchema, INVENTORY_ROUTES as R } from '@cod/shared';
import { Body, Controller, Headers, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { CorrectEntryService, type UnitsThatCame } from '../application/correct-entry.service';
import { StockEntryNotFoundError } from '../domain/errors';
import { InventoryRestErrorFilter } from './error-mapping';
import { parsed } from './parsed-body';
import { INVENTORY_KEYS as K } from './permissions';
import { StockDesk } from './stock-desk';
import { stockRequestOf } from './stock-request';

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class StockEntriesController {
  constructor(
    private readonly desk: StockDesk,
    private readonly correcting: CorrectEntryService,
  ) {}

  @Post(R.correctEntry)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.adjust)
  correct(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<UnitsThatCame> {
    if (!idSchema.safeParse(id).success) throw new StockEntryNotFoundError();
    const correction = parsed(correctEntryBodySchema, body);
    const request = stockRequestOf(key, `correct-entry:${id}`, correction);
    const entry = { id, recordedAt: new Date(correction.recordedAt) };
    return this.desk.run(ctx, (caller) => this.correcting.correct(caller, entry, correction.units, request));
  }
}
