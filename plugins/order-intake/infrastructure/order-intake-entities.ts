import { AbandonedCheckoutEntity } from './abandoned-checkout.entity';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { CodOrderEntity } from './cod-order.entity';
import { IntakeHoldEntity } from './intake-hold.entity';
import { OrderCounterEntity } from './order-counter.entity';

/** The order intake's own tables, every one a `TenantEntity` reached only through `TenantRepository` (ADR 0002). */
export const ORDER_INTAKE_ENTITIES = [
  CodOrderEntity,
  CodOrderItemEntity,
  OrderCounterEntity,
  IntakeHoldEntity,
  AbandonedCheckoutEntity,
];
