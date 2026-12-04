import { CodOrderProjector, type ReadModelScope } from '@cod/plugin-order-intake';
import { OutboxService } from '@cod/plugin-platform-outbox';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { EntityHydrator, Logger, Order, type RequestContext } from '@vendure/core';
import { CodOrderRowMissingError } from '../../domain/errors';
import { TypeOrmOrderEventStore } from '../order-event.repository';
import { orderStatusEvents } from '../order-status.outbox';
import { type OrderMove, projectionOf, statusEventOf } from './order-move-projection';

const LOG_CONTEXT = 'OrderOpsProcess';

/**
 * Records a placed order's move in the transition's transaction: projects it onto `cod_order` (status, times, counts),
 * appends its `order_event` row (D4103) and writes its outbox events (D4104). The scope is the order's store channel,
 * never the request's, so a superadmin or a fulfilment moving the order projects the same way (D4109).
 */
@Injectable()
export class OrderMoveRecorder {
  constructor(
    private readonly hydrator: EntityHydrator,
    private readonly projector: CodOrderProjector,
    private readonly events: TypeOrmOrderEventStore,
    @Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>,
  ) {}

  /**
   * Records `move` of `order`. An order on no store's channel is logged and left unrecorded; a store's order without a
   * `cod_order` row throws, rolling the transition back.
   */
  async record(ctx: RequestContext, order: Order, move: OrderMove): Promise<void> {
    const scope = await this.scopeOf(ctx, order);
    if (scope === null) {
      Logger.warn(
        `Order ${move.orderId} moved ${move.from} -> ${move.to} on no store's channel; not projected`,
        LOG_CONTEXT,
      );
      return;
    }
    const tenant = new RequestTenantScope(ctx, toBusinessId(scope.businessId));
    const outcome = await this.projector.project(tenant, [scope.storeId], projectionOf(move));
    if (outcome.kind === 'not-found') throw new CodOrderRowMissingError(move.orderId);
    const { codOrderId, storeId, firstConfirm } = outcome;
    await this.events.append(tenant, statusEventOf(move, codOrderId, storeId));
    const recorded = { ...move, codOrderId, storeId, actorKind: move.action.actorKind, firstConfirm };
    for (const event of orderStatusEvents(recorded)) await this.outbox.add(tenant, event);
  }

  /** The business and store of the order's store channel; Vendure also joins every order to its default channel. */
  private async scopeOf(ctx: RequestContext, order: Order): Promise<ReadModelScope | null> {
    // A stub, so the order Vendure saves after the hooks never carries a loaded `channels` relation.
    const { channels } = await this.hydrator.hydrate(ctx, new Order({ id: order.id }), { relations: ['channels'] });
    for (const channel of channels) {
      const scope = await this.projector.scopeOfOrderChannel(ctx, channel.id);
      if (scope !== null) return scope;
    }
    return null;
  }
}
