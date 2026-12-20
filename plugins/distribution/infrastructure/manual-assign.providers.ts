import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { AssignmentRecorder } from '../application/assignment-recorder';
import { ManualAssignService } from '../application/manual-assign.service';
import { ORDER_REACH, type OrderReach } from '../application/order-reach';
import { IntakeAssignmentOrders } from './intake-assignment-orders.adapter';
import { OtelDistributionSignals } from './metrics/otel-distribution-signals';
import { OrderOpsAssigneeActivity } from './order-ops-assignee-activity.adapter';
import { OrderOpsOrderReach } from './order-ops-reach.adapter';
import { PgDistributionLock } from './pg-distribution-lock';
import { TeamAssignableMembers } from './team-assignable-members.adapter';

/** Manual and bulk assign (D4416) over the order-ops reach and the pick's adapters (ASSIGN_PLACED_PROVIDERS). */
export const MANUAL_ASSIGN_PROVIDERS: Provider[] = [
  OrderOpsAssigneeActivity,
  { provide: ORDER_REACH, useClass: OrderOpsOrderReach },
  {
    provide: ManualAssignService,
    // eslint-disable-next-line max-params -- wiring: one argument per port the use case holds
    useFactory: (
      reach: OrderReach<RequestContext>,
      lock: PgDistributionLock,
      members: TeamAssignableMembers,
      orders: IntakeAssignmentOrders,
      recorder: AssignmentRecorder,
      activity: OrderOpsAssigneeActivity,
      signals: OtelDistributionSignals,
    ) => new ManualAssignService<RequestContext>({ reach, lock, members, orders, recorder, activity, signals }),
    inject: [
      ORDER_REACH,
      PgDistributionLock,
      TeamAssignableMembers,
      IntakeAssignmentOrders,
      AssignmentRecorder,
      OrderOpsAssigneeActivity,
      OtelDistributionSignals,
    ],
  },
];
