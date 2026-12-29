import { AbandonedCheckoutEntity } from './abandoned-checkout.entity';
import { CodOrderItemComponentEntity } from './cod-order-item-component.entity';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { CodOrderEntity } from './cod-order.entity';
import { IntakeHoldEntity } from './intake-hold.entity';
import { OrderCounterEntity } from './order-counter.entity';
import { VisitorEventEntity } from './visitor-event.entity';
import { VisitorSessionEntity } from './visitor-session.entity';

/** The order intake's own tables, every one a `TenantEntity` reached only through `TenantRepository` (ADR 0002). */
export const ORDER_INTAKE_ENTITIES = [
  CodOrderEntity,
  CodOrderItemEntity,
  CodOrderItemComponentEntity,
  OrderCounterEntity,
  IntakeHoldEntity,
  AbandonedCheckoutEntity,
  VisitorSessionEntity,
  VisitorEventEntity,
];
