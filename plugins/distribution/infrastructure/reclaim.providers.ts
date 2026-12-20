import type { Provider } from '@nestjs/common';
import { AssignmentRecorder } from '../application/assignment-recorder';
import { ReclaimService } from '../application/reclaim.service';
import { OutboxAssignmentFlags } from './assignment-flagged.outbox';
import { DistributionAssignmentStore } from './assignment-store.adapter';
import { CatalogProductManagers } from './catalog-product-managers.adapter';
import { IntakeAssignmentOrders } from './intake-assignment-orders.adapter';
import { OtelDistributionSignals } from './metrics/otel-distribution-signals';
import { TeamAssignableMembers } from './team-assignable-members.adapter';
import { TenancyBusinessPages } from './tenancy-business-pages';
import { TenantScopedTransactions } from './tenant-scoped-transactions';

/** The reclaim (D4415) over the pick's adapters (ASSIGN_PLACED_PROVIDERS) and its own. */
export const RECLAIM_PROVIDERS: Provider[] = [
  TenantScopedTransactions,
  OutboxAssignmentFlags,
  TenancyBusinessPages,
  OtelDistributionSignals,
  {
    provide: ReclaimService,
    // eslint-disable-next-line max-params -- wiring: one argument per port the use case holds
    useFactory: (
      store: DistributionAssignmentStore,
      orders: IntakeAssignmentOrders,
      members: TeamAssignableMembers,
      managers: CatalogProductManagers,
      recorder: AssignmentRecorder,
      transactions: TenantScopedTransactions,
      flags: OutboxAssignmentFlags,
      businesses: TenancyBusinessPages,
      signals: OtelDistributionSignals,
    ) =>
      new ReclaimService({ store, orders, members, managers, recorder, transactions, flags, businesses, signals }),
    inject: [
      DistributionAssignmentStore,
      IntakeAssignmentOrders,
      TeamAssignableMembers,
      CatalogProductManagers,
      AssignmentRecorder,
      TenantScopedTransactions,
      OutboxAssignmentFlags,
      TenancyBusinessPages,
      OtelDistributionSignals,
    ],
  },
];
