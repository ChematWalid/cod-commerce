import { applyDecorators } from '@nestjs/common';
import { Index } from 'typeorm';

export const CodOrderNamedIndexes = applyDecorators(
  Index('cod_order_list_newest', ['businessId', 'storeId', 'createdAt', 'id']),
  Index('cod_order_list_business_newest', ['businessId', 'createdAt', 'id']),
  Index('cod_order_list_wilaya', ['businessId', 'wilayaCode', 'createdAt']),
  Index('cod_order_pending_twins', ['businessId', 'storeId', 'phoneE164', 'createdAt', 'id'], {
    where: `"status" = 'Pending'`,
  }),
  Index('cod_order_goods_open', ['businessId', 'storeId', 'id'], {
    where: `"goodsSettledAt" IS NULL AND "lostAt" IS NULL AND "status" NOT IN ('Cancelled', 'Pending', 'Scheduled') AND ("returnedAt" IS NOT NULL OR ("deliveredAt" IS NULL AND "status" <> 'Delivered'))`,
  }),
  Index('cod_order_exchanges_of', ['businessId', 'exchangeOfOrderId'], { where: '"exchangeOfOrderId" IS NOT NULL' }),
  Index('cod_order_lost_day', ['businessId', 'lostAt'], { where: '"lostAt" IS NOT NULL' }),
  Index('cod_order_ad', { synchronize: false }),
  Index('cod_order_collected_day', { synchronize: false }),
  Index('cod_order_list_applied_offers', { synchronize: false }),
  Index('cod_order_list_search', { synchronize: false }),
  Index('cod_order_open_assignee', { synchronize: false }),
  Index('cod_order_tracking_list', { synchronize: false }),
  Index('cod_order_tracking_number', { synchronize: false }),
);
