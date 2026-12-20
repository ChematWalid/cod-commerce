import { CancelReasonEntity } from './cancel-reason.entity';
import { OrderCustomFieldEntity } from './custom-field-definition.entity';
import { CustomStatusEntity } from './custom-status.entity';
import { DashboardOrderRequestEntity } from './dashboard-order-request.entity';
import { OrderManualDiscountEntity } from './manual-discount.entity';
import { OrderCommentEntity } from './order-comment.entity';
import { OrderEventEntity } from './order-event.entity';
import { OrderExportJobEntity } from './order-export-job.entity';
import { OrderSettingsEntity } from './order-settings.entity';

/** The order-ops tables, every one a `TenantEntity` reached only through `TenantRepository` (ADR 0002). */
export const ORDER_OPS_ENTITIES = [
  CancelReasonEntity,
  CustomStatusEntity,
  OrderSettingsEntity,
  OrderCommentEntity,
  OrderEventEntity,
  DashboardOrderRequestEntity,
  OrderManualDiscountEntity,
  OrderCustomFieldEntity,
  OrderExportJobEntity,
];
