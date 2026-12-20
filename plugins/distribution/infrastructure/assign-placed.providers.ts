import type { Provider } from '@nestjs/common';
import { AssignPlacedService } from '../application/assign-placed.service';
import { AssignmentRecorder } from '../application/assignment-recorder';
import { DistributionAssignmentStore } from './assignment-store.adapter';
import { CatalogProductManagers } from './catalog-product-managers.adapter';
import { IntakeAssignmentOrders } from './intake-assignment-orders.adapter';
import { OtelDistributionSignals } from './metrics/otel-distribution-signals';
import { OrderOpsAssignmentTimeline } from './order-ops-timeline.adapter';
import { OrderPlacedConsumer } from './order-placed.consumer';
import { TeamAssignableMembers } from './team-assignable-members.adapter';

/** The automatic pick (D4409–D4411) over its adapters, and the `order.placed` consumer that runs it. */
export const ASSIGN_PLACED_PROVIDERS: Provider[] = [
  DistributionAssignmentStore,
  IntakeAssignmentOrders,
  TeamAssignableMembers,
  CatalogProductManagers,
  OrderOpsAssignmentTimeline,
  // A value, as order-ops' signals: Nest cannot resolve the meter factory parameter of the built class.
  { provide: OtelDistributionSignals, useValue: new OtelDistributionSignals() },
  {
    provide: AssignmentRecorder,
    useFactory: (timeline: OrderOpsAssignmentTimeline) => new AssignmentRecorder(timeline),
    inject: [OrderOpsAssignmentTimeline],
  },
  {
    provide: AssignPlacedService,
    // eslint-disable-next-line max-params -- wiring: one argument per port the use case holds
    useFactory: (
      store: DistributionAssignmentStore,
      orders: IntakeAssignmentOrders,
      members: TeamAssignableMembers,
      managers: CatalogProductManagers,
      recorder: AssignmentRecorder,
      signals: OtelDistributionSignals,
    ) => new AssignPlacedService({ store, orders, members, managers, recorder, signals }),
    inject: [
      DistributionAssignmentStore,
      IntakeAssignmentOrders,
      TeamAssignableMembers,
      CatalogProductManagers,
      AssignmentRecorder,
      OtelDistributionSignals,
    ],
  },
  OrderPlacedConsumer,
];
