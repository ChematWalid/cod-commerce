import type { Provider } from '@nestjs/common';
import { OrderActionsService } from '../application/order-actions.service';
import { TypeOrmCancelReasonStore } from './cancel-reason.repository';
import { CodOrderRows } from './cod-order-rows.adapter';
import { TypeOrmCustomStatusStore } from './custom-status.repository';
import { DeviceTrustOutbox } from './device-trust.outbox';
import { TypeOrmOrderSettingsStore } from './order-settings.repository';
import { OrderStoreChannels } from './order-store-channels';
import { PRE_CONFIRM_CHECKS, PreConfirmChecks } from './pre-confirm-checks';
import { SettingsActivityAdapter } from './settings-activity.adapter';
import { VendureOrderMoves } from './vendure/order-move.adapter';

/** What the order actions use case is built over, in `inject` order. */
type ActionDeps = [
  CodOrderRows,
  VendureOrderMoves,
  PreConfirmChecks,
  DeviceTrustOutbox,
  TypeOrmCancelReasonStore,
  TypeOrmCustomStatusStore,
  TypeOrmOrderSettingsStore,
  SettingsActivityAdapter,
];

/** The order actions use case over its adapters, and the pre-confirm registrar other plugins inject (D4105). */
export const ORDER_ACTIONS_PROVIDERS: Provider[] = [
  OrderStoreChannels,
  CodOrderRows,
  VendureOrderMoves,
  DeviceTrustOutbox,
  PreConfirmChecks,
  { provide: PRE_CONFIRM_CHECKS, useExisting: PreConfirmChecks },
  {
    provide: OrderActionsService,
    useFactory: (...[rows, moves, preConfirm, devices, reasons, statuses, settings, activity]: ActionDeps) =>
      new OrderActionsService({
        orders: rows,
        flags: rows,
        moves,
        preConfirm,
        devices,
        reasons,
        statuses,
        settings,
        activity,
      }),
    inject: [
      CodOrderRows,
      VendureOrderMoves,
      PreConfirmChecks,
      DeviceTrustOutbox,
      TypeOrmCancelReasonStore,
      TypeOrmCustomStatusStore,
      TypeOrmOrderSettingsStore,
      SettingsActivityAdapter,
    ],
  },
];
