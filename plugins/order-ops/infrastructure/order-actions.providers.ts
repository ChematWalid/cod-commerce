import type { Provider } from '@nestjs/common';
import { ACTION_REACH } from '../application/action-caller';
import { OrderActionsService } from '../application/order-actions.service';
import { OrderCommentsService } from '../application/order-comments.service';
import { OrderTimelineService } from '../application/order-timeline.service';
import { ActionReach } from './action-reach.adapter';
import { TypeOrmCancelReasonStore } from './cancel-reason.repository';
import { CodOrderRows } from './cod-order-rows.adapter';
import { CommentAuthor } from './comment-author.adapter';
import { TypeOrmCustomStatusStore } from './custom-status.repository';
import { DeviceTrustOutbox } from './device-trust.outbox';
import { TypeOrmOrderCommentStore } from './order-comment.repository';
import { TypeOrmOrderEventStore } from './order-event.repository';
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

/** What the order comments use case is built over, in `inject` order. */
type CommentDeps = [
  CodOrderRows,
  TypeOrmOrderCommentStore,
  TypeOrmOrderEventStore,
  CommentAuthor,
  SettingsActivityAdapter,
];

/**
 * The order actions, timeline and comments use cases over their adapters, and the pre-confirm registrar other plugins
 * inject (D4105).
 */
export const ORDER_ACTIONS_PROVIDERS: Provider[] = [
  OrderStoreChannels,
  { provide: ACTION_REACH, useClass: ActionReach },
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
  CommentAuthor,
  {
    provide: OrderTimelineService,
    useFactory: (orders: CodOrderRows, events: TypeOrmOrderEventStore) => new OrderTimelineService({ orders, events }),
    inject: [CodOrderRows, TypeOrmOrderEventStore],
  },
  {
    provide: OrderCommentsService,
    useFactory: (...[orders, comments, events, authors, activity]: CommentDeps) =>
      new OrderCommentsService({ orders, comments, events, authors, activity }),
    inject: [CodOrderRows, TypeOrmOrderCommentStore, TypeOrmOrderEventStore, CommentAuthor, SettingsActivityAdapter],
  },
];
