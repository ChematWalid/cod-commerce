import { Injectable } from '@nestjs/common';
import { Channel, StockLevel, TransactionalConnection } from '@vendure/core';
import { STOCK_LEVEL_SEED_PAGE_SIZE } from '../domain/constants';
import type { OperationContext } from '../domain/ports/operation-context';
import type {
  StockLevelSeedPage,
  StockLevelSeedPort,
  StockLevelSeedRequest,
} from '../domain/ports/stock-level-seed.port';
import { toRequestContext } from './operation-context.adapter';

const SEED_VARIANTS_WITHOUT_A_LEVEL_SQL = `
  WITH page AS (
    SELECT member."productVariantId" AS id
    FROM product_variant_channels_channel member
    WHERE member."channelId" = $1::int AND member."productVariantId" > $3::int
      AND NOT EXISTS (
        SELECT 1 FROM stock_level level
        WHERE level."productVariantId" = member."productVariantId" AND level."stockLocationId" = $2::int
      )
    ORDER BY member."productVariantId"
    LIMIT $4::int
  ), seeded AS (
    INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
    SELECT id, $2::int, 0, 0 FROM page ORDER BY id
    ON CONFLICT ("productVariantId", "stockLocationId") DO NOTHING
    RETURNING 1
  )
  SELECT (SELECT count(*)::int FROM seeded) AS seeded, (SELECT max(id) FROM page) AS "lastVariantId"`;

@Injectable()
export class VendureStockLevelSeed implements StockLevelSeedPort {
  constructor(private readonly connection: TransactionalConnection) {}

  async blockNewVariantsUntilCommit(ctx: OperationContext, channelId: number): Promise<void> {
    await this.connection.getRepository(toRequestContext(ctx), Channel).findOneOrFail({
      where: { id: channelId },
      select: { id: true },
      loadEagerRelations: false,
      lock: { mode: 'pessimistic_write' },
    });
  }

  async seedPage(ctx: OperationContext, request: StockLevelSeedRequest): Promise<StockLevelSeedPage> {
    const { channelId, stockLocationId, afterVariantId } = request;
    const [page] = await this.connection
      .getRepository(toRequestContext(ctx), StockLevel)
      .query<StockLevelSeedPage[]>(SEED_VARIANTS_WITHOUT_A_LEVEL_SQL, [
        channelId,
        stockLocationId,
        afterVariantId,
        STOCK_LEVEL_SEED_PAGE_SIZE,
      ]);
    return page ?? { seeded: 0, lastVariantId: null };
  }
}
