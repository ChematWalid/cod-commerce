import { CodOrderProjector, CodOrderReader, type ReadModelScope } from '@cod/plugin-order-intake';
import { OutboxService } from '@cod/plugin-platform-outbox';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { type Channel, EntityHydrator, Logger, Order, type RequestContext } from '@vendure/core';
import { ORDER_OPS_SIGNALS, type OrderMoveSignals } from '../../domain/ports/order-signals.port';
import { CodOrderRowMissingError, OrderMoveConflictError, OrderStoreAmbiguousError } from '../../domain/errors';
import { TypeOrmOrderEventStore } from '../order-event.repository';
import { RegisteredLiveParcels } from '../live-parcel.registry';
import { orderStatusEvents } from '../order-status.outbox';
import { type OrderMove, projectionOf, signalOf, statusEventOf } from './order-move-projection';

const LOG_CONTEXT = 'OrderOpsProcess';

/** The store an order belongs to: its read-model scope and the store's channel. */
export interface OrderStore {
  readonly scope: ReadModelScope;
  readonly channel: Channel;
}

/**
 * Records a placed order's move in the transition's transaction: projects it onto `cod_order` (status, times, counts),
 * appends its `order_event` row (D4103) and writes its outbox events (D4104). The scope is the order's store channel,
 * never the request's, so a superadmin or a fulfilment moving the order projects the same way (D4109).
 */
@Injectable()
export class OrderMoveRecorder {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator, the signals the fifth
  constructor(
    private readonly hydrator: EntityHydrator,
    private readonly projector: CodOrderProjector,
    private readonly events: TypeOrmOrderEventStore,
    @Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: Pick<OrderMoveSignals, 'moved'>,
    private readonly reader: CodOrderReader,
    private readonly parcels: RegisteredLiveParcels,
  ) {}

  /**
   * Whether the store's order was merged into another (D4810), so no restore may sell its goods twice, whoever moves
   * it (a superadmin's `transitionOrderToState` included). False for an order on no store's channel.
   */
  async isMergedAway(ctx: RequestContext, order: Order): Promise<boolean> {
    const tenant = await this.tenantOf(ctx, order);
    if (tenant === null) return false;
    const codOrderId = await this.reader.idOfOrder(tenant, String(order.id));
    return codOrderId !== null && this.events.isMergedAway(tenant, codOrderId);
  }

  /** Whether the store's order exchanges another one, so no restore may bring it back (D5317), whoever moves it. */
  async isExchange(ctx: RequestContext, order: Order): Promise<boolean> {
    const tenant = await this.tenantOf(ctx, order);
    return tenant !== null && this.reader.isExchange(tenant, String(order.id));
  }

  hasParcelInDoubt(ctx: RequestContext, order: Order): Promise<boolean> {
    return this.askParcels('hasInDoubt', ctx, order);
  }

  hasUnsettledParcel(ctx: RequestContext, order: Order): Promise<boolean> {
    return this.askParcels('hasUnsettled', ctx, order);
  }

  private async askParcels(
    question: 'hasInDoubt' | 'hasUnsettled',
    ctx: RequestContext,
    order: Order,
  ): Promise<boolean> {
    const tenant = await this.tenantOf(ctx, order);
    if (tenant === null) return false;
    const codOrderId = await this.reader.idOfOrder(tenant, String(order.id));
    return codOrderId !== null && this.parcels[question](tenant, codOrderId);
  }

  private async tenantOf(ctx: RequestContext, order: Order): Promise<TenantScope | null> {
    const scope = (await this.storeOf(ctx, order))?.scope;
    return scope === undefined ? null : new RequestTenantScope(ctx, toBusinessId(scope.businessId));
  }

  /**
   * Records `move` of `order`. An order on no store's channel is logged and left unrecorded. A store's order without a
   * `cod_order` row, on several stores' channels, or whose row is no longer in `move.from` (a concurrent move of the
   * order committed first) throws, rolling the transition and its stock moves back.
   */
  async record(ctx: RequestContext, order: Order, move: OrderMove): Promise<void> {
    const scope = (await this.storeOf(ctx, order, move))?.scope;
    if (scope === undefined) return;
    const tenant = new RequestTenantScope(ctx, toBusinessId(scope.businessId));
    const outcome = await this.projector.project(tenant, [scope.storeId], projectionOf(move));
    if (outcome.kind === 'not-found') throw new CodOrderRowMissingError(move.orderId);
    if (outcome.from !== move.from || !outcome.statusChanged) {
      throw new OrderMoveConflictError(move.orderId, move.from, move.to);
    }
    const { codOrderId, storeId, firstConfirm } = outcome;
    await this.events.append(tenant, statusEventOf(move, codOrderId, storeId));
    const recorded = { ...move, codOrderId, storeId, actorKind: move.action.actorKind, firstConfirm };
    for (const event of orderStatusEvents(recorded)) await this.outbox.add(tenant, event);
    this.signals.moved(signalOf(move, firstConfirm));
  }

  /**
   * The business, store and channel of the order's one store channel, or null when no store owns any of its channels
   * (logged when `move` names the move being recorded); Vendure also joins every order to its default channel.
   *
   * @throws {OrderStoreAmbiguousError} when several stores own its channels.
   */
  async storeOf(ctx: RequestContext, order: Order, move?: Pick<OrderMove, 'from' | 'to'>): Promise<OrderStore | null> {
    // A stub, so the order Vendure saves after the hooks never carries a loaded `channels` relation.
    const { channels } = await this.hydrator.hydrate(ctx, new Order({ id: order.id }), { relations: ['channels'] });
    const stores: OrderStore[] = [];
    for (const channel of channels) {
      const scope = await this.projector.scopeOfOrderChannel(ctx, channel.id);
      if (scope !== null) stores.push({ scope, channel });
    }
    if (stores.length > 1) throw new OrderStoreAmbiguousError(String(order.id));
    if (stores.length === 0 && move !== undefined) {
      const channelIds = channels.map((channel) => String(channel.id)).join(',');
      Logger.warn(
        `Order ${String(order.id)} moved ${move.from} -> ${move.to} on channels [${channelIds}], none a store's; not projected`,
        LOG_CONTEXT,
      );
    }
    return stores[0] ?? null;
  }
}
