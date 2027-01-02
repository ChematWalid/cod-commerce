import { quotedListSql } from '@cod/shared';
import { STOCK_LOST_REASONS } from '../../domain/constants';

/** Gives a price to what was lost, damaged or given away without one; both sides of damaged units get it. */
export const fillShelfSql = (of: 'variantId' | 'packagingId'): string => `
  UPDATE inventory_movement movement SET "unitCost" = $4::int, "costFilledAt" = $5::timestamptz
  WHERE movement."businessId" = $1 AND movement."storeId" = $2 AND movement."${of}" = $3
    AND movement.reason IN (${quotedListSql(STOCK_LOST_REASONS)}) AND movement."unitCost" IS NULL`;
